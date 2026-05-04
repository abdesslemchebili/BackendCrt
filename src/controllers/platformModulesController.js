const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const User = require('../models/User');
const CampaignAction = require('../models/CampaignAction');
const Attachment = require('../models/Attachment');
const SignalReport = require('../models/SignalReport');
const InternalRemark = require('../models/InternalRemark');
const VolunteerAbsence = require('../models/VolunteerAbsence');
const Partner = require('../models/Partner');
const ReferralRequest = require('../models/ReferralRequest');
const BureauTodo = require('../models/BureauTodo');
const VolunteerCertificateRequest = require('../models/VolunteerCertificateRequest');
const FaqEntry = require('../models/FaqEntry');
const InternalDocument = require('../models/InternalDocument');
const NewsPost = require('../models/NewsPost');
const CampaignEvaluation = require('../models/CampaignEvaluation');
const { logger } = require('../logger');
const { hasPermission } = require('../services/effectivePermissions');
const { HttpError } = require('../utils/httpError');
const { asyncHandler } = require('../utils/asyncHandler');
const { UPLOAD_ROOT } = require('../middleware/uploadLocal');
const { convertUploadToWebpIfImage } = require('../utils/imageWebp');
const { buildVolunteerCertificatePdf } = require('../utils/certificatePdf');
const { addGamificationPoints } = require('../services/gamificationService');
const {
  QUIZ_CATEGORY_QUESTION_COUNTS,
  ALL_QUIZ_CATEGORY_IDS,
  SCENARIO_CATEGORY_IDS,
  SCENARIO_IDS_SET,
  computeFormationQuizPoints,
  formationScenarioPoints,
} = require('../constants/formationGamification');
const {
  sendReferralInvitationEmail,
  sendReferralAcceptedEmail,
  sendCertificateReadyEmail,
} = require('../services/transactionalEmails');

const CERT_VALIDATORS_REQUIRED = 3;

function j(doc) {
  if (!doc) return null;
  return doc.toJSON ? doc.toJSON() : doc;
}

function assertRevision(doc, revision) {
  if (revision == null || Number(revision) !== doc.revision) {
    throw new HttpError(
      409,
      'Conflit de version : un autre utilisateur a modifié cet enregistrement. Rechargez puis réessayez.',
    );
  }
}

/** Corps API : chaîne AAAA-MM-JJ ou ISO ; `null` / `''` efface l’échéance. */
function parseDueDateInput(v) {
  if (v === null || v === '') return null;
  if (v === undefined) return undefined;
  const s = String(v).trim();
  if (s === '') return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    return new Date(`${s}T12:00:00.000Z`);
  }
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) throw new HttpError(400, 'Échéance invalide.');
  return d;
}

// --- Signalisation ---

const listSignals = asyncHandler(async (req, res) => {
  const q = {};
  if (!hasPermission(req.user, 'canManageSignalReports')) {
    q.reporterUserId = req.userId;
  }
  const items = await SignalReport.find(q).sort({ createdAt: -1 }).limit(200).lean();
  res.json(items.map((x) => ({ ...x, id: x._id.toString(), _id: undefined })));
});

const createSignal = asyncHandler(async (req, res) => {
  if (!hasPermission(req.user, 'canCreateSignalReport')) {
    throw new HttpError(403, 'Accès refusé.');
  }
  const type = String(req.body?.type ?? '');
  const description = String(req.body?.description ?? '').trim();
  if (!['logistique', 'securite', 'social', 'autre'].includes(type) || !description) {
    throw new HttpError(400, 'Type et description requis.');
  }
  let attachmentId = req.body?.attachmentId ? String(req.body.attachmentId) : null;
  if (req.file) {
    const normalized = await convertUploadToWebpIfImage(req.file);
    const att = await Attachment.create({
      entityType: 'signal_report',
      entityId: 'pending',
      storedName: normalized.storedName,
      originalName: req.file.originalname ?? '',
      mimeType: normalized.mimeType,
      size: normalized.size,
      uploadedByUserId: req.userId,
    });
    attachmentId = att.id;
  }
  const doc = await SignalReport.create({
    reporterUserId: req.userId,
    type,
    description,
    attachmentId,
    status: 'en_attente',
  });
  if (attachmentId && req.file) {
    await Attachment.findByIdAndUpdate(attachmentId, { entityId: doc.id });
  }
  res.status(201).json(j(doc));
});

const patchSignal = asyncHandler(async (req, res) => {
  if (!hasPermission(req.user, 'canManageSignalReports')) {
    throw new HttpError(403, 'Accès refusé.');
  }
  const doc = await SignalReport.findById(req.params.id);
  if (!doc) throw new HttpError(404, 'Signalement introuvable.');
  const status = req.body?.status;
  if (status && ['en_attente', 'en_cours', 'resolu'].includes(status)) {
    doc.status = status;
  }
  await doc.save();
  res.json(j(doc));
});

// --- Remarques internes ---

const listInternalRemarks = asyncHandler(async (req, res) => {
  if (!hasPermission(req.user, 'canAccessInternalRemarks')) {
    throw new HttpError(403, 'Accès refusé.');
  }
  const items = await InternalRemark.find({}).sort({ createdAt: -1 }).limit(200);
  res.json(items.map((x) => j(x)));
});

