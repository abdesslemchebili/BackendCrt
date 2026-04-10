const jwt = require('jsonwebtoken');
const CampaignAction = require('../models/CampaignAction');
const User = require('../models/User');
const { HttpError } = require('../utils/httpError');
const { asyncHandler } = require('../utils/asyncHandler');
const { canMarkAttendance } = require('../utils/attendancePolicy');
const { recordPresence } = require('./attendanceHelpers');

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
  res.json({ attendanceRecords: getAttendanceList(action) });
});

const scanQr = asyncHandler(async (req, res) => {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new HttpError(500, 'Configuration JWT manquante.');
  const { token } = req.body ?? {};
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

  const result = await recordPresence(action, volunteerUserId, req, { manual: false });
  if (result.alreadyMarked) {
    return res.json({
      alreadyMarked: true,
      action: action.toJSON(),
      message: 'Présence déjà enregistrée pour ce bénévole.',
    });
  }
  res.json({ alreadyMarked: false, action: action.toJSON() });
});

const manualMark = asyncHandler(async (req, res) => {
  const { volunteerUserId } = req.body ?? {};
  if (!volunteerUserId) throw new HttpError(400, 'volunteerUserId requis.');
  const action = await CampaignAction.findById(req.params.id);
  if (!action) throw new HttpError(404, 'Campagne introuvable.');
  if (action.status !== 'active') {
    throw new HttpError(400, 'La campagne doit être active.');
  }
  if (!canMarkAttendance(req.user, action)) {
    throw new HttpError(403, 'Accès refusé.');
  }
  const result = await recordPresence(action, volunteerUserId, req, { manual: true });
  if (result.alreadyMarked) {
    return res.json({ alreadyMarked: true, action: action.toJSON() });
  }
  res.json({ alreadyMarked: false, action: action.toJSON() });
});

module.exports = { listAttendance, scanQr, manualMark };
