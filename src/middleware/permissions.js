const { getRolePermissions } = require('../constants/roles');
const { HttpError } = require('../utils/httpError');

function requirePermission(permissionKey) {
  return (req, res, next) => {
    const user = req.user;
    if (!user) {
      return next(new HttpError(401, 'Authentification requise.'));
    }
    if (user.isAdmin) {
      return next();
    }
    const p = getRolePermissions(user.role);
    if (!p[permissionKey]) {
      return next(new HttpError(403, 'Accès refusé pour ce rôle.'));
    }
    return next();
  };
}

module.exports = { requirePermission };