const createInternalRemark = asyncHandler(async (req, res) => {
  if (!hasPermission(req.user, 'canAccessInternalRemarks')) {
    throw new HttpError(403, 'Accès refusé.');
  }
  const body = String(req.body?.body ?? '').trim();
  if (!body) throw new HttpError(400, 'Texte requis.');
  const doc = await InternalRemark.create({ authorUserId: req.userId, body });
  res.status(201).json(j(doc));
});

const commentInternalRemark = asyncHandler(async (req, res) => {
  if (!hasPermission(req.user, 'canAccessInternalRemarks')) {
    throw new HttpError(403, 'Accès refusé.');
  }
  const doc = await InternalRemark.findById(req.params.id);
  if (!doc) throw new HttpError(404, 'Remarque introuvable.');
  assertRevision(doc, req.body?.revision);
  const body = String(req.body?.body ?? '').trim();
  if (!body) throw new HttpError(400, 'Commentaire requis.');
  doc.comments.push({ userId: req.userId, body });
  doc.revision += 1;
  await doc.save();
  res.json(j(doc));
});

const patchInternalRemark = asyncHandler(async (req, res) => {
  if (!hasPermission(req.user, 'canAccessInternalRemarks')) {
    throw new HttpError(403, 'Accès refusé.');
  }
  const doc = await InternalRemark.findById(req.params.id);
  if (!doc) throw new HttpError(404, 'Remarque introuvable.');
  assertRevision(doc, req.body?.revision);
  if (req.body?.treated != null) {
    doc.treated = !!req.body.treated;
    doc.treatedAt = doc.treated ? new Date() : null;
    doc.treatedByUserId = doc.treated ? req.userId : null;
  }
  doc.revision += 1;
  await doc.save();
  res.json(j(doc));
});

// --- Absences ---

const listMyAbsences = asyncHandler(async (req, res) => {
  if (!hasPermission(req.user, 'canDeclareOwnAbsence')) {
    throw new HttpError(403, 'Accès refusé.');
  }
  const items = await VolunteerAbsence.find({ userId: req.userId }).sort({ startDate: -1 });
  res.json(items.map((x) => j(x)));
});

const createAbsence = asyncHandler(async (req, res) => {
  if (!hasPermission(req.user, 'canDeclareOwnAbsence')) {
    throw new HttpError(403, 'Accès refusé.');
  }
  const startDate = String(req.body?.startDate ?? '').slice(0, 10);
  const endDate = String(req.body?.endDate ?? '').slice(0, 10);
  const justification = String(req.body?.justification ?? '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate) || !justification) {
    throw new HttpError(400, 'Dates (AAAA-MM-JJ) et justification requises.');
  }
  if (endDate < startDate) {
    throw new HttpError(400, 'La date de fin doit être après le début.');
  }
  const doc = await VolunteerAbsence.create({
    userId: req.userId,
    startDate,
    endDate,
    justification,
  });
  res.status(201).json(j(doc));
});

const deleteAbsence = asyncHandler(async (req, res) => {
  if (!hasPermission(req.user, 'canDeclareOwnAbsence')) {
    throw new HttpError(403, 'Accès refusé.');
  }
  const doc = await VolunteerAbsence.findById(req.params.id);
  if (!doc || doc.userId !== req.userId) {
    throw new HttpError(404, 'Absence introuvable.');
  }
  await doc.deleteOne();
  await VolunteerAbsence.syncVolunteerOperationalStatus(req.userId);
  res.json({ ok: true });
});

const listTeamAbsences = asyncHandler(async (req, res) => {
  if (!hasPermission(req.user, 'canViewTeamAbsences')) {
    throw new HttpError(403, 'Accès refusé.');
  }
  const items = await VolunteerAbsence.find({}).sort({ startDate: -1 }).limit(500).lean();
  res.json(items.map((x) => ({ ...x, id: x._id.toString(), _id: undefined })));
});

// --- Gamification ---

const leaderboard = asyncHandler(async (req, res) => {
  if (!hasPermission(req.user, 'canViewLeaderboard')) {
    throw new HttpError(403, 'Accès refusé.');
  }
  const users = await User.find({ archived: false })
    .sort({ 'gamification.points': -1 })
    .limit(50)
    .select('fullName role gamification avatarUrl')
    .lean({ virtuals: true });
  res.json(
    users.map((u, idx) => ({
      rank: idx + 1,
      id: u._id.toString(),
      fullName: u.fullName,
      role: u.role,
      points: u.gamification?.points ?? 0,
      badges: u.gamification?.badges ?? [],
    })),
  );
});

const patchUserGamification = asyncHandler(async (req, res) => {
  if (!hasPermission(req.user, 'canManageGamification')) {
    throw new HttpError(403, 'Accès refusé.');
  }
  const user = await User.findById(req.params.userId);
  if (!user) throw new HttpError(404, 'Utilisateur introuvable.');
  const delta = Number(req.body?.pointsDelta);
  if (Number.isFinite(delta) && delta !== 0) {
    await addGamificationPoints(req.params.userId, delta);
  }
  if (req.body?.badgeKey && req.body?.badgeLabel) {
    user.gamification = user.gamification || {};
    user.gamification.badges = user.gamification.badges || [];
    user.gamification.badges.push({
      key: String(req.body.badgeKey),
      label: String(req.body.badgeLabel),
      earnedAt: new Date(),
    });
    await user.save();
  }
  const fresh = await User.findById(req.params.userId);
  res.json(fresh.toJSON());
});

