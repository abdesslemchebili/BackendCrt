const mongoose = require('mongoose');
const CampaignAction = require('../models/CampaignAction');
const { addGamificationPoints, addGamificationPointsToMany, POINTS } = require('../services/gamificationService');
const User = require('../models/User');
const { getRolePermissions } = require('../constants/roles');
const { getSectionIdForRole, canSubmitRapportsSectionDirection } = require('../utils/sectionRapportsDirection');
const { checklistForCampaignType } = require('../constants/fieldChecklists');
const { HttpError } = require('../utils/httpError');
const { asyncHandler } = require('../utils/asyncHandler');
const { appendAudit } = require('../services/auditService');
const { sendPushToUserIds } = require('../services/pushService');
const {
  isCampaignValidatedForRsvp,
  isRsvpEditableByDate,
  canViewCampaignRsvpList,
  canSendManualCampaignNotify,
} = require('../utils/campaignRsvp');

function syncVolunteerMetrics(doc) {
  const n = (doc.participantVolunteerIds ?? []).length;
  doc.metrics = doc.metrics || {};
  doc.metrics.volunteerParticipantsCount = n;
}

/** Même périmètre que `getById` : accès lecture / RSVP pour cette campagne (y compris campagnes « publiques » actives). */
function assertCampaignAccess(doc, req) {
  const seeAll = req.user.isAdmin || getRolePermissions(req.user.role).canViewFullActivityTrace;
  const sectionId = getSectionIdForRole(req.user.role);
  const sectionMatch = sectionId && doc.scope?.section === sectionId;
  const allowed =
    seeAll ||
    doc.owner?.responsibleUserId === req.userId ||
    (doc.participantVolunteerIds ?? []).includes(req.userId) ||
    sectionMatch ||
    isCampaignVisibleToAllMembers(doc);
  if (!allowed) {
    throw new HttpError(403, 'Accès refusé à cette campagne.');
  }
}

/** Invitation push RSVP une seule fois quand la fenêtre « validée pour RSVP » s’ouvre. */
async function trySendRsvpInvitePush(campaignId) {
  const doc = await CampaignAction.findById(campaignId);
  if (!doc || !isCampaignValidatedForRsvp(doc)) return;
  if (doc.rsvpInviteSentAt) return;

  const setRes = await CampaignAction.updateOne(
    { _id: campaignId, rsvpInviteSentAt: null },
    { $set: { rsvpInviteSentAt: new Date() } },
  );
  if (setRes.modifiedCount === 0) return;

  const actionId = doc._id.toString();
  const ids = [
    ...new Set([...(doc.participantVolunteerIds ?? []), doc.owner?.responsibleUserId].filter(Boolean)),
  ];
  await sendPushToUserIds(ids, {
    title: 'Campagne — confirmez votre participation',
    body: `« ${doc.title} » : indiquez si vous participez ou non avant la date.`,
    data: { type: 'campaign_rsvp', actionId },
  });
}

/** Hors brouillon : toute l’équipe peut consulter les campagnes « validées » / en cours / passées. */
const CAMPAIGN_STATUSES_VISIBLE_TO_ALL_MEMBERS = ['active', 'completed', 'cancelled', 'archived'];

function isCampaignVisibleToAllMembers(doc) {
  return doc?.status && CAMPAIGN_STATUSES_VISIBLE_TO_ALL_MEMBERS.includes(doc.status);
}

const PUBLIC_SHOWCASE_STATUSES = ['completed', 'archived'];
const MAX_PUBLIC_NARRATIVE_LEN = 8000;

