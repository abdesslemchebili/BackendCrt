const ActionDemand = require('../models/ActionDemand');
const CampaignAction = require('../models/CampaignAction');
const { getRolePermissions } = require('../constants/roles');
const { getSectionIdForRole } = require('../utils/sectionRapportsDirection');
const { checklistForCampaignType } = require('../constants/fieldChecklists');
const { addGamificationPoints, POINTS } = require('../services/gamificationService');
const { HttpError } = require('../utils/httpError');
const { asyncHandler } = require('../utils/asyncHandler');
const { appendAudit } = require('../services/auditService');

const CAMPAIGN_STATUSES_VISIBLE_TO_ALL_MEMBERS = ['active', 'completed', 'cancelled', 'archived'];

function isCampaignVisibleToAllMembers(doc) {
  return doc?.status && CAMPAIGN_STATUSES_VISIBLE_TO_ALL_MEMBERS.includes(doc.status);
}

function syncVolunteerMetrics(doc) {
  const n = (doc.participantVolunteerIds ?? []).length;
  doc.metrics = doc.metrics || {};
  doc.metrics.volunteerParticipantsCount = n;
}

/** Le demandeur doit pouvoir « voir » la campagne pour s’y désigner chef d’action. */
function assertApplicantCanAccessCampaign(req, action) {
  const applicantId = req.userId;
  const p = getRolePermissions(req.user.role);
  const seeAll = req.user.isAdmin || p.canViewFullActivityTrace;
  const sectionId = getSectionIdForRole(req.user.role);
  const sectionMatch = sectionId && action.scope?.section === sectionId;
  const allowed =
    seeAll ||
    action.owner?.responsibleUserId === applicantId ||
    (action.participantVolunteerIds ?? []).includes(applicantId) ||
    sectionMatch ||
    isCampaignVisibleToAllMembers(action);
  if (!allowed) {
    throw new HttpError(403, 'Accès à cette campagne refusé.');
  }
}

const list = asyncHandler(async (req, res) => {
  const canSeeAll = req.user.isAdmin || getRolePermissions(req.user.role).canApproveDemand;
  const filter = canSeeAll ? {} : { applicantUserId: req.userId };
  const demands = await ActionDemand.find(filter).sort({ updatedAt: -1 }).lean();
  res.json(
    demands.map((d) => ({
      ...d,
      id: d._id.toString(),
      _id: undefined,
    })),
  );
});

/**
 * Crée la fiche / demande et traite tout de suite : le demandeur devient chef d’action
 * (nouvelle campagne en brouillon, ou campagne existante mise à jour).
 */
