const { ROLES, getRolePermissions } = require('../constants/roles');
const { getSectionIdForRole } = require('./sectionRapportsDirection');

/** Nombre de jours minimum avant le début pour considérer la campagne « ouverte au RSVP » (invitation push). */
const RSV_MIN_DAYS_BEFORE_START = Number(process.env.RSV_MIN_DAYS_BEFORE_START) || 1;

function parseStartYmd(logistics) {
  const s = logistics?.startDate;
  if (!s) return null;
  const m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  return `${m[1]}-${m[2]}-${m[3]}`;
}

/** Jours entre aujourd'hui (UTC date) et le jour de début (inclusif du jour J = 0 si même jour). */
function daysFromTodayToStartYmd(startYmd) {
  if (!startYmd) return -1;
  const today = new Date();
  const t0 = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  const [y, mo, d] = startYmd.split('-').map(Number);
  const s0 = Date.UTC(y, mo - 1, d);
  return Math.round((s0 - t0) / (24 * 60 * 60 * 1000));
}

/**
 * Campagne validée pour RSVP : active, date de début dans le futur (jour calendaire),
 * et au moins N jours avant le début (sauf si N=0).
 */
function isCampaignValidatedForRsvp(doc) {
  if (!doc || doc.status !== 'active') return false;
  const ymd = parseStartYmd(doc.logistics);
  if (!ymd) return false;
  const days = daysFromTodayToStartYmd(ymd);
  if (days < 0) return false;
  return days >= RSV_MIN_DAYS_BEFORE_START;
}

/** Le bénévole peut encore modifier son RSVP (avant le jour J, date calendaire). */
function isRsvpEditableByDate(doc) {
  const ymd = parseStartYmd(doc.logistics);
  if (!ymd) return false;
  const today = new Date().toISOString().slice(0, 10);
  return today < ymd;
}

/** Lecture de la liste RSVP : chef d'action, responsable jeunesse, responsable de section, admin. */
function canViewCampaignRsvpList(userId, userRole, doc, isAdmin) {
  if (isAdmin) return true;
  if (!doc) return false;
  if (doc.owner?.responsibleUserId === userId) return true;
  if (userRole === ROLES.RESPONSABLE_JEUNESSE) return true;
  const sid = getSectionIdForRole(userRole);
  if (sid && doc.scope?.section === sid) return true;
  return false;
}

/**
 * Notification manuelle : chef d'action, resp. jeunesse, resp. section, pilotage (canModerateAction), ou admin.
 */
function canSendManualCampaignNotify(userId, userRole, doc, isAdmin) {
  if (isAdmin) return true;
  if (canViewCampaignRsvpList(userId, userRole, doc, isAdmin)) return true;
  return getRolePermissions(userRole).canModerateAction === true;
}

module.exports = {
  RSV_MIN_DAYS_BEFORE_START,
  parseStartYmd,
  daysFromTodayToStartYmd,
  isCampaignValidatedForRsvp,
  isRsvpEditableByDate,
  canViewCampaignRsvpList,
  canSendManualCampaignNotify,
};
