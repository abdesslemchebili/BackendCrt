const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const PDFDocument = require('pdfkit');
const QRCode = require('qrcode');
const User = require('../models/User');
const CampaignAction = require('../models/CampaignAction');
const VolunteerCertificateRequest = require('../models/VolunteerCertificateRequest');
const { UPLOAD_ROOT } = require('../middleware/uploadLocal');
const { ROLES, getRolePermissions } = require('../constants/roles');
const { HttpError } = require('../utils/httpError');
const { asyncHandler } = require('../utils/asyncHandler');
const { generateRandomPassword } = require('../utils/password');
const { appendAudit } = require('../services/auditService');
const { convertUploadToWebpIfImage } = require('../utils/imageWebp');
const { sendVolunteerWelcomeEmail } = require('../services/transactionalEmails');
const { logger } = require('../logger');
const {
  mergeFormationDiffusion,
  mergeFormationFps,
  mergeFormationCpse,
  FORMATION_CPSE,
  volunteerConfirmedForPlain,
  secouristeForPlain,
  secouriste2emeNiveauForPlain,
} = require('../utils/volunteerConfirmation');

function hasCpseReussi(formations) {
  return (formations ?? []).some(
    (f) =>
      f &&
      f.certificationType === FORMATION_CPSE &&
      f.attended === true &&
      f.passed === true,
  );
}

/** Chaque valeur de rôle « fonction » est unique : un seul titulaire (hors volontaire actif). */
const ALLOWED_ROLES = new Set(Object.values(ROLES));

function assertKnownRole(role) {
  const r = typeof role === 'string' ? role.trim() : '';
  if (!r || !ALLOWED_ROLES.has(r)) {
    throw new HttpError(400, 'Rôle inconnu ou invalide.');
  }
  return r;
}

/**
 * Avant d’attribuer un rôle de fonction, libère le titre : les autres comptes passent en volontaire actif.
 * @param {*} actor - req.user (authentifié)
 * @param {string} exclusiveRole
 * @param {string|null} exceptUserId - utilisateur qui conserve le changement de rôle (mise à jour), ou null à la création
 */
async function releaseExclusiveRoleToVolunteers(actor, exclusiveRole, exceptUserId) {
  if (exclusiveRole === ROLES.VOLONTAIRE_ACTIF || exclusiveRole === ROLES.SPONSOR) return;
  const query = exceptUserId
    ? { role: exclusiveRole, _id: { $ne: exceptUserId } }
    : { role: exclusiveRole };
  const others = await User.find(query);
  for (const o of others) {
    const prev = o.role;
    o.role = ROLES.VOLONTAIRE_ACTIF;
    await o.save();
    await appendAudit(actor, {
      action: 'user.role_changed',
      entityType: 'user',
      entityId: o._id.toString(),
      summary: `${o.fullName}: ${prev} → ${ROLES.VOLONTAIRE_ACTIF} (titularité unique réassignée)`,
      meta: {
        previousRole: prev,
        newRole: ROLES.VOLONTAIRE_ACTIF,
        targetEmail: o.email,
        reason: 'exclusive_role_released',
      },
    });
  }
}

function deleteAvatarFile(storedName) {
  if (!storedName) return;
  const safe = path.basename(storedName);
  const abs = path.join(UPLOAD_ROOT, safe);
  if (fs.existsSync(abs)) {
    fs.unlinkSync(abs);
  }
}

function mimeForAvatarFile(storedName) {
  const ext = path.extname(storedName || '').toLowerCase();
  const map = {
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
    '.gif': 'image/gif',
    '.webp': 'image/webp',
  };
  return map[ext] || 'application/octet-stream';
}

const list = asyncHandler(async (req, res) => {
  const users = await User.find({}).sort({ fullName: 1 }).lean({ virtuals: true });
  const mapped = users.map((u) => {
    const id = u._id.toString();
    return {
      ...u,
      id,
      _id: undefined,
      /** Toujours exposé (lean + virtuals peut varier selon la version de Mongoose). */
      avatarUrl: u.avatarStoredName ? `/users/${id}/avatar` : null,
      volunteerConfirmed: volunteerConfirmedForPlain(u),
      volunteerSecouriste: secouristeForPlain(u),
      volunteerSecouriste2emeNiveau: secouriste2emeNiveauForPlain(u),
    };
  });
  res.json(mapped);
});