/** Données agrégées / logistique générale uniquement — pas de rapport, présences, ni IDs. */
function toPublicShowcaseDto(doc) {
  const logistics = doc.logistics && typeof doc.logistics === 'object' ? doc.logistics : {};
  const scope = doc.scope && typeof doc.scope === 'object' ? doc.scope : {};
  const narrative = String(doc.publicNarrative || '').trim();
  return {
    id: doc._id.toString(),
    type: doc.type,
    title: doc.title,
    narrative: narrative || null,
    status: doc.status,
    logistics: {
      startDate: logistics.startDate ?? null,
      endDate: logistics.endDate ?? null,
      governorate: logistics.governorate ?? null,
      location: logistics.location ?? null,
    },
    scope: {
      beneficiaryMode: scope.beneficiaryMode ?? null,
      targetFamiliesCount: scope.targetFamiliesCount ?? null,
      targetVolunteersCount: scope.targetVolunteersCount ?? null,
    },
    metrics: {
      deliveredFamiliesCount: doc.metrics?.deliveredFamiliesCount ?? 0,
      deliveredPacksCount: doc.metrics?.deliveredPacksCount ?? 0,
      volunteerParticipantsCount: doc.metrics?.volunteerParticipantsCount ?? 0,
    },
    impactTargets: {
      familiesGoal: doc.impactTargets?.familiesGoal ?? 0,
      packsGoal: doc.impactTargets?.packsGoal ?? 0,
    },
    operatingZone: doc.operatingZone ?? 'radès_ben_arous',
    updatedAt: doc.updatedAt ?? null,
  };
}

const listPublicShowcase = asyncHandler(async (req, res) => {
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 40));
  const docs = await CampaignAction.find({
    publicShowcase: true,
    status: { $in: PUBLIC_SHOWCASE_STATUSES },
  })
    .sort({ updatedAt: -1 })
    .limit(limit)
    .lean();
  res.json({ campaigns: docs.map(toPublicShowcaseDto) });
});

const getPublicShowcaseById = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    throw new HttpError(400, 'Identifiant invalide.');
  }
  const doc = await CampaignAction.findOne({
    _id: req.params.id,
    publicShowcase: true,
    status: { $in: PUBLIC_SHOWCASE_STATUSES },
  }).lean();
  if (!doc) throw new HttpError(404, 'Campagne introuvable ou non publique.');
  res.json({ campaign: toPublicShowcaseDto(doc) });
});

const patchPublicShowcase = asyncHandler(async (req, res) => {
  const doc = await CampaignAction.findById(req.params.id);
  if (!doc) throw new HttpError(404, 'Campagne introuvable.');
  assertCampaignAccess(doc, req);
  const body = req.body ?? {};
  if (body.publicShowcase !== undefined) {
    const on = Boolean(body.publicShowcase);
    if (on && !PUBLIC_SHOWCASE_STATUSES.includes(doc.status)) {
      throw new HttpError(
        400,
        'Seules les campagnes terminées ou archivées peuvent être publiées sur la vitrine.',
      );
    }
    doc.publicShowcase = on;
  }
  if (body.publicNarrative !== undefined) {
    const t = String(body.publicNarrative ?? '').trim();
    if (t.length > MAX_PUBLIC_NARRATIVE_LEN) {
      throw new HttpError(400, `Texte public trop long (${MAX_PUBLIC_NARRATIVE_LEN} caractères max).`);
    }
    doc.publicNarrative = t;
  }
  await doc.save();
  const fresh = await CampaignAction.findById(doc._id).lean();
  res.json({ ...fresh, id: fresh._id.toString(), _id: undefined });
});

function buildCampaignListQuery(userId, userRole, isAdmin) {
  const seeAll = isAdmin || getRolePermissions(userRole).canViewFullActivityTrace;
  if (seeAll) return {};
  const sectionId = getSectionIdForRole(userRole);
  const or = [
    { 'owner.responsibleUserId': userId },
    { participantVolunteerIds: userId },
    { status: { $in: CAMPAIGN_STATUSES_VISIBLE_TO_ALL_MEMBERS } },
  ];
  if (sectionId) {
    or.push({ 'scope.section': sectionId });
  }
  return { $or: or };
}

const list = asyncHandler(async (req, res) => {
  const query = buildCampaignListQuery(req.userId, req.user.role, req.user.isAdmin);
  const actions = await CampaignAction.find(query).sort({ updatedAt: -1 }).lean();
  res.json(
    actions.map((a) => ({
      ...a,
      id: a._id.toString(),
      _id: undefined,
    })),
  );
});

const getById = asyncHandler(async (req, res) => {
  const doc = await CampaignAction.findById(req.params.id).lean();
  if (!doc) throw new HttpError(404, 'Campagne introuvable.');
  const seeAll = req.user.isAdmin || getRolePermissions(req.user.role).canViewFullActivityTrace;
  const sectionId = getSectionIdForRole(req.user.role);
  const sectionMatch = sectionId && doc.scope?.section === sectionId;
  const allowed =
    seeAll ||
    doc.owner?.responsibleUserId === req.userId ||
    (doc.participantVolunteerIds ?? []).includes(req.userId) ||
    sectionMatch ||
    isCampaignVisibleToAllMembers(doc);
  if (!allowed) {
    throw new HttpError(403, 'Accès refusé à cette campagne.');
  }
  res.json({ ...doc, id: doc._id.toString(), _id: undefined });
});

