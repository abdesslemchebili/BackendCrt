const ActionDemand = require('../models/ActionDemand');
const CampaignAction = require('../models/CampaignAction');
const { getRolePermissions } = require('../constants/roles');
const { HttpError } = require('../utils/httpError');
const { asyncHandler } = require('../utils/asyncHandler');
const { appendAudit } = require('../services/auditService');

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

const create = asyncHandler(async (req, res) => {
  const body = req.body ?? {};
  const doc = await ActionDemand.create({
    actionId: body.actionId ?? null,
    proposalMode: body.proposalMode ?? 'existing_action',
    proposedActionDraft: body.proposedActionDraft ?? null,
    fiche: body.fiche ?? {},
    applicantUserId: req.userId,
    applicantRole: body.applicantRole ?? req.user.role,
    motivation: body.motivation ?? '',
    requestedResponsibility: body.requestedResponsibility ?? '',
    status: 'pending',
    reviewNote: '',
    timeline: ['Demand submitted'],
  });
  res.status(201).json(doc.toJSON());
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