const createVolunteer = asyncHandler(async (req, res) => {
  const fullName = String(req.body?.fullName ?? '').trim();
  const email = String(req.body?.email ?? '')
    .trim()
    .toLowerCase();
  const role =
    req.body?.role != null && req.body.role !== ''
      ? assertKnownRole(String(req.body.role))
      : ROLES.VOLONTAIRE_ACTIF;
  if (!fullName || !email) {
    throw new HttpError(400, 'Nom et e-mail sont obligatoires.');
  }
  const exists = await User.findOne({ email });
  if (exists) {
    throw new HttpError(409, 'Un compte existe déjà avec cet e-mail.');
  }
  await releaseExclusiveRoleToVolunteers(req.user, role, null);
  const plainPassword = generateRandomPassword(10);
  const passwordHash = await bcrypt.hash(plainPassword, 12);
  const user = await User.create({
    fullName,
    email,
    role,
    passwordHash,
    mustChangePassword: true,
    archived: false,
    phone: '',
    formations: [],
  });
  sendVolunteerWelcomeEmail({
    to: user.email,
    fullName,
    email: user.email,
    plainPassword,
  }).catch((err) => logger.error({ err }, '[users] welcome email failed'));
  res.status(201).json({
    id: user.id,
    plainPassword,
    user: user.toJSON(),
  });
});

const updateProfile = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (req.userId !== id && !req.user.isAdmin && !getRolePermissions(req.user.role).canManageVolunteerAccounts) {
    throw new HttpError(403, 'Accès refusé.');
  }
  const fullName = req.body?.fullName != null ? String(req.body.fullName).trim() : undefined;
  const email =
    req.body?.email != null
      ? String(req.body.email)
          .trim()
          .toLowerCase()
      : undefined;
  const phone = req.body?.phone !== undefined ? String(req.body.phone).trim() : undefined;
  const sponsorAccountKindRaw = req.body?.sponsorAccountKind;
  const organizationName =
    req.body?.organizationName !== undefined ? String(req.body.organizationName).trim() : undefined;

  if (email) {
    const clash = await User.findOne({ email, _id: { $ne: id } });
    if (clash) {
      throw new HttpError(409, 'Un autre compte utilise déjà cet e-mail.');
    }
  }

  const user = await User.findById(id);
  if (!user) throw new HttpError(404, 'Utilisateur introuvable.');
  if (fullName !== undefined) user.fullName = fullName;
  if (email !== undefined) user.email = email;
  if (phone !== undefined) user.phone = phone;

  if (user.role === ROLES.SPONSOR) {
    if (sponsorAccountKindRaw === 'individual' || sponsorAccountKindRaw === 'organization') {
      user.sponsorAccountKind = sponsorAccountKindRaw;
    }
    if (organizationName !== undefined) {
      user.organizationName = organizationName;
    }
    if (user.sponsorAccountKind === 'individual') {
      user.organizationName = '';
    }
  }

  await user.save();
  res.json(user.toJSON());
});

const updateRole = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (req.body?.role == null || typeof req.body.role !== 'string') {
    throw new HttpError(400, 'Rôle invalide.');
  }
  const newRole = assertKnownRole(req.body.role);
  const user = await User.findById(id);
  if (!user) throw new HttpError(404, 'Utilisateur introuvable.');
  await releaseExclusiveRoleToVolunteers(req.user, newRole, id);
  const prevRole = user.role;
  user.role = newRole;
  await user.save();
  await appendAudit(req.user, {
    action: 'user.role_changed',
    entityType: 'user',
    entityId: id,
    summary: `${user.fullName}: rôle ${prevRole} → ${newRole}`,
    meta: { previousRole: prevRole, newRole, targetEmail: user.email },
  });
  res.json(user.toJSON());
});

