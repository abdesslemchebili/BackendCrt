const { getRolePermissions } = require('../constants/roles');

/**
 * Accès délégué à l’annuaire familles (hors rôles permanents) : date d’expiration sur le document User.
 * @param {import('mongoose').Document | { familyDirectoryAccessExpiresAt?: Date|string|null }} user
 */
function isFamilyDirectoryDelegationActive(user) {
  if (!user || user.familyDirectoryAccessExpiresAt == null) return false;
  const raw = user.familyDirectoryAccessExpiresAt;
  const exp = raw instanceof Date ? raw : new Date(raw);
  return !Number.isNaN(exp.getTime()) && exp > new Date();
}

/**
 * Permission effective (rôle + délégations temporaires).
 * @param {import('mongoose').Document | { role?: string, isAdmin?: boolean }} user
 * @param {string} permissionKey
 */
function hasPermission(user, permissionKey) {
  if (!user) return false;
  if (user.isAdmin) return true;
  const base = getRolePermissions(user.role);
  if (base[permissionKey]) return true;
  if (permissionKey === 'canAccessFamilyDirectory' && isFamilyDirectoryDelegationActive(user)) {
    return true;
  }
  return false;
}

module.exports = { hasPermission, isFamilyDirectoryDelegationActive };
