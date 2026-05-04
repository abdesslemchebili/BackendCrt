const jwt = require('jsonwebtoken');
const CampaignAction = require('../models/CampaignAction');
const { HttpError } = require('../utils/httpError');
const { asyncHandler } = require('../utils/asyncHandler');
const { canMarkAttendance } = require('../utils/attendancePolicy');
const { recordPresence } = require('./attendanceHelpers');
const {
  validateAndNormalizeAttendanceSlots,
  assertNoOrphanAttendanceAfterScheduleChange,
} = require('../utils/attendanceSchedule');

function getAttendanceList(action) {
  return action.attendanceRecords ?? [];
}

const listAttendance = asyncHandler(async (req, res) => {
  const action = await CampaignAction.findById(req.params.id);
  if (!action) throw new HttpError(404, 'Campagne introuvable.');
  if (!canMarkAttendance(req.user, action) && !req.user.isAdmin) {
    const { getRolePermissions } = require('../constants/roles');
    const see = getRolePermissions(req.user.role).canViewFullActivityTrace;
    const participant = (action.participantVolunteerIds ?? []).includes(req.userId);
    if (!see && !participant && action.owner?.responsibleUserId !== req.userId) {
      throw new HttpError(403, 'Accès refusé.');
    }
  }
  res.json({
    attendanceRecords: getAttendanceList(action),
    attendanceSlots: action.attendanceSlots ?? [],
  });
});

const putAttendanceSchedule = asyncHandler(async (req, res) => {
  const action = await CampaignAction.findById(req.params.id);
  if (!action) throw new HttpError(404, 'Campagne introuvable.');
  if (!['draft', 'active'].includes(action.status)) {
    throw new HttpError(400, 'Les créneaux ne peuvent être modifiés que pour un brouillon ou une campagne active.');
  }
  if (!canMarkAttendance(req.user, action)) {
    throw new HttpError(403, 'Seul le chef d’action ou le bureau peut définir les créneaux de présence.');
  }
  const { slots } = req.body ?? {};
  const prev = (action.attendanceSlots ?? []).map((s) => ({
    slotId: s.slotId,
    date: s.date,
    startTime: s.startTime,
    endTime: s.endTime,
  }));
  const next = validateAndNormalizeAttendanceSlots(action, slots);
  if (
    next.length === 0 &&
    (action.attendanceRecords ?? []).some((r) => r.slotId)
  ) {
    throw new HttpError(
      400,
      'Impossible de retirer tous les créneaux : des présences y sont déjà enregistrées.',
    );
  }
  assertNoOrphanAttendanceAfterScheduleChange(action, prev, next);
  action.attendanceSlots = next;
  action.timeline = [...(action.timeline ?? []), `Créneaux de présence mis à jour (${next.length})`];
  await action.save();
  const json = action.toJSON();
  res.json({ ...json, id: action._id.toString() });
});

const scanQr = asyncHandler(async (req, res) => {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new HttpError(500, 'Configuration JWT manquante.');
  const { token, slotId } = req.body ?? {};
  if (!token || typeof token !== 'string') {
    throw new HttpError(400, 'Token QR manquant.');
  }
  let payload;
  try {
    payload = jwt.verify(token, secret);
  } catch {
    throw new HttpError(400, 'QR invalide ou expiré.');
  }
  if (payload.typ !== 'presence' || !payload.sub) {
    throw new HttpError(400, 'QR invalide.');
  }
  const volunteerUserId = payload.sub;

  const action = await CampaignAction.findById(req.params.id);
  if (!action) throw new HttpError(404, 'Campagne introuvable.');
  if (action.status !== 'active') {
    throw new HttpError(400, 'La campagne doit être active pour enregistrer une présence.');
  }
  if (!canMarkAttendance(req.user, action)) {
    throw new HttpError(403, 'Vous ne pouvez pas enregistrer des présences pour cette campagne.');
  }

  const result = await recordPresence(action, volunteerUserId, req, {
    manual: false,
    slotId: typeof slotId === 'string' ? slotId : null,
  });
  if (result.alreadyMarked) {
    return res.json({
      alreadyMarked: true,
      action: action.toJSON(),
      message: 'Présence déjà enregistrée pour ce créneau.',
    });
  }
  res.json({ alreadyMarked: false, action: action.toJSON() });
});

const manualMark = asyncHandler(async (req, res) => {
  const { volunteerUserId, slotId } = req.body ?? {};
  if (!volunteerUserId) throw new HttpError(400, 'volunteerUserId requis.');
  const action = await CampaignAction.findById(req.params.id);
  if (!action) throw new HttpError(404, 'Campagne introuvable.');
  if (action.status !== 'active') {
    throw new HttpError(400, 'La campagne doit être active.');
  }
  if (!canMarkAttendance(req.user, action)) {
    throw new HttpError(403, 'Accès refusé.');
  }
  const result = await recordPresence(action, volunteerUserId, req, {
    manual: true,
    slotId: typeof slotId === 'string' ? slotId : null,
  });
  if (result.alreadyMarked) {
    return res.json({ alreadyMarked: true, action: action.toJSON() });
  }
  res.json({ alreadyMarked: false, action: action.toJSON() });
});

module.exports = { listAttendance, putAttendanceSchedule, scanQr, manualMark };
