const User = require('../models/User');

/**
 * Points automatiques (complété par ajustements manuels responsable jeunesse / présidence).
 */
const POINTS = {
  /** Première marque de présence sur une campagne active. */
  ATTENDANCE_FIRST_MARK: 1,
  /** Affectation ou inscription comme participant à une campagne (une fois par ajout). */
  CAMPAIGN_PARTICIPATION_LINKED: 2,
  /** Campagne passée à « terminé » : chaque participant reçoit ce bonus (une fois par campagne). */
  CAMPAIGN_COMPLETED_AS_PARTICIPANT: 3,
};

/**
 * @param {string} userId
 * @param {number} delta
 */
async function addGamificationPoints(userId, delta) {
  const d = Number(delta);
  if (!userId || !Number.isFinite(d) || d === 0) return;
  await User.findByIdAndUpdate(userId, { $inc: { 'gamification.points': d } });
}

/**
 * @param {string[]} userIds
 * @param {number} delta
 */
async function addGamificationPointsToMany(userIds, delta) {
  const d = Number(delta);
  const ids = [...new Set((userIds || []).filter(Boolean))];
  if (!ids.length || !Number.isFinite(d) || d === 0) return;
  await User.updateMany({ _id: { $in: ids } }, { $inc: { 'gamification.points': d } });
}

module.exports = {
  POINTS,
  addGamificationPoints,
  addGamificationPointsToMany,
};