const setArchived = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const archived = !!req.body?.archived;
  const user = await User.findById(id);
  if (!user) throw new HttpError(404, 'Utilisateur introuvable.');
  user.archived = archived;
  await user.save();
  await appendAudit(req.user, {
    action: archived ? 'user.archived' : 'user.restored',
    entityType: 'user',
    entityId: id,
    summary: archived ? `Compte archivé: ${user.email}` : `Compte restauré: ${user.email}`,
    meta: { email: user.email, fullName: user.fullName },
  });
  res.json(user.toJSON());
});

/** Formations avec date d’expiration : alertes J-90 / expiré. */
function formationAlertsForUser(user) {
  const now = new Date();
  const windowDays = Number(process.env.FORMATION_ALERT_DAYS) || 90;
  const alerts = [];
  for (const f of user.formations ?? []) {
    if (!f.expiryDate) continue;
    const exp = new Date(String(f.expiryDate));
    if (Number.isNaN(exp.getTime())) continue;
    const days = Math.ceil((exp - now) / (24 * 60 * 60 * 1000));
    if (days < 0) {
      alerts.push({ ...f, level: 'expired', daysUntil: days });
    } else if (days <= windowDays) {
      alerts.push({ ...f, level: 'soon', daysUntil: days });
    }
  }
  return alerts.sort((a, b) => (a.daysUntil ?? 0) - (b.daysUntil ?? 0));
}

const certificationAlerts = asyncHandler(async (req, res) => {
  const user = await User.findById(req.userId);
  if (!user) throw new HttpError(404, 'Utilisateur introuvable.');
  res.json({ alerts: formationAlertsForUser(user) });
});