const create = asyncHandler(async (req, res) => {
  const body = req.body ?? {};
  if (!body.title) {
    throw new HttpError(400, 'Titre de campagne requis.');
  }
  const type = body.type ?? 'aid_campaign';
  const scope = body.scope ?? {};
  /** Statut initial : uniquement brouillon ou actif (jamais annulé/archivé via création — pas d’annulation automatique). */
  let initialStatus = body.status ?? 'draft';
  if (!['draft', 'active'].includes(initialStatus)) {
    initialStatus = 'draft';
  }
  const doc = await CampaignAction.create({
    type,
    title: body.title,
    description: body.description ?? '',
    status: initialStatus,
    scope,
    logistics: body.logistics ?? {},
    owner: body.owner ?? { responsibleUserId: null },
    beneficiaryFamilyIds: body.beneficiaryFamilyIds ?? [],
    participantVolunteerIds: body.participantVolunteerIds ?? [],
    metrics: body.metrics ?? {
      deliveredFamiliesCount: 0,
      deliveredPacksCount: 0,
      volunteerParticipantsCount: (body.participantVolunteerIds ?? []).length || 0,
    },
    timeline: ['Campaign created'],
    createdBy: body.createdBy ?? req.userId,
    operatingZone: body.operatingZone === 'outside' ? 'outside' : 'radès_ben_arous',
    fieldChecklist: Array.isArray(body.fieldChecklist) ? body.fieldChecklist : checklistForCampaignType(type),
    impactTargets: {
      familiesGoal: Number(scope.targetFamiliesCount) || 0,
      packsGoal: Number(body.impactTargets?.packsGoal) || 0,
    },
    metricsHistory: [],
    closureSignatures: [],
  });
  syncVolunteerMetrics(doc);
  await doc.save();
  const initialParticipants = [...new Set(body.participantVolunteerIds ?? [])];
  for (const pid of initialParticipants) {
    await addGamificationPoints(pid, POINTS.CAMPAIGN_PARTICIPATION_LINKED);
  }
  if (doc.status === 'active') {
    await trySendRsvpInvitePush(doc._id);
  }
  const created = await CampaignAction.findById(doc._id);
  res.status(201).json(created ? created.toJSON() : doc.toJSON());
});

/**
 * Changement de statut de campagne (manuel uniquement via cette route).
 * « cancelled » n’est jamais appliqué par un job — seulement par un utilisateur autorisé (voir requirePermission canChangeCampaignStatus).
 */
const updateStatus = asyncHandler(async (req, res) => {
  const { status, coSignerUserId } = req.body ?? {};
  const allowed = ['draft', 'active', 'completed', 'cancelled', 'archived'];
  if (!allowed.includes(status)) {
    throw new HttpError(400, 'Statut invalide.');
  }
  const doc = await CampaignAction.findById(req.params.id);
  if (!doc) throw new HttpError(404, 'Campagne introuvable.');
  const previousStatus = doc.status;
  /** Clôture à double signature : opt-in via `REQUIRE_DOUBLE_CLOSURE=true` (sinon une seule action « Terminé » suffit). */
  const requireDouble = process.env.REQUIRE_DOUBLE_CLOSURE === 'true';
  if (status === 'completed' && requireDouble) {
    if (!coSignerUserId || coSignerUserId === req.userId) {
      throw new HttpError(
        400,
        'Clôture à double validation : fournissez coSignerUserId (un autre responsable autorisé).',
      );
    }
    const cosigner = await User.findById(coSignerUserId);
    if (!cosigner || cosigner.archived) {
      throw new HttpError(400, 'Co-signataire invalide.');
    }
    const p1 = req.user.isAdmin || getRolePermissions(req.user.role).canChangeCampaignStatus;
    const p2 = cosigner.isAdmin || getRolePermissions(cosigner.role).canChangeCampaignStatus;
    if (!p1 || !p2) {
      throw new HttpError(403, 'Les deux signataires doivent être autorisés à modifier le statut des campagnes.');
    }
    doc.closureSignatures = [
      { userId: req.userId, signedAt: new Date() },
      { userId: coSignerUserId, signedAt: new Date() },
    ];
  } else if (status === 'completed' && !requireDouble) {
    doc.closureSignatures = [{ userId: req.userId, signedAt: new Date() }];
  }
  doc.status = status;
  doc.timeline = [...(doc.timeline ?? []), `Status updated to ${status}`];
  if (
    status === 'completed' &&
    previousStatus !== 'completed' &&
    !doc.completionGamificationAwardedAt &&
    (doc.participantVolunteerIds ?? []).length > 0
  ) {
    await addGamificationPointsToMany(doc.participantVolunteerIds, POINTS.CAMPAIGN_COMPLETED_AS_PARTICIPANT);
    doc.completionGamificationAwardedAt = new Date();
  }
  await doc.save();
  await appendAudit(req.user, {
    action: 'campaign.status_changed',
    entityType: 'campaign',
    entityId: doc._id.toString(),
    summary: `Campagne « ${doc.title} » → ${status}`,
    meta: { status, coSignerUserId: coSignerUserId ?? null },
  });
  if (status === 'active') {
    await trySendRsvpInvitePush(doc._id);
  }
  const fresh = await CampaignAction.findById(doc._id);
  res.json(fresh ? fresh.toJSON() : doc.toJSON());
});