/**
 * Crédite points classement + badges formation (app Jeux & Formation), une fois par module / scénario.
 * Le serveur recalcule les points ; le client ne transmet pas un montant arbitraire.
 */
function collectFormationBadgeDeltas(user) {
  user.gamification = user.gamification || {};
  user.gamification.formationCredits = user.gamification.formationCredits || {};
  const fc = user.gamification.formationCredits;
  const quiz = new Set(fc.quizCategories || []);
  const scen = new Set(fc.scenarioIds || []);
  const existing = new Set((user.gamification.badges || []).map((b) => b.key));
  const out = [];
  if (quiz.size >= 1 && !existing.has('formation_premier_quiz')) {
    out.push({ key: 'formation_premier_quiz', label: 'Premier module quiz (application)' });
  }
  if (scen.size >= 1 && !existing.has('formation_premier_scenario')) {
    out.push({ key: 'formation_premier_scenario', label: 'Premier scénario terrain (application)' });
  }
  const allQuiz = ALL_QUIZ_CATEGORY_IDS.length > 0 && ALL_QUIZ_CATEGORY_IDS.every((id) => quiz.has(id));
  if (allQuiz && !existing.has('formation_tous_quiz')) {
    out.push({ key: 'formation_tous_quiz', label: 'Tous les modules quiz (application)' });
  }
  const allScen =
    SCENARIO_CATEGORY_IDS.length > 0 &&
    SCENARIO_CATEGORY_IDS.every((cid) => [...scen].some((id) => String(id).startsWith(`${cid}_sc_`)));
  if (allScen && !existing.has('formation_tous_scenarios')) {
    out.push({ key: 'formation_tous_scenarios', label: 'Tous les thèmes scénarios explorés (application)' });
  }
  return out;
}

const claimFormationReward = asyncHandler(async (req, res) => {
  const user = await User.findById(req.userId);
  if (!user) throw new HttpError(404, 'Utilisateur introuvable.');

  user.gamification = user.gamification || {};
  user.gamification.formationCredits = user.gamification.formationCredits || {};
  const fc = user.gamification.formationCredits;
  fc.quizCategories = fc.quizCategories || [];
  fc.scenarioIds = fc.scenarioIds || [];
  user.gamification.badges = user.gamification.badges || [];

  const body = req.body ?? {};
  const type = body.type;

  if (type === 'quiz') {
    const categoryId = String(body.categoryId ?? '').trim();
    const totalQuestions = Number(body.totalQuestions);
    const correctCount = Number(body.correctCount);
    const expected = QUIZ_CATEGORY_QUESTION_COUNTS[categoryId];
    if (expected == null) {
      throw new HttpError(400, 'Catégorie de quiz inconnue.');
    }
    if (totalQuestions !== expected) {
      throw new HttpError(400, 'Nombre de questions incompatible avec cette catégorie.');
    }
    if (!Number.isFinite(correctCount) || correctCount < 0 || correctCount > totalQuestions) {
      throw new HttpError(400, 'Score invalide.');
    }
    if (fc.quizCategories.includes(categoryId)) {
      return res.json({
        ok: true,
        alreadyCredited: true,
        pointsEarned: 0,
        badgesEarned: [],
        user: user.toJSON(),
      });
    }
    const points = computeFormationQuizPoints(correctCount, totalQuestions);
    fc.quizCategories.push(categoryId);
    user.gamification.points = (user.gamification.points ?? 0) + points;
    const badgeDeltas = collectFormationBadgeDeltas(user);
    for (const b of badgeDeltas) {
      user.gamification.badges.push({ ...b, earnedAt: new Date() });
    }
    await user.save();
    const fresh = await User.findById(req.userId);
    return res.json({
      ok: true,
      alreadyCredited: false,
      pointsEarned: points,
      badgesEarned: badgeDeltas,
      user: fresh.toJSON(),
    });
  }

  if (type === 'scenario') {
    const scenarioId = String(body.scenarioId ?? '').trim();
    const choseRecommended = !!body.choseRecommended;
    if (!SCENARIO_IDS_SET.has(scenarioId)) {
      throw new HttpError(400, 'Scénario inconnu.');
    }
    if (fc.scenarioIds.includes(scenarioId)) {
      return res.json({
        ok: true,
        alreadyCredited: true,
        pointsEarned: 0,
        badgesEarned: [],
        user: user.toJSON(),
      });
    }
    const points = formationScenarioPoints(choseRecommended);
    fc.scenarioIds.push(scenarioId);
    user.gamification.points = (user.gamification.points ?? 0) + points;
    const badgeDeltas = collectFormationBadgeDeltas(user);
    for (const b of badgeDeltas) {
      user.gamification.badges.push({ ...b, earnedAt: new Date() });
    }
    await user.save();
    const fresh = await User.findById(req.userId);
    return res.json({
      ok: true,
      alreadyCredited: false,
      pointsEarned: points,
      badgesEarned: badgeDeltas,
      user: fresh.toJSON(),
    });
  }

  throw new HttpError(400, 'Type de récompense invalide (quiz ou scenario attendu).');
});