const downloadBadgePdf = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const target = await User.findById(id);
  if (!target || target.archived) throw new HttpError(404, 'Utilisateur introuvable.');

  const self = req.userId === id;
  const p = getRolePermissions(req.user.role);
  if (!self && !p.canManageVolunteerAccounts && !req.user.isAdmin) {
    throw new HttpError(403, 'Accès refusé.');
  }

  const secret = process.env.JWT_SECRET;
  if (!secret) throw new HttpError(500, 'JWT_SECRET manquant.');
  const token = jwt.sign({ sub: id, typ: 'presence' }, secret, { expiresIn: '90d' });
  const qrPng = await QRCode.toBuffer(token, { type: 'png', width: 200, margin: 1 });

  await appendAudit(req.user, {
    action: 'user.badge_exported',
    entityType: 'user',
    entityId: id,
    summary: `Export carte bénévole: ${target.fullName}`,
    meta: {},
  });

  const doc = new PDFDocument({ size: 'A6', margin: 36 });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="carte-benevole-${id}.pdf"`);
  doc.pipe(res);

  doc.fontSize(16).text('CRT — Radès / Ben Arous', { align: 'center' });
  doc.moveDown(0.5);
  doc.fontSize(14).text(target.fullName ?? '', { align: 'center' });
  doc.fontSize(10).text(target.email ?? '', { align: 'center' });
  doc.fontSize(9).text(`Rôle : ${target.role}`, { align: 'center' });
  doc.moveDown(1);
  const qrSize = 120;
  doc.image(qrPng, doc.page.width / 2 - qrSize / 2, doc.y, { width: qrSize, height: qrSize });
  doc.moveDown(8);
  doc.fontSize(8).text('QR présence — à présenter sur les actions (90 jours).', { align: 'center' });
  doc.end();
});

/** Journalise un export carte (PDF généré côté app) sans régénérer le QR. */
const logBadgeExportAudit = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const target = await User.findById(id);
  if (!target || target.archived) throw new HttpError(404, 'Utilisateur introuvable.');

  const self = req.userId === id;
  const p = getRolePermissions(req.user.role);
  if (!self && !p.canManageVolunteerAccounts && !req.user.isAdmin) {
    throw new HttpError(403, 'Accès refusé.');
  }

  await appendAudit(req.user, {
    action: 'user.badge_exported',
    entityType: 'user',
    entityId: id,
    summary: `Export carte bénévole: ${target.fullName}`,
    meta: { source: 'app_client_pdf' },
  });
  res.json({ ok: true });
});

const uploadAvatar = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (
    req.userId !== id &&
    !req.user.isAdmin &&
    !getRolePermissions(req.user.role).canManageVolunteerAccounts
  ) {
    throw new HttpError(403, 'Accès refusé.');
  }
  const file = req.file;
  if (!file) {
    throw new HttpError(400, 'Fichier image requis (champ file).');
  }
  const user = await User.findById(id);
  if (!user) throw new HttpError(404, 'Utilisateur introuvable.');
  deleteAvatarFile(user.avatarStoredName);
  const normalized = await convertUploadToWebpIfImage(file);
  user.avatarStoredName = normalized.storedName;
  await user.save();
  await appendAudit(req.user, {
    action: 'user.avatar_updated',
    entityType: 'user',
    entityId: id,
    summary: `Photo de profil mise à jour : ${user.fullName}`,
    meta: {},
  });
  res.json(user.toJSON());
});

const deleteAvatar = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (
    req.userId !== id &&
    !req.user.isAdmin &&
    !getRolePermissions(req.user.role).canManageVolunteerAccounts
  ) {
    throw new HttpError(403, 'Accès refusé.');
  }
  const user = await User.findById(id);
  if (!user) throw new HttpError(404, 'Utilisateur introuvable.');
  deleteAvatarFile(user.avatarStoredName);
  user.avatarStoredName = null;
  await user.save();
  res.json(user.toJSON());
});

const getAvatar = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const user = await User.findById(id);
  if (!user || !user.avatarStoredName) {
    throw new HttpError(404, 'Photo introuvable.');
  }
  const self = req.userId === id;
  const p = getRolePermissions(req.user.role);
  const canView =
    self || req.user.isAdmin || p.canManageVolunteerAccounts || p.canViewVolunteers;
  if (!canView) {
    throw new HttpError(403, 'Accès refusé.');
  }
  const safe = path.basename(user.avatarStoredName);
  const abs = path.join(UPLOAD_ROOT, safe);
  if (!fs.existsSync(abs)) {
    throw new HttpError(404, 'Fichier introuvable sur le disque.');
  }
  res.setHeader('Content-Type', mimeForAvatarFile(user.avatarStoredName));
  res.setHeader('Cache-Control', 'private, max-age=300');
  fs.createReadStream(abs).pipe(res);
});

const MAX_FAMILY_DIRECTORY_DELEGATION_MS =
  (Number(process.env.FAMILY_DIRECTORY_DELEGATION_MAX_DAYS) || 365) * 24 * 60 * 60 * 1000;

/**
 * Mise à jour par la direction : signature du règlement interne et/ou formations (diffusion, FPS, CPSE…).
 */
const patchVolunteerConfirmation = asyncHandler(async (req, res) => {
  if (!req.user.isAdmin && !getRolePermissions(req.user.role).canManageVolunteerAccounts) {
    throw new HttpError(403, 'Accès refusé.');
  }
  const { id } = req.params;
  const user = await User.findById(id);
  if (!user || user.archived) {
    throw new HttpError(404, 'Utilisateur introuvable.');
  }
  const body = req.body ?? {};
  if (body.internalRegulationSignedAt !== undefined) {
    if (body.internalRegulationSignedAt === null || body.internalRegulationSignedAt === '') {
      user.internalRegulationSignedAt = null;
    } else {
      const d = new Date(body.internalRegulationSignedAt);
      if (Number.isNaN(d.getTime())) {
        throw new HttpError(400, 'Date de signature du règlement invalide.');
      }
      user.internalRegulationSignedAt = d;
    }
  }
  if (body.formationDiffusion != null && typeof body.formationDiffusion === 'object') {
    user.formations = mergeFormationDiffusion(user.formations, body.formationDiffusion);
  }
  if (body.formationFps != null && typeof body.formationFps === 'object') {
    user.formations = mergeFormationFps(user.formations, body.formationFps);
  }
  if (body.formationCpse != null && typeof body.formationCpse === 'object') {
    user.formations = mergeFormationCpse(user.formations, body.formationCpse);
  }
  if (hasCpseReussi(user.formations) && !secouristeForPlain(user.toObject())) {
    throw new HttpError(
      400,
      'Une formation FPS valide (statut secouriste) est obligatoire avant d’enregistrer un CPSE réussi.',
    );
  }
  await user.save();
  const plain = user.toObject();
  await appendAudit(req.user, {
    action: 'user.volunteer_confirmation_updated',
    entityType: 'user',
    entityId: id,
    summary: `Confirmation volontaire : ${user.fullName}`,
    meta: {
      volunteerConfirmed: volunteerConfirmedForPlain(plain),
      volunteerSecouriste: secouristeForPlain(plain),
      volunteerSecouriste2emeNiveau: secouriste2emeNiveauForPlain(plain),
    },
  });
  res.json(user.toJSON());
});

/** Délégation temporaire d’accès à l’annuaire familles (responsable sociale ou admin). */
const patchFamilyDirectoryAccess = asyncHandler(async (req, res) => {
  const actor = req.user;
  if (!actor.isAdmin && actor.role !== ROLES.RESPONSABLE_SOCIALE) {
    throw new HttpError(403, 'Seule la responsable sociale peut attribuer ou retirer cet accès.');
  }
  const { id } = req.params;
  const validUntilRaw = req.body?.validUntil;

  const target = await User.findById(id);
  if (!target || target.archived) {
    throw new HttpError(404, 'Utilisateur introuvable.');
  }

  if (validUntilRaw === null || validUntilRaw === '') {
    target.familyDirectoryAccessExpiresAt = null;
    target.familyDirectoryGrantedByUserId = null;
    await target.save();
    await appendAudit(actor, {
      action: 'user.family_directory_access_revoked',
      entityType: 'user',
      entityId: id,
      summary: `Accès annuaire familles retiré : ${target.fullName}`,
      meta: { targetEmail: target.email },
    });
    return res.json(target.toJSON());
  }

  const exp = new Date(validUntilRaw);
  if (Number.isNaN(exp.getTime())) {
    throw new HttpError(400, 'Date de fin invalide.');
  }
  const now = Date.now();
  if (exp.getTime() <= now + 60 * 1000) {
    throw new HttpError(400, 'La date de fin doit être au moins dans une minute.');
  }
  if (exp.getTime() - now > MAX_FAMILY_DIRECTORY_DELEGATION_MS) {
    throw new HttpError(400, `La durée maximale est de ${Math.floor(MAX_FAMILY_DIRECTORY_DELEGATION_MS / (24 * 60 * 60 * 1000))} jours.`);
  }

  if (target.isAdmin) {
    throw new HttpError(400, 'Les comptes administrateur ont déjà un accès complet.');
  }
  if (getRolePermissions(target.role).canAccessFamilyDirectory) {
    throw new HttpError(400, 'Ce compte dispose déjà d’un accès permanent à l’annuaire familles via sa fonction.');
  }

  target.familyDirectoryAccessExpiresAt = exp;
  target.familyDirectoryGrantedByUserId = actor._id;
  await target.save();
  await appendAudit(actor, {
    action: 'user.family_directory_access_granted',
    entityType: 'user',
    entityId: id,
    summary: `Accès annuaire familles jusqu’au ${exp.toISOString()} : ${target.fullName}`,
    meta: { targetEmail: target.email, validUntil: exp.toISOString() },
  });
  return res.json(target.toJSON());
});

/**
 * Parcours bénévole agrégé : formations, campagnes / présences, certificats (selon les droits).
 * GET /users/:id/resume
 */
const getVolunteerResume = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const target = await User.findById(id).lean({ virtuals: true });
  if (!target || target.archived) throw new HttpError(404, 'Utilisateur introuvable.');

  const self = req.userId === id;
  const p = getRolePermissions(req.user.role);
  const canView =
    self || req.user.isAdmin || p.canManageVolunteerAccounts || p.canViewVolunteers;
  if (!canView) {
    throw new HttpError(403, 'Accès refusé.');
  }

  const canSeeCertificates =
    self ||
    req.user.isAdmin ||
    p.canManageVolunteerAccounts ||
    p.canValidateCertificates;

  const tid = id;
  const isSponsor = target.role === ROLES.SPONSOR;

  const volunteer = {
    id: tid,
    fullName: target.fullName ?? '',
    email: target.email ?? '',
    phone: target.phone ?? '',
    role: target.role,
    volunteerOperationalStatus: target.volunteerOperationalStatus ?? 'active',
    internalRegulationSignedAt: target.internalRegulationSignedAt ?? null,
    volunteerConfirmed: volunteerConfirmedForPlain(target),
    volunteerSecouriste: secouristeForPlain(target),
    volunteerSecouriste2emeNiveau: secouriste2emeNiveauForPlain(target),
    gamification: {
      points: target.gamification?.points ?? 0,
      badges: Array.isArray(target.gamification?.badges)
        ? target.gamification.badges.map((b) => ({
            key: b.key,
            label: b.label ?? '',
            earnedAt: b.earnedAt,
          }))
        : [],
    },
  };

  if (isSponsor) {
    return res.json({
      volunteer,
      formationAlerts: [],
      formations: [],
      campaigns: [],
      certificates: [],
      meta: { kind: 'sponsor', message: 'Parcours bénévole non applicable aux comptes partenaires.' },
    });
  }

  const formations = Array.isArray(target.formations) ? [...target.formations] : [];
  formations.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));

  /** Parcours : uniquement campagnes terminées (ou archivées) avec au moins une présence enregistrée pour ce bénévole. */
  const RESUME_CAMPAIGN_STATUSES = new Set(['completed', 'archived']);

  const actions = await CampaignAction.find({
    $and: [
      { status: { $in: [...RESUME_CAMPAIGN_STATUSES] } },
      { 'attendanceRecords.volunteerUserId': tid },
    ],
  })
    .sort({ 'logistics.startDate': -1, updatedAt: -1 })
    .limit(250)
    .lean();

  const campaigns = actions.map((doc) => {
    const actionId = doc._id.toString();
    const participants = doc.participantVolunteerIds ?? [];
    const asParticipant = participants.includes(tid);
    const asResponsible = doc.owner?.responsibleUserId === tid;
    const myRecords = (doc.attendanceRecords ?? []).filter((r) => r.volunteerUserId === tid);
    const slotById = new Map((doc.attendanceSlots ?? []).map((s) => [s.slotId, s]));

    return {
      actionId,
      title: doc.title ?? '',
      status: doc.status ?? '',
      type: doc.type ?? '',
      logistics: {
        startDate: doc.logistics?.startDate ?? null,
        endDate: doc.logistics?.endDate ?? null,
        governorate: doc.logistics?.governorate ?? null,
      },
      participation: {
        asParticipant,
        asResponsible,
        attendanceCount: myRecords.length,
      },
      attendances: myRecords.map((r) => {
        const slot = r.slotId ? slotById.get(r.slotId) : null;
        return {
          markedAt: r.markedAt,
          slotId: r.slotId ?? null,
          slotDate: slot?.date ?? null,
          slotStartTime: slot?.startTime ?? null,
          slotEndTime: slot?.endTime ?? null,
          manual: !!r.manual,
        };
      }),
    };
  });

  let certificates = [];
  if (canSeeCertificates) {
    const certDocs = await VolunteerCertificateRequest.find({ volunteerUserId: tid })
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();
    certificates = certDocs.map((c) => ({
      id: c._id.toString(),
      status: c.status,
      createdAt: c.createdAt,
      updatedAt: c.updatedAt,
      validationsCount: (c.validations ?? []).length,
      hasPdf: !!c.pdfAttachmentId,
      refusalReason: c.status === 'refuse' ? c.refusalReason || '' : '',
    }));
  }

  res.json({
    volunteer,
    formationAlerts: formationAlertsForUser(target),
    formations,
    campaigns,
    certificates,
    meta: {
      campaignsTotal: campaigns.length,
      generatedAt: new Date().toISOString(),
    },
  });
});

module.exports = {
  list,
  createVolunteer,
  updateProfile,
  updateRole,
  setArchived,
  certificationAlerts,
  downloadBadgePdf,
  logBadgeExportAudit,
  getVolunteerResume,
  uploadAvatar,
  deleteAvatar,
  getAvatar,
  patchFamilyDirectoryAccess,
  patchVolunteerConfirmation,
};
