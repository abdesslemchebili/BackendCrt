const { HttpError } = require('./httpError');
const { randomUUID } = require('crypto');

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function parseYmdFromLogistics(value) {
  if (!value) return null;
  const m = String(value).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  return `${m[1]}-${m[2]}-${m[3]}`;
}

function compareYmd(a, b) {
  return String(a).localeCompare(String(b));
}

function timeToMinutes(t) {
  const [h, m] = String(t).split(':').map(Number);
  return h * 60 + m;
}

/**
 * Valide et normalise les créneaux de présence (dates dans la période campagne si renseignée).
 * @param {import('mongoose').Document} action
 * @param {unknown} rawSlots
 * @returns {{ slotId: string, date: string, startTime: string, endTime: string }[]}
 */
function validateAndNormalizeAttendanceSlots(action, rawSlots) {
  if (!Array.isArray(rawSlots)) {
    throw new HttpError(400, 'Le corps doit contenir un tableau `slots`.');
  }
  if (rawSlots.length > 80) {
    throw new HttpError(400, 'Trop de créneaux (max. 80).');
  }

  const logistics = action.logistics ?? {};
  const boundStart = parseYmdFromLogistics(logistics.startDate);
  const boundEnd = parseYmdFromLogistics(logistics.endDate ?? logistics.startDate);

  const seenIds = new Set();
  const out = [];

  for (let i = 0; i < rawSlots.length; i += 1) {
    const row = rawSlots[i];
    if (!row || typeof row !== 'object') {
      throw new HttpError(400, `Créneau ${i + 1} : format invalide.`);
    }
    const date = typeof row.date === 'string' ? row.date.trim() : '';
    const startTime = typeof row.startTime === 'string' ? row.startTime.trim() : '';
    const endTime = typeof row.endTime === 'string' ? row.endTime.trim() : '';
    if (!DATE_RE.test(date)) {
      throw new HttpError(400, `Créneau ${i + 1} : date attendue (AAAA-MM-JJ).`);
    }
    if (!TIME_RE.test(startTime) || !TIME_RE.test(endTime)) {
      throw new HttpError(400, `Créneau ${i + 1} : horaires HH:mm requis.`);
    }
    if (timeToMinutes(startTime) >= timeToMinutes(endTime)) {
      throw new HttpError(400, `Créneau ${i + 1} : l'heure de fin doit être après le début.`);
    }
    if (boundStart && compareYmd(date, boundStart) < 0) {
      throw new HttpError(400, `Créneau ${i + 1} : date avant le début de la campagne.`);
    }
    if (boundEnd && compareYmd(date, boundEnd) > 0) {
      throw new HttpError(400, `Créneau ${i + 1} : date après la fin de la campagne.`);
    }

    let slotId = typeof row.slotId === 'string' ? row.slotId.trim() : '';
    if (slotId) {
      if (seenIds.has(slotId)) {
        throw new HttpError(400, `Identifiant de créneau dupliqué : ${slotId}`);
      }
      seenIds.add(slotId);
    } else {
      slotId = randomUUID();
      while (seenIds.has(slotId)) slotId = randomUUID();
      seenIds.add(slotId);
    }

    out.push({ slotId, date, startTime, endTime });
  }

  return out;
}

/**
 * Créneaux retirés du nouveau jeu qui ont encore des présences → interdit.
 */
function assertNoOrphanAttendanceAfterScheduleChange(action, previousSlots, nextSlots) {
  const nextIds = new Set(nextSlots.map((s) => s.slotId));
  const removed = (previousSlots ?? []).filter((s) => s.slotId && !nextIds.has(s.slotId));
  if (removed.length === 0) return;
  const removedIds = new Set(removed.map((s) => s.slotId));
  const blocked = (action.attendanceRecords ?? []).some(
    (r) => r.slotId && removedIds.has(r.slotId),
  );
  if (blocked) {
    throw new HttpError(
      400,
      'Impossible de supprimer un créneau qui a déjà des présences enregistrées. Retirez-les d’abord ou conservez le créneau.',
    );
  }
}

module.exports = {
  validateAndNormalizeAttendanceSlots,
  assertNoOrphanAttendanceAfterScheduleChange,
};