// --- Partenaires ---

/** Corps API : paire lat/lng ou tout absent / null pour effacer. */
function normalizePartnerCoords(latIn, lngIn) {
  if (latIn == null || lngIn == null || latIn === '' || lngIn === '') {
    return { latitude: null, longitude: null };
  }
  const latitude = Number(latIn);
  const longitude = Number(lngIn);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    throw new HttpError(400, 'Coordonnées GPS invalides.');
  }
  if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
    throw new HttpError(400, 'Coordonnées GPS hors limites.');
  }
  return { latitude, longitude };
}

const listPartners = asyncHandler(async (req, res) => {
  if (!hasPermission(req.user, 'canManagePartners')) {
    throw new HttpError(403, 'Accès refusé.');
  }
  const items = await Partner.find({}).sort({ name: 1 });
  res.json(items.map((x) => j(x)));
});

const createPartner = asyncHandler(async (req, res) => {
  if (!hasPermission(req.user, 'canManagePartners')) {
    throw new HttpError(403, 'Accès refusé.');
  }
  const name = String(req.body?.name ?? '').trim();
  const type = String(req.body?.type ?? '');
  if (!name || !['sponsor', 'logistique'].includes(type)) {
    throw new HttpError(400, 'Nom et type requis.');
  }
  const { latitude, longitude } = normalizePartnerCoords(req.body?.latitude, req.body?.longitude);
  const doc = await Partner.create({
    name,
    type,
    email: String(req.body?.email ?? '').trim(),
    phone: String(req.body?.phone ?? '').trim(),
    latitude,
    longitude,
    location: String(req.body?.location ?? '').trim(),
    notes: String(req.body?.notes ?? ''),
    campaignIds: Array.isArray(req.body?.campaignIds) ? req.body.campaignIds.map(String) : [],
  });
  res.status(201).json(j(doc));
});

const patchPartner = asyncHandler(async (req, res) => {
  if (!hasPermission(req.user, 'canManagePartners')) {
    throw new HttpError(403, 'Accès refusé.');
  }
  const doc = await Partner.findById(req.params.id);
  if (!doc) throw new HttpError(404, 'Partenaire introuvable.');
  assertRevision(doc, req.body?.revision);
  if (req.body?.name != null) doc.name = String(req.body.name).trim();
  if (req.body?.type != null && ['sponsor', 'logistique'].includes(req.body.type)) doc.type = req.body.type;
  if (req.body?.email !== undefined) doc.email = String(req.body.email ?? '').trim();
  if (req.body?.phone !== undefined) doc.phone = String(req.body.phone ?? '').trim();
  if (req.body?.location !== undefined) doc.location = String(req.body.location ?? '').trim();
  if (req.body?.notes != null) doc.notes = String(req.body.notes);
  if (req.body?.latitude !== undefined && req.body?.longitude !== undefined) {
    const { latitude, longitude } = normalizePartnerCoords(req.body.latitude, req.body.longitude);
    doc.latitude = latitude;
    doc.longitude = longitude;
  }
  if (req.body?.campaignIds != null) doc.campaignIds = Array.isArray(req.body.campaignIds) ? req.body.campaignIds.map(String) : [];
  if (req.body?.contribution != null && typeof req.body.contribution === 'object') {
    doc.contributions.push({
      amount: Number(req.body.contribution.amount) || 0,
      description: String(req.body.contribution.description ?? ''),
    });
  }
  doc.revision += 1;
  await doc.save();
  res.json(j(doc));
});

// --- Parrainage ---

const listReferrals = asyncHandler(async (req, res) => {
  const q = hasPermission(req.user, 'canModerateReferrals') ? {} : { sponsorUserId: req.userId };
  const items = await ReferralRequest.find(q).sort({ createdAt: -1 }).limit(200).lean();
  res.json(items.map((x) => ({ ...x, id: x._id.toString(), _id: undefined })));
});

const createReferral = asyncHandler(async (req, res) => {
  if (!hasPermission(req.user, 'canCreateReferral')) {
    throw new HttpError(403, 'Accès refusé.');
  }
  const inviteeName = String(req.body?.inviteeName ?? '').trim();
  const inviteeEmail = String(req.body?.inviteeEmail ?? '')
    .trim()
    .toLowerCase();
  if (!inviteeName || !inviteeEmail) {
    throw new HttpError(400, 'Nom et e-mail du civil requis.');
  }
  const doc = await ReferralRequest.create({
    sponsorUserId: req.userId,
    inviteeName,
    inviteeEmail,
    inviteePhone: String(req.body?.inviteePhone ?? '').trim(),
    message: String(req.body?.message ?? '').trim(),
  });
  sendReferralInvitationEmail({
    to: inviteeEmail,
    inviteeName,
    sponsorFullName: req.user?.fullName || '',
  }).catch((e) => logger.error({ err: e }, '[referral] invitation email failed'));
  res.status(201).json(j(doc));
});