const create = asyncHandler(async (req, res) => {
  const body = req.body ?? {};
  const applicantId = req.userId;
  const proposalMode = body.proposalMode ?? 'existing_action';

  let linkedAction = null;
  let finalActionId = null;

  if (proposalMode === 'new_action') {
    const draft = body.proposedActionDraft;
    if (!draft || !draft.title) {
      throw new HttpError(400, 'Brouillon de campagne invalide (titre requis).');
    }
    const type = draft.type ?? 'aid_campaign';
    const scope = { ...(draft.scope && typeof draft.scope === 'object' ? draft.scope : {}) };
    if (body.fiche && body.fiche.section) {
      scope.section = body.fiche.section;
    }
    const participantVolunteerIds = [...new Set([applicantId, ...((draft.participantVolunteerIds ?? []).filter(Boolean))])];

    linkedAction = await CampaignAction.create({
      type,
      title: draft.title,
      description: draft.description ?? '',
      status: 'draft',
      scope,
      logistics: draft.logistics && typeof draft.logistics === 'object' ? draft.logistics : {},
      owner: { responsibleUserId: applicantId },
      beneficiaryFamilyIds: Array.isArray(draft.beneficiaryFamilyIds) ? draft.beneficiaryFamilyIds : [],
      participantVolunteerIds,
      metrics: {
        deliveredFamiliesCount: 0,
        deliveredPacksCount: 0,
        volunteerParticipantsCount: participantVolunteerIds.length || 0,
      },
      timeline: ['Campagne créée depuis une fiche d’action', `Chef d’action : demandeur (${applicantId})`],
      createdBy: applicantId,
      operatingZone: draft.operatingZone === 'outside' ? 'outside' : 'radès_ben_arous',
      fieldChecklist: checklistForCampaignType(type),
      impactTargets: {
        familiesGoal: Number(scope.targetFamiliesCount) || 0,
        packsGoal: Number(draft.impactTargets?.packsGoal) || 0,
      },
      metricsHistory: [],
      closureSignatures: [],
    });
    syncVolunteerMetrics(linkedAction);
    await linkedAction.save();
    for (const pid of participantVolunteerIds) {
      await addGamificationPoints(pid, POINTS.CAMPAIGN_PARTICIPATION_LINKED);
    }
    finalActionId = linkedAction._id.toString();
  } else if (proposalMode === 'existing_action') {
    const aid = body.actionId;
    if (!aid) {
      throw new HttpError(400, 'Campagne existante requise.');
    }
    linkedAction = await CampaignAction.findById(aid);
    if (!linkedAction) {
      throw new HttpError(404, 'Campagne introuvable.');
    }
    assertApplicantCanAccessCampaign(req, linkedAction);
    linkedAction.owner = { ...linkedAction.owner, responsibleUserId: applicantId };
    linkedAction.timeline = [
      ...(linkedAction.timeline ?? []),
      `Chef d’action : demandeur (${applicantId}) — fiche d’action`,
    ];
    await linkedAction.save();
    finalActionId = aid;
  } else {
    throw new HttpError(400, 'Mode de proposition invalide.');
  }

  const doc = await ActionDemand.create({
    actionId: finalActionId,
    proposalMode,
    proposedActionDraft: body.proposedActionDraft ?? null,
    fiche: body.fiche ?? {},
    applicantUserId: applicantId,
    applicantRole: body.applicantRole ?? req.user.role,
    motivation: body.motivation ?? '',
    requestedResponsibility: 'lead',
    status: 'approved',
    reviewNote: 'Traitement automatique : le demandeur est chef d’action.',
    timeline: [
      'Fiche enregistrée',
      'Approuvé automatiquement — le demandeur est chef d’action sur la campagne liée.',
    ],
  });

  await appendAudit(req.user, {
    action: 'demand.created_auto_approved',
    entityType: 'action_demand',
    entityId: doc._id.toString(),
    summary: `Fiche d’action — chef d’action : ${applicantId} — campagne ${finalActionId}`,
    meta: { actionId: finalActionId, proposalMode },
  });

  res.status(201).json({
    demand: doc.toJSON(),
    action: linkedAction ? linkedAction.toJSON() : null,
  });
});

const updateStatus = asyncHandler(async (req, res) => {
  const { status, reviewNote = '' } = req.body ?? {};
  const allowed = ['pending', 'approved', 'rejected', 'needs_revision'];
  if (!allowed.includes(status)) {
    throw new HttpError(400, 'Statut invalide.');
  }
  const doc = await ActionDemand.findById(req.params.id);
  if (!doc) throw new HttpError(404, 'Demande introuvable.');
  const prev = doc.status;
  doc.status = status;
  doc.reviewNote = reviewNote;
  doc.timeline = [...(doc.timeline ?? []), `Demand set to ${status}`];
  await doc.save();
  await appendAudit(req.user, {
    action: 'demand.status_changed',
    entityType: 'action_demand',
    entityId: doc._id.toString(),
    summary: `Demande ${prev} → ${status}`,
    meta: { previousStatus: prev, status, reviewNote, actionId: doc.actionId },
  });
  res.json(doc.toJSON());
});

const approveAndAssign = asyncHandler(async (req, res) => {
  const { actionId } = req.body ?? {};
  if (!actionId) throw new HttpError(400, 'actionId requis.');
  const demand = await ActionDemand.findById(req.params.id);
  if (!demand) throw new HttpError(404, 'Demande introuvable.');
  const action = await CampaignAction.findById(actionId);
  if (!action) throw new HttpError(404, 'Campagne introuvable.');

  demand.status = 'approved';
  demand.reviewNote = demand.reviewNote || 'Approved and assigned.';
  demand.timeline = [...(demand.timeline ?? []), 'Approved and assigned.'];
  await demand.save();

  action.owner = { ...action.owner, responsibleUserId: demand.applicantUserId };
  action.timeline = [...(action.timeline ?? []), `Responsible assigned (${demand.applicantUserId})`];
  await action.save();

  await appendAudit(req.user, {
    action: 'demand.approve_assign',
    entityType: 'action_demand',
    entityId: demand._id.toString(),
    summary: `Demande approuvée et assignée à la campagne ${action.title}`,
    meta: { actionId, applicantUserId: demand.applicantUserId },
  });

  res.json({
    action: action.toJSON(),
    demand: demand.toJSON(),
  });
});

module.exports = { list, create, updateStatus, approveAndAssign };
