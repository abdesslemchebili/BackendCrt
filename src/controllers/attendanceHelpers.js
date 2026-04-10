const User = require('../models/User');
const { HttpError } = require('../utils/httpError');
const { appendAudit } = require('../services/auditService');

async function recordPresence(action, volunteerUserId, req, { manual }) {
  const volunteer = await User.findById(volunteerUserId);
  if (!volunteer || volunteer.archived) {
    throw new HttpError(404, 'Bénévole introuvable ou archivé.');
  }
  const participants = action.participantVolunteerIds ?? [];
  if (!participants.includes(volunteerUserId)) {
    throw new HttpError(400, 'Ce bénévole n’est pas inscrit comme participant à cette campagne.');
  }
  const existing = (action.attendanceRecords ?? []).find((r) => r.volunteerUserId === volunteerUserId);
  if (existing) {
    return { alreadyMarked: true, volunteer };
  }
  action.attendanceRecords = [
    ...(action.attendanceRecords ?? []),
    {
      volunteerUserId,
      markedAt: new Date(),
      markedByUserId: req.userId,
      manual: !!manual,
    },
  ];
  action.timeline = [...(action.timeline ?? []), `Présence enregistrée (${volunteerUserId}${manual ? ', manuel' : ''})`];
  await action.save();
  await appendAudit(req.user, {
    action: manual ? 'attendance.manual' : 'attendance.marked',
    entityType: 'campaign',
    entityId: action._id.toString(),
    summary: `Présence: ${volunteer.fullName}`,
    meta: { volunteerUserId, campaignTitle: action.title, manual: !!manual },
  });
  return { alreadyMarked: false, volunteer };
}

module.exports = { recordPresence };