const patchReferral = asyncHandler(async (req, res) => {
  if (!hasPermission(req.user, 'canModerateReferrals')) {
    throw new HttpError(403, 'Accès refusé.');
  }
  const doc = await ReferralRequest.findById(req.params.id);
  if (!doc) throw new HttpError(404, 'Demande introuvable.');
  const status = req.body?.status;
  if (!status || !['en_attente', 'accepte', 'refuse'].includes(status)) {
    throw new HttpError(400, 'Statut invalide.');
  }
  doc.status = status;
  doc.decidedAt = new Date();
  doc.decidedByUserId = req.userId;
  if (req.body?.linkedVolunteerUserId) {
    doc.linkedVolunteerUserId = String(req.body.linkedVolunteerUserId);
    await User.findByIdAndUpdate(doc.linkedVolunteerUserId, { referredByUserId: doc.sponsorUserId });
  }
  await doc.save();
  if (status === 'accepte' && doc.inviteeEmail) {
    sendReferralAcceptedEmail({
      to: String(doc.inviteeEmail).trim().toLowerCase(),
      inviteeName: doc.inviteeName || 'Invité',
    }).catch((e) => logger.error({ err: e }, '[referral] accepted email failed'));
  }
  res.json(j(doc));
});

// --- To-do bureau ---

const listBureauTodos = asyncHandler(async (req, res) => {
  if (!hasPermission(req.user, 'canManageBureauTodos')) {
    throw new HttpError(403, 'Accès refusé.');
  }
  const items = await BureauTodo.find({}).sort({ updatedAt: -1 }).limit(300);
  res.json(items.map((x) => j(x)));
});

const createBureauTodo = asyncHandler(async (req, res) => {
  if (!hasPermission(req.user, 'canManageBureauTodos')) {
    throw new HttpError(403, 'Accès refusé.');
  }
  const title = String(req.body?.title ?? '').trim();
  if (!title) throw new HttpError(400, 'Titre requis.');
  const dueRaw = req.body?.dueDate;
  const doc = await BureauTodo.create({
    title,
    body: String(req.body?.body ?? ''),
    assigneeUserId: req.body?.assigneeUserId ? String(req.body.assigneeUserId) : null,
    dueDate: dueRaw !== undefined && dueRaw !== null && dueRaw !== '' ? parseDueDateInput(dueRaw) : null,
    starred: !!req.body?.starred,
    createdByUserId: req.userId,
  });
  res.status(201).json(j(doc));
});

const patchBureauTodo = asyncHandler(async (req, res) => {
  if (!hasPermission(req.user, 'canManageBureauTodos')) {
    throw new HttpError(403, 'Accès refusé.');
  }
  const doc = await BureauTodo.findById(req.params.id);
  if (!doc) throw new HttpError(404, 'Tâche introuvable.');
  assertRevision(doc, req.body?.revision);
  if (req.body?.title != null) doc.title = String(req.body.title).trim();
  if (req.body?.body != null) doc.body = String(req.body.body);
  if (req.body?.assigneeUserId !== undefined) {
    doc.assigneeUserId = req.body.assigneeUserId ? String(req.body.assigneeUserId) : null;
  }
  if (req.body?.status != null && ['ouvert', 'en_cours', 'ferme'].includes(req.body.status)) {
    doc.status = req.body.status;
  }
  if (req.body?.dueDate !== undefined) {
    doc.dueDate =
      req.body.dueDate === null || req.body.dueDate === '' ? null : parseDueDateInput(req.body.dueDate);
  }
  if (req.body?.starred !== undefined) {
    doc.starred = !!req.body.starred;
  }
  doc.revision += 1;
  await doc.save();
  res.json(j(doc));
});

const deleteBureauTodo = asyncHandler(async (req, res) => {
  if (!hasPermission(req.user, 'canManageBureauTodos')) {
    throw new HttpError(403, 'Accès refusé.');
  }
  const doc = await BureauTodo.findById(req.params.id);
  if (!doc) throw new HttpError(404, 'Tâche introuvable.');
  await BureauTodo.deleteOne({ _id: doc._id });
  res.status(204).send();
});

// --- Calendrier actions ---

const actionCalendar = asyncHandler(async (req, res) => {
  if (!hasPermission(req.user, 'canViewActionCalendar')) {
    throw new HttpError(403, 'Accès refusé.');
  }
  const from = String(req.query?.from ?? '').slice(0, 10);
  const to = String(req.query?.to ?? '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) {
    throw new HttpError(400, 'Paramètres from et to (AAAA-MM-JJ) requis.');
  }
  const actions = await CampaignAction.find({}).select('title type status scope logistics').lean();
  const out = [];
  for (const a of actions) {
    const sd = a.logistics?.startDate;
    const ed = a.logistics?.endDate ?? sd;
    if (!sd || typeof sd !== 'string') continue;
    if (sd <= to && ed >= from) {
      out.push({
        id: a._id.toString(),
        title: a.title,
        type: a.type,
        status: a.status,
        section: a.scope?.section ?? null,
        startDate: sd,
        endDate: ed,
      });
    }
  }
  out.sort((x, y) => String(x.startDate).localeCompare(String(y.startDate)));
  res.json({ items: out });
});

