const User = require('../models/User');
const { HttpError } = require('../utils/httpError');
const { appendAudit } = require('../services/auditService');
const { addGamificationPoints, POINTS } = require('../services/gamificationService');

function campaignUsesAttendanceSlots(action) {
  const slots = action.attendanceSlots ?? [];
  return Array.isArray(slots) && slots.length > 0;
}

function findSlot(action, slotId) {
  return (action.attendanceSlots ?? []).find((s) => s.slotId === slotId);
}

async function recordPresence(action, volunteerUserId, req, { manual, slotId: rawSlotId }) {
  const volunteer = await User.findById(volunteerUserId);
  if (!volunteer || volunteer.archived) {
    throw new HttpError(404, 'Bénévole introuvable ou archivé.');
  }
  const participants = action.participantVolunteerIds ?? [];
  if (!participants.includes(volunteerUserId)) {
    throw new HttpError(400, 'Ce bénévole n’est pas inscrit comme participant à cette campagne.');
  }

  const usesSlots = campaignUsesAttendanceSlots(action);
  let slotId = null;
  if (usesSlots) {
    if (!rawSlotId || typeof rawSlotId !== 'string' || !rawSlotId.trim()) {
      throw new HttpError(400, 'Créneau requis : choisissez un créneau avant d’enregistrer la présence.');
    }
    slotId = rawSlotId.trim();
    const slot = findSlot(action, slotId);
    if (!slot) {
      throw new HttpError(400, 'Créneau inconnu pour cette campagne.');
    }
  } else if (rawSlotId) {
    throw new HttpError(400, 'Cette campagne n’utilise pas de créneaux horaires.');
  }

  const records = action.attendanceRecords ?? [];
  const existing = usesSlots
    ? records.find((r) => r.volunteerUserId === volunteerUserId && r.slotId === slotId)
    : records.find((r) => r.volunteerUserId === volunteerUserId);
  if (existing) {
    return { alreadyMarked: true, volunteer };
  }

  const prevCountForVolunteer = records.filter((r) => r.volunteerUserId === volunteerUserId).length;

  action.attendanceRecords = [
    ...records,
    {
      volunteerUserId,
      slotId: usesSlots ? slotId : null,
      markedAt: new Date(),
      markedByUserId: req.userId,
      manual: !!manual,
    },
  ];
  action.timeline = [
    ...(action.timeline ?? []),
    `Présence enregistrée (${volunteerUserId}${manual ? ', manuel' : ''}${slotId ? `, créneau ${slotId}` : ''})`,
  ];
  await action.save();

  if (prevCountForVolunteer === 0) {
    await addGamificationPoints(volunteerUserId, POINTS.ATTENDANCE_FIRST_MARK);
  }

  await appendAudit(req.user, {
    action: manual ? 'attendance.manual' : 'attendance.marked',
    entityType: 'campaign',
    entityId: action._id.toString(),
    summary: `Présence: ${volunteer.fullName}`,
    meta: { volunteerUserId, campaignTitle: action.title, manual: !!manual, slotId },
  });
  return { alreadyMarked: false, volunteer };
}

module.exports = { recordPresence, campaignUsesAttendanceSlots, findSlot };
