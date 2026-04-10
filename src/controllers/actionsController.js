const CampaignAction = require('../models/CampaignAction');
const User = require('../models/User');
const { getRolePermissions } = require('../constants/roles');
const { checklistForCampaignType } = require('../constants/fieldChecklists');
const { HttpError } = require('../utils/httpError');
const { asyncHandler } = require('../utils/asyncHandler');
const { appendAudit } = require('../services/auditService');

function syncVolunteerMetrics(doc) {
  const n = (doc.participantVolunteerIds ?? []).length;
  doc.metrics = doc.metrics || {};
  doc.metrics.volunteerParticipantsCount = n;
}

const list = asyncHandler(async (req, res) => {
  const seeAll = req.user.isAdmin || getRolePermissions(req.user.role).canViewFullActivityTrace;
  const query = seeAll
    ? {}
    : {
        $or: [
          { 'owner.responsibleUserId': req.userId },
          { participantVolunteerIds: req.userId },
        ],
      };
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
  const allowed =
    seeAll ||
    doc.owner?.responsibleUserId === req.userId ||
    (doc.participantVolunteerIds ?? []).includes(req.userId);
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
  const doc = await CampaignAction.create({
    type,
    title: body.title,
    description: body.description ?? '',
    status: body.status ?? 'draft',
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
  res.status(201).json(doc.toJSON());
});

const updateStatus = asyncHandler(async (req, res) => {
  const { status, coSignerUserId } = req.body ?? {};
  const allowed = ['draft', 'active', 'completed', 'cancelled', 'archived'];
  if (!allowed.includes(status)) {
    throw new HttpError(400, 'Statut invalide.');
  }
  const doc = await CampaignAction.findById(req.params.id);
  if (!doc) throw new HttpError(404, 'Campagne introuvable.');
  const requireDouble = process.env.REQUIRE_DOUBLE_CLOSURE !== 'false';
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
    const p1 = getRolePermissions(req.user.role);
    const p2 = getRolePermissions(cosigner.role);
    if (!p1.canModerateAction || !p2.canModerateAction) {
      throw new HttpError(403, 'Les deux signataires doivent avoir des droits de pilotage d’action.');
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
  await doc.save();
  await appendAudit(req.user, {
    action: 'campaign.status_changed',
    entityType: 'campaign',
    entityId: doc._id.toString(),
    summary: `Campagne « ${doc.title} » → ${status}`,
    meta: { status, coSignerUserId: coSignerUserId ?? null },
  });
  res.json(doc.toJSON());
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
  const next = Array.from(new Set([...(doc.participantVolunteerIds ?? []), userId]));
  doc.participantVolunteerIds = next;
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
  doc.participantVolunteerIds = Array.from(new Set(userIds));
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

module.exports = {
  list,
  getById,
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
};
