const { ROLES, getRolePermissions } = require('../constants/roles');

/**
 * Who can scan QR to mark presence on an active campaign:
 * - Président, vice-président, secrétaire générale
 * - Chef d'action (responsable de la campagne)
 * - Responsables de section (rôles avec canModerateAction, hors simple volontaire)
 */
function canMarkAttendance(user, action) {
  if (!user || !action) return false;
  if (user.isAdmin) return true;
  const role = user.role;
  if (
    role === ROLES.PRESIDENT ||
    role === ROLES.VICE_PRESIDENT ||
    role === ROLES.SECRETAIRE_GENERALE
  ) {
    return true;
  }
  if (action.owner?.responsibleUserId && action.owner.responsibleUserId === user._id.toString()) {
    return true;
  }
  const p = getRolePermissions(role);
  if (p.canModerateAction && role !== ROLES.VOLONTAIRE_ACTIF) {
    return true;
  }
  return false;
}

module.exports = { canMarkAttendance };