// --- Certificats ---

const listCertificateRequests = asyncHandler(async (req, res) => {
  const mine = req.query?.mine === '1' || req.query?.mine === 'true';
  const q = mine || !hasPermission(req.user, 'canValidateCertificates') ? { volunteerUserId: req.userId } : {};
  const items = await VolunteerCertificateRequest.find(q).sort({ createdAt: -1 }).limit(100);
  res.json(items.map((x) => j(x)));
});

const requestCertificate = asyncHandler(async (req, res) => {
  if (!hasPermission(req.user, 'canRequestCertificate')) {
    throw new HttpError(403, 'Accès refusé.');
  }
  const pending = await VolunteerCertificateRequest.findOne({
    volunteerUserId: req.userId,
    status: 'en_validation',
  });
  if (pending) {
    throw new HttpError(400, 'Une demande est déjà en cours.');
  }
  const doc = await VolunteerCertificateRequest.create({ volunteerUserId: req.userId });
  res.status(201).json(j(doc));
});

async function finalizeCertificateIfNeeded(req, cert) {
  if (cert.pdfAttachmentId) {
    return cert;
  }
  const ids = new Set((cert.validations ?? []).map((v) => v.userId));
  if (ids.size < CERT_VALIDATORS_REQUIRED || cert.status !== 'en_validation') {
    return cert;
  }
  const volunteer = await User.findById(cert.volunteerUserId);
  if (!volunteer) throw new HttpError(404, 'Volontaire introuvable.');
  const buf = await buildVolunteerCertificatePdf({
    fullName: volunteer.fullName,
    issuedAt: new Date(),
    certificateId: cert.id,
  });
  const storedName = `${crypto.randomUUID()}.pdf`;
  const abs = path.join(UPLOAD_ROOT, storedName);
  fs.writeFileSync(abs, buf);
  const att = await Attachment.create({
    entityType: 'volunteer_certificate',
    entityId: cert.id,
    storedName,
    originalName: `certificat-${volunteer.fullName.replace(/\s+/g, '-')}.pdf`,
    mimeType: 'application/pdf',
    size: buf.length,
    uploadedByUserId: req.userId,
  });
  cert.pdfAttachmentId = att.id;
  cert.status = 'valide';
  await cert.save();
  sendCertificateReadyEmail({
    to: volunteer.email,
    fullName: volunteer.fullName,
  }).catch((e) => logger.error({ err: e }, '[cert] ready email failed'));
  return cert;
}

const validateCertificate = asyncHandler(async (req, res) => {
  if (!hasPermission(req.user, 'canValidateCertificates')) {
    throw new HttpError(403, 'Accès refusé.');
  }
  const cert = await VolunteerCertificateRequest.findById(req.params.id);
  if (!cert) throw new HttpError(404, 'Demande introuvable.');
  if (cert.status !== 'en_validation') {
    throw new HttpError(400, 'Demande déjà traitée.');
  }
  const already = (cert.validations ?? []).some((v) => v.userId === req.userId);
  if (!already) {
    cert.validations.push({ userId: req.userId, signedAt: new Date() });
  }
  const ids = new Set(cert.validations.map((v) => v.userId));
  if (ids.size >= CERT_VALIDATORS_REQUIRED) {
    await finalizeCertificateIfNeeded(req, cert);
  } else {
    await cert.save();
  }
  const fresh = await VolunteerCertificateRequest.findById(req.params.id);
  res.json(j(fresh));
});

const downloadCertificatePdf = asyncHandler(async (req, res) => {
  const cert = await VolunteerCertificateRequest.findById(req.params.id);
  if (!cert || !cert.pdfAttachmentId) throw new HttpError(404, 'PDF introuvable.');
  const isSubject = cert.volunteerUserId === req.userId;
  if (!isSubject && !hasPermission(req.user, 'canValidateCertificates') && !req.user.isAdmin) {
    throw new HttpError(403, 'Accès refusé.');
  }
  const att = await Attachment.findById(cert.pdfAttachmentId);
  if (!att) throw new HttpError(404, 'Pièce jointe introuvable.');
  const safeName = path.basename(att.storedName || '');
  const abs = path.join(UPLOAD_ROOT, safeName);
  if (!fs.existsSync(abs)) throw new HttpError(404, 'Fichier absent.');
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(att.originalName || 'certificat.pdf')}"`);
  fs.createReadStream(abs).pipe(res);
});

// --- Rappels (préférences) ---

const patchReminderPreferences = asyncHandler(async (req, res) => {
  if (!hasPermission(req.user, 'canManageOwnReminderPreferences')) {
    throw new HttpError(403, 'Accès refusé.');
  }
  const user = await User.findById(req.userId);
  if (!user) throw new HttpError(404, 'Utilisateur introuvable.');
  user.reminderPreferences = user.reminderPreferences || {};
  if (req.body?.tasks != null) user.reminderPreferences.tasks = !!req.body.tasks;
  if (req.body?.appointments != null) user.reminderPreferences.appointments = !!req.body.appointments;
  if (req.body?.familyVisits != null) user.reminderPreferences.familyVisits = !!req.body.familyVisits;
  await user.save();
  res.json(user.toJSON());
});

