const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const PDFDocument = require('pdfkit');
const QRCode = require('qrcode');
const User = require('../models/User');
const { UPLOAD_ROOT } = require('../middleware/uploadLocal');
const { ROLES, getRolePermissions } = require('../constants/roles');
const { HttpError } = require('../utils/httpError');
const { asyncHandler } = require('../utils/asyncHandler');
const { generateRandomPassword } = require('../utils/password');
const { appendAudit } = require('../services/auditService');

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
  const mapped = users.map((u) => ({
    ...u,
    id: u._id.toString(),
    _id: undefined,
  }));
  res.json(mapped);
});

const createVolunteer = asyncHandler(async (req, res) => {
  const fullName = String(req.body?.fullName ?? '').trim();
  const email = String(req.body?.email ?? '')
    .trim()
    .toLowerCase();
  const role = req.body?.role ?? ROLES.VOLONTAIRE_ACTIF;
  if (!fullName || !email) {
    throw new HttpError(400, 'Nom et e-mail sont obligatoires.');
  }
  const exists = await User.findOne({ email });
  if (exists) {
    throw new HttpError(409, 'Un compte existe déjà avec cet e-mail.');
  }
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
  await user.save();
  res.json(user.toJSON());
});

const updateRole = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const newRole = req.body?.role;
  if (!newRole || typeof newRole !== 'string') {
    throw new HttpError(400, 'Rôle invalide.');
  }
  const user = await User.findById(id);
  if (!user) throw new HttpError(404, 'Utilisateur introuvable.');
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
  user.avatarStoredName = file.filename;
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
  const user = await User.findById(req.params.id);
  if (!user || !user.avatarStoredName) {
    throw new HttpError(404, 'Photo introuvable.');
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

module.exports = {
  list,
  createVolunteer,
  updateProfile,
  updateRole,
  setArchived,
  certificationAlerts,
  downloadBadgePdf,
  uploadAvatar,
  deleteAvatar,
  getAvatar,
};