const putChecklist = asyncHandler(async (req, res) => {
  const body = req.body ?? {};
  const items = body.fieldChecklist ?? body.items;
  if (!Array.isArray(items)) {
    throw new HttpError(400, 'Fournissez fieldChecklist ou items (tableau).');
  }
  const doc = await CampaignAction.findById(req.params.id);
  if (!doc) throw new HttpError(404, 'Campagne introuvable.');
  const p = getRolePermissions(req.user.role);
  if (
    !p.canModerateAction &&
    doc.owner?.responsibleUserId !== req.userId &&
    !req.user.isAdmin
  ) {
    throw new HttpError(403, 'Accès refusé.');
  }
  doc.fieldChecklist = items;
  doc.timeline = [...(doc.timeline ?? []), 'Check-list terrain mise à jour'];
  await doc.save();
  res.json(doc.toJSON());
});

const patchMetrics = asyncHandler(async (req, res) => {
  const { deliveredFamiliesCount, deliveredPacksCount, note } = req.body ?? {};
  const doc = await CampaignAction.findById(req.params.id);
  if (!doc) throw new HttpError(404, 'Campagne introuvable.');
  const p = getRolePermissions(req.user.role);
  if (!p.canModerateAction && doc.owner?.responsibleUserId !== req.userId && !req.user.isAdmin) {
    throw new HttpError(403, 'Accès refusé.');
  }
  doc.metrics = doc.metrics || {};
  if (deliveredFamiliesCount != null) {
    doc.metrics.deliveredFamiliesCount = Number(deliveredFamiliesCount);
  }
  if (deliveredPacksCount != null) {
    doc.metrics.deliveredPacksCount = Number(deliveredPacksCount);
  }
  doc.metricsHistory = [
    ...(doc.metricsHistory ?? []),
    {
      at: new Date(),
      deliveredFamiliesCount: doc.metrics.deliveredFamiliesCount ?? 0,
      deliveredPacksCount: doc.metrics.deliveredPacksCount ?? 0,
      note: String(note ?? ''),
      recordedByUserId: req.userId,
    },
  ];
  doc.timeline = [...(doc.timeline ?? []), 'Indicateurs d’impact mis à jour'];
  await doc.save();
  res.json(doc.toJSON());
});

const assignResponsible = asyncHandler(async (req, res) => {
  const { userId } = req.body ?? {};
  const doc = await CampaignAction.findById(req.params.id);
  if (!doc) throw new HttpError(404, 'Campagne introuvable.');
  doc.owner = { ...doc.owner, responsibleUserId: userId ?? null };
  doc.timeline = [...(doc.timeline ?? []), `Responsible assigned (${userId})`];
  await doc.save();
  res.json(doc.toJSON());
});