// --- FAQ ---

const listFaq = asyncHandler(async (req, res) => {
  if (!hasPermission(req.user, 'canViewFaq')) {
    throw new HttpError(403, 'Accès refusé.');
  }
  const { q } = req.query;
  const filter = {};
  if (q && String(q).trim()) {
    const rx = new RegExp(String(q).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [{ question: rx }, { answer: rx }, { category: rx }];
  }
  const items = await FaqEntry.find(filter).sort({ order: 1, category: 1 }).limit(500);
  res.json(items.map((x) => j(x)));
});

const createFaq = asyncHandler(async (req, res) => {
  if (!hasPermission(req.user, 'canManageFaq')) {
    throw new HttpError(403, 'Accès refusé.');
  }
  const doc = await FaqEntry.create({
    category: String(req.body?.category ?? 'Général').trim(),
    question: String(req.body?.question ?? '').trim(),
    answer: String(req.body?.answer ?? '').trim(),
    order: Number(req.body?.order) || 0,
  });
  res.status(201).json(j(doc));
});

const patchFaq = asyncHandler(async (req, res) => {
  if (!hasPermission(req.user, 'canManageFaq')) {
    throw new HttpError(403, 'Accès refusé.');
  }
  const doc = await FaqEntry.findById(req.params.id);
  if (!doc) throw new HttpError(404, 'Entrée introuvable.');
  if (req.body?.category != null) doc.category = String(req.body.category).trim();
  if (req.body?.question != null) doc.question = String(req.body.question).trim();
  if (req.body?.answer != null) doc.answer = String(req.body.answer).trim();
  if (req.body?.order != null) doc.order = Number(req.body.order) || 0;
  await doc.save();
  res.json(j(doc));
});

const deleteFaq = asyncHandler(async (req, res) => {
  if (!hasPermission(req.user, 'canManageFaq')) {
    throw new HttpError(403, 'Accès refusé.');
  }
  await FaqEntry.findByIdAndDelete(req.params.id);
  res.json({ ok: true });
});

// --- Ressources internes ---

const listInternalDocuments = asyncHandler(async (req, res) => {
  if (!hasPermission(req.user, 'canViewInternalResources')) {
    throw new HttpError(403, 'Accès refusé.');
  }
  const items = await InternalDocument.find({}).sort({ createdAt: -1 }).limit(200);
  res.json(items.map((x) => j(x)));
});

const createInternalDocument = asyncHandler(async (req, res) => {
  if (!hasPermission(req.user, 'canManageInternalResources')) {
    throw new HttpError(403, 'Accès refusé.');
  }
  const title = String(req.body?.title ?? '').trim();
  const attachmentId = String(req.body?.attachmentId ?? '');
  if (!title || !attachmentId) throw new HttpError(400, 'Titre et attachmentId requis.');
  const doc = await InternalDocument.create({
    title,
    description: String(req.body?.description ?? ''),
    attachmentId,
    createdByUserId: req.userId,
  });
  res.status(201).json(j(doc));
});

// --- Actualités ---

const listNews = asyncHandler(async (req, res) => {
  if (!hasPermission(req.user, 'canViewNews')) {
    throw new HttpError(403, 'Accès refusé.');
  }
  const items = await NewsPost.find({}).sort({ pinned: -1, createdAt: -1 }).limit(100).lean();
  const authorIds = [...new Set(items.map((i) => i.authorUserId).filter(Boolean))];
  const authors = authorIds.length
    ? await User.find({ _id: { $in: authorIds } })
        .select('fullName')
        .lean()
    : [];
  const nameById = new Map(authors.map((a) => [a._id.toString(), a.fullName]));
  const out = items.map((doc) => {
    const id = doc._id.toString();
    const authorName = nameById.get(String(doc.authorUserId)) || 'CRT';
    const { _id, ...rest } = doc;
    return { ...rest, id, authorName };
  });
  res.json(out);
});

function normalizeFacebookPostUrl(raw) {
  if (raw == null || String(raw).trim() === '') return '';
  let s = String(raw).trim();
  if (!/^https?:\/\//i.test(s)) s = `https://${s}`;
  try {
    const u = new URL(s);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
    const host = u.hostname.replace(/^www\./, '').toLowerCase();
    const allowedRoots = ['facebook.com', 'fb.com', 'm.facebook.com', 'web.facebook.com', 'fb.watch'];
    const ok = allowedRoots.some((h) => host === h) || host.endsWith('.facebook.com');
    if (!ok) return '';
    u.protocol = 'https:';
    return u.toString();
  } catch {
    return '';
  }
}

const createNews = asyncHandler(async (req, res) => {
  if (!hasPermission(req.user, 'canPublishNews')) {
    throw new HttpError(403, 'Accès refusé.');
  }
  const title = String(req.body?.title ?? '').trim();
  const body = String(req.body?.body ?? '').trim();
  const sourceUrl = normalizeFacebookPostUrl(req.body?.sourceUrl);
  const hadSource = String(req.body?.sourceUrl ?? '').trim().length > 0;
  if (!title) throw new HttpError(400, 'Titre requis.');
  if (!body && !sourceUrl) {
    throw new HttpError(400, 'Ajoutez un texte ou un lien de publication Facebook.');
  }
  if (hadSource && !sourceUrl) {
    throw new HttpError(400, 'Lien Facebook invalide (utilisez un permalien facebook.com ou fb.watch).');
  }
  const doc = await NewsPost.create({
    title,
    body,
    sourceUrl,
    authorUserId: req.userId,
    pinned: !!req.body?.pinned,
  });
  const json = j(doc);
  json.authorName = req.user?.fullName || 'CRT';
  res.status(201).json(json);
});

const patchNews = asyncHandler(async (req, res) => {
  if (!hasPermission(req.user, 'canPublishNews')) {
    throw new HttpError(403, 'Accès refusé.');
  }
  const doc = await NewsPost.findById(req.params.id);
  if (!doc) throw new HttpError(404, 'Actualité introuvable.');
  if (req.body?.title != null) doc.title = String(req.body.title).trim();
  if (req.body?.body != null) doc.body = String(req.body.body).trim();
  if (req.body?.sourceUrl !== undefined) {
    const hadSource = String(req.body.sourceUrl ?? '').trim().length > 0;
    const sourceUrl = normalizeFacebookPostUrl(req.body.sourceUrl);
    if (hadSource && !sourceUrl) {
      throw new HttpError(400, 'Lien Facebook invalide (utilisez un permalien facebook.com ou fb.watch).');
    }
    doc.sourceUrl = sourceUrl;
  }
  if (req.body?.pinned !== undefined) doc.pinned = !!req.body.pinned;
  if (!doc.title) throw new HttpError(400, 'Titre requis.');
  if (!doc.body && !doc.sourceUrl) {
    throw new HttpError(400, 'Ajoutez un texte ou un lien de publication Facebook.');
  }
  await doc.save();
  const author = await User.findById(doc.authorUserId).select('fullName').lean();
  const json = j(doc);
  json.authorName = author?.fullName || 'CRT';
  res.json(json);
});

const deleteNews = asyncHandler(async (req, res) => {
  if (!hasPermission(req.user, 'canPublishNews')) {
    throw new HttpError(403, 'Accès refusé.');
  }
  const doc = await NewsPost.findByIdAndDelete(req.params.id);
  if (!doc) throw new HttpError(404, 'Actualité introuvable.');
  res.status(204).send();
});

// --- Évaluations campagne ---

const listEvaluations = asyncHandler(async (req, res) => {
  if (!hasPermission(req.user, 'canSubmitCampaignEvaluation')) {
    throw new HttpError(403, 'Accès refusé.');
  }
  const actionId = req.query?.actionId ? String(req.query.actionId) : null;
  const q = actionId ? { actionId } : {};
  const items = await CampaignEvaluation.find(q).sort({ createdAt: -1 }).limit(200).lean();
  res.json(items.map((x) => ({ ...x, id: x._id.toString(), _id: undefined })));
});

const createEvaluation = asyncHandler(async (req, res) => {
  if (!hasPermission(req.user, 'canSubmitCampaignEvaluation')) {
    throw new HttpError(403, 'Accès refusé.');
  }
  const actionId = String(req.body?.actionId ?? '');
  const rating = Number(req.body?.rating);
  const feedback = String(req.body?.feedback ?? '').trim();
  if (!actionId || !Number.isFinite(rating) || rating < 1 || rating > 5) {
    throw new HttpError(400, 'actionId et note (1–5) requis.');
  }
  const action = await CampaignAction.findById(actionId);
  if (!action) throw new HttpError(404, 'Campagne introuvable.');
  if (action.status !== 'completed') {
    throw new HttpError(400, 'Évaluation possible uniquement pour une campagne terminée.');
  }
  const parts = action.participantVolunteerIds ?? [];
  if (!parts.includes(req.userId) && !req.user.isAdmin) {
    throw new HttpError(403, 'Réservé aux participants de la campagne.');
  }
  let doc;
  try {
    doc = await CampaignEvaluation.create({
      actionId,
      authorUserId: req.userId,
      rating,
      feedback,
    });
  } catch (e) {
    if (e?.code === 11000) {
      throw new HttpError(409, 'Vous avez déjà évalué cette campagne.');
    }
    throw e;
  }
  res.status(201).json(j(doc));
});

module.exports = {
  listSignals,
  createSignal,
  patchSignal,
  listInternalRemarks,
  createInternalRemark,
  commentInternalRemark,
  patchInternalRemark,
  listMyAbsences,
  createAbsence,
  deleteAbsence,
  listTeamAbsences,
  leaderboard,
  patchUserGamification,
  claimFormationReward,
  listPartners,
  createPartner,
  patchPartner,
  listReferrals,
  createReferral,
  patchReferral,
  listBureauTodos,
  createBureauTodo,
  patchBureauTodo,
  deleteBureauTodo,
  actionCalendar,
  listCertificateRequests,
  requestCertificate,
  validateCertificate,
  downloadCertificatePdf,
  patchReminderPreferences,
  listFaq,
  createFaq,
  patchFaq,
  deleteFaq,
  listInternalDocuments,
  createInternalDocument,
  listNews,
  createNews,
  patchNews,
  deleteNews,
  listEvaluations,
  createEvaluation,
};
