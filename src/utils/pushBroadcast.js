const { ROLES } = require('../constants/roles');

/** Membres du bureau autorisés à envoyer une notification générale à tous les utilisateurs. */
const BOARD_BROADCAST_PUSH_ROLES = new Set([
  ROLES.PRESIDENT,
  ROLES.VICE_PRESIDENT,
  ROLES.TRESORIER,
  ROLES.SECRETAIRE_GENERALE,
  ROLES.RESPONSABLE_SOCIALE,
  ROLES.RESPONSABLE_JEUNESSE,
  ROLES.RESPONSABLE_SECOURISME,
  ROLES.RESPONSABLE_SANTE,
  ROLES.RESPONSABLE_DIFFUSION,
  ROLES.RESPONSABLE_SECOURS_CATASTROPHE,
]);

function canSendBroadcastPush(role, isAdmin) {
  if (isAdmin) return true;
  return BOARD_BROADCAST_PUSH_ROLES.has(role);
}

module.exports = {
  BOARD_BROADCAST_PUSH_ROLES,
  canSendBroadcastPush,
};