const linkFamily = asyncHandler(async (req, res) => {
  const { familyId } = req.body ?? {};
  if (!familyId) throw new HttpError(400, 'familyId requis.');
  const doc = await CampaignAction.findById(req.params.id);
  if (!doc) throw new HttpError(404, 'Campagne introuvable.');
  const next = Array.from(new Set([...(doc.beneficiaryFamilyIds ?? []), familyId]));
  doc.beneficiaryFamilyIds = next;
  doc.timeline = [...(doc.timeline ?? []), `Family linked (${familyId})`];
  await doc.save();
  res.json(doc.toJSON());
});

const unlinkFamily = asyncHandler(async (req, res) => {
  const { familyId } = req.params;
  const doc = await CampaignAction.findById(req.params.id);
  if (!doc) throw new HttpError(404, 'Campagne introuvable.');
  doc.beneficiaryFamilyIds = (doc.beneficiaryFamilyIds ?? []).filter((id) => id !== familyId);
  doc.timeline = [...(doc.timeline ?? []), `Family unlinked (${familyId})`];
  await doc.save();
  res.json(doc.toJSON());
});

const linkVolunteer = asyncHandler(async (req, res) => {
  const { userId } = req.body ?? {};
  if (!userId) throw new HttpError(400, 'userId requis.');
  const doc = await CampaignAction.findById(req.params.id);
  if (!doc) throw new HttpError(404, 'Campagne introuvable.');
  const before = new Set(doc.participantVolunteerIds ?? []);
  const next = Array.from(new Set([...(doc.participantVolunteerIds ?? []), userId]));
  doc.participantVolunteerIds = next;
  if (!before.has(userId)) {
    await addGamificationPoints(userId, POINTS.CAMPAIGN_PARTICIPATION_LINKED);
  }
  syncVolunteerMetrics(doc);
  doc.timeline = [...(doc.timeline ?? []), `Volunteer participant linked (${userId})`];
  await doc.save();
  res.json(doc.toJSON());
});

const unlinkVolunteer = asyncHandler(async (req, res) => {
  const { userId } = req.params;
  const doc = await CampaignAction.findById(req.params.id);
  if (!doc) throw new HttpError(404, 'Campagne introuvable.');
  doc.participantVolunteerIds = (doc.participantVolunteerIds ?? []).filter((id) => id !== userId);
  syncVolunteerMetrics(doc);
  doc.timeline = [...(doc.timeline ?? []), `Volunteer participant unlinked (${userId})`];
  await doc.save();
  res.json(doc.toJSON());
});

const setBeneficiaries = asyncHandler(async (req, res) => {
  const { familyIds } = req.body ?? {};
  if (!Array.isArray(familyIds)) {
    throw new HttpError(400, 'familyIds doit être un tableau.');
  }
  const doc = await CampaignAction.findById(req.params.id);
  if (!doc) throw new HttpError(404, 'Campagne introuvable.');
  doc.beneficiaryFamilyIds = Array.from(new Set(familyIds));
  doc.timeline = [...(doc.timeline ?? []), 'Beneficiary families updated (bulk).'];
  await doc.save();
  res.json(doc.toJSON());
});

const setParticipants = asyncHandler(async (req, res) => {
  const { userIds } = req.body ?? {};
  if (!Array.isArray(userIds)) {
    throw new HttpError(400, 'userIds doit être un tableau.');
  }
  const doc = await CampaignAction.findById(req.params.id);
  if (!doc) throw new HttpError(404, 'Campagne introuvable.');
  const before = new Set(doc.participantVolunteerIds ?? []);
  const next = Array.from(new Set(userIds));
  for (const id of next) {
    if (!before.has(id)) {
      await addGamificationPoints(id, POINTS.CAMPAIGN_PARTICIPATION_LINKED);
    }
  }
  doc.participantVolunteerIds = next;
  syncVolunteerMetrics(doc);
  doc.timeline = [...(doc.timeline ?? []), 'Volunteer participants updated (bulk).'];
  await doc.save();
  res.json(doc.toJSON());
});

const saveRapportActivite = asyncHandler(async (req, res) => {
  const { getRolePermissions } = require('../constants/roles');
  const perms = getRolePermissions(req.user.role);
  const doc = await CampaignAction.findById(req.params.id);
  if (!doc) throw new HttpError(404, 'Campagne introuvable.');
  const responsibleId = doc.owner?.responsibleUserId;
  const participants = doc.participantVolunteerIds ?? [];
  const canWrite =
    req.user.isAdmin ||
    perms.canValidateRapportActivite ||
    perms.canModerateAction ||
    responsibleId === req.userId ||
    participants.includes(req.userId);
  if (!canWrite) {
    throw new HttpError(403, 'Accès refusé pour ce rapport.');
  }
  const now = new Date().toISOString();
  doc.rapportActivite = {
    ...(req.body ?? {}),
    filledAt: req.body?.filledAt ?? now,
    filledByUserId: req.userId,
  };
  doc.timeline = [...(doc.timeline ?? []), "Rapport d'activité enregistré"];
  await doc.save();
  res.json(doc.toJSON());
});

const saveRapportsSectionDirection = asyncHandler(async (req, res) => {
  const doc = await CampaignAction.findById(req.params.id);
  if (!doc) throw new HttpError(404, 'Campagne introuvable.');
  if (doc.status !== 'completed') {
    throw new HttpError(400, 'Les rapports section → direction ne sont requis qu’une fois la campagne terminée.');
  }
  const section = doc.scope?.section;
  if (!section) {
    throw new HttpError(400, 'Section de campagne non renseignée (scope.section).');
  }
  const canSubmit =
    req.user.isAdmin || canSubmitRapportsSectionDirection(req.user.role, section);
  if (!canSubmit) {
    throw new HttpError(403, 'Seul le responsable de cette section peut transmettre ces rapports.');
  }
  const body = req.body ?? {};
  const prev = doc.rapportsSectionDirection && typeof doc.rapportsSectionDirection === 'object'
    ? doc.rapportsSectionDirection
    : {};
  const now = new Date().toISOString();
  const next = { ...prev };

  if (body.morale !== undefined) {
    const text = String(body.morale?.contenu ?? '').trim();
    if (!text) {
      throw new HttpError(400, 'Le rapport moral ne peut pas être vide.');
    }
    next.morale = {
      contenu: text,
      deliveredAt: now,
      deliveredByUserId: req.userId,
    };
  }
  if (body.financier !== undefined) {
    const text = String(body.financier?.contenu ?? '').trim();
    if (!text) {
      throw new HttpError(400, 'Le rapport financier ne peut pas être vide.');
    }
    next.financier = {
      contenu: text,
      deliveredAt: now,
      deliveredByUserId: req.userId,
    };
  }
  if (body.morale === undefined && body.financier === undefined) {
    throw new HttpError(400, 'Fournissez morale et/ou financier (objets { contenu }).');
  }

  doc.rapportsSectionDirection = next;
  doc.timeline = [...(doc.timeline ?? []), 'Rapports section (moral / financier) transmis à la direction'];
  await doc.save();
  res.json(doc.toJSON());
});

const patchMyRsvp = asyncHandler(async (req, res) => {
  const status = req.body?.status;
  if (status !== 'joining' && status !== 'declined') {
    throw new HttpError(400, 'status doit être « joining » ou « declined ».');
  }
  const doc = await CampaignAction.findById(req.params.id);
  if (!doc) throw new HttpError(404, 'Campagne introuvable.');
  assertCampaignAccess(doc, req);
  if (!isCampaignValidatedForRsvp(doc)) {
    throw new HttpError(400, 'Le RSVP n’est pas ouvert pour cette campagne (statut ou dates).');
  }
  if (!isRsvpEditableByDate(doc)) {
    throw new HttpError(400, 'Le délai de confirmation est dépassé (jour de la campagne ou après).');
  }
  const alreadyParticipant = (doc.participantVolunteerIds ?? []).includes(req.userId);
  const ids = new Set(doc.participantVolunteerIds ?? []);
  ids.add(req.userId);
  doc.participantVolunteerIds = Array.from(ids);
  if (status === 'joining' && !alreadyParticipant) {
    await addGamificationPoints(req.userId, POINTS.CAMPAIGN_PARTICIPATION_LINKED);
  }
  syncVolunteerMetrics(doc);
  doc.participantRsvp = doc.participantRsvp && typeof doc.participantRsvp === 'object' ? { ...doc.participantRsvp } : {};
  doc.participantRsvp[req.userId] = {
    status,
    updatedAt: new Date().toISOString(),
  };
  doc.timeline = [...(doc.timeline ?? []), `RSVP ${status} (${req.userId})`];
  await doc.save();
  res.json(doc.toJSON());
});

const getRsvpSummary = asyncHandler(async (req, res) => {
  const doc = await CampaignAction.findById(req.params.id).lean();
  if (!doc) throw new HttpError(404, 'Campagne introuvable.');

  const seeAll = req.user.isAdmin || getRolePermissions(req.user.role).canViewFullActivityTrace;
  const sectionId = getSectionIdForRole(req.user.role);
  const sectionMatch = sectionId && doc.scope?.section === sectionId;
  const campaignAccess =
    seeAll ||
    doc.owner?.responsibleUserId === req.userId ||
    (doc.participantVolunteerIds ?? []).includes(req.userId) ||
    sectionMatch ||
    isCampaignVisibleToAllMembers(doc);
  if (!campaignAccess) {
    throw new HttpError(403, 'Accès refusé à cette campagne.');
  }

  const participants = doc.participantVolunteerIds ?? [];
  const rsvpKeys = Object.keys(doc.participantRsvp && typeof doc.participantRsvp === 'object' ? doc.participantRsvp : {});
  const canViewAll =
    req.user.isAdmin ||
    canViewCampaignRsvpList(req.userId, req.user.role, doc, req.user.isAdmin) ||
    getRolePermissions(req.user.role).canModerateAction;

  const idsForRows = canViewAll
    ? Array.from(new Set([...participants, ...rsvpKeys]))
    : [req.userId];

  const users = await User.find({ _id: { $in: idsForRows } })
    .select('fullName email')
    .lean();
  const byId = Object.fromEntries(users.map((u) => [u._id.toString(), u]));

  const rsvp = doc.participantRsvp && typeof doc.participantRsvp === 'object' ? doc.participantRsvp : {};
  const rows = idsForRows.map((uid) => {
    const r = rsvp[uid];
    const u = byId[uid];
    return {
      userId: uid,
      fullName: u?.fullName ?? uid,
      email: u?.email ?? '',
      status: r?.status ?? null,
      updatedAt: r?.updatedAt ?? null,
    };
  });

  res.json({
    validatedForRsvp: isCampaignValidatedForRsvp(doc),
    rsvpEditable: isCampaignValidatedForRsvp(doc) && isRsvpEditableByDate(doc),
    canViewAll,
    myUserId: req.userId,
    participants: rows,
    rsvpInviteSentAt: doc.rsvpInviteSentAt ?? null,
  });
});

const manualNotifyParticipants = asyncHandler(async (req, res) => {
  const message = String(req.body?.message ?? '').trim();
  if (!message || message.length > 500) {
    throw new HttpError(400, 'Message requis (500 caractères max).');
  }
  const doc = await CampaignAction.findById(req.params.id);
  if (!doc) throw new HttpError(404, 'Campagne introuvable.');
  if (!canSendManualCampaignNotify(req.userId, req.user.role, doc, req.user.isAdmin)) {
    throw new HttpError(403, 'Vous ne pouvez pas envoyer de notification sur cette campagne.');
  }
  const ids = [...new Set(doc.participantVolunteerIds ?? [])];
  if (!ids.length) {
    throw new HttpError(400, 'Aucun bénévole participant à notifier.');
  }
  const actionId = doc._id.toString();
  const { sent, errors } = await sendPushToUserIds(ids, {
    title: `Campagne : ${doc.title}`,
    body: message,
    data: { type: 'campaign_manual', actionId },
  });
  await appendAudit(req.user, {
    action: 'campaign.manual_push',
    entityType: 'campaign',
    entityId: actionId,
    summary: `Notification manuelle aux participants (${sent} envois)`,
    meta: { messagePreview: message.slice(0, 120), errors },
  });
  res.json({ sent, errors, participantCount: ids.length });
});

module.exports = {
  list,
  getById,
  listPublicShowcase,
  getPublicShowcaseById,
  patchPublicShowcase,
  create,
  updateStatus,
  putChecklist,
  patchMetrics,
  assignResponsible,
  linkFamily,
  unlinkFamily,
  linkVolunteer,
  unlinkVolunteer,
  setBeneficiaries,
  setParticipants,
  saveRapportActivite,
  saveRapportsSectionDirection,
  patchMyRsvp,
  getRsvpSummary,
  manualNotifyParticipants,
};
