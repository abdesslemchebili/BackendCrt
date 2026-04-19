const { HttpError } = require('../utils/httpError');
const { hasPermission } = require('../services/effectivePermissions');

function requirePermission(permissionKey) {
  return (req, res, next) => {
    const user = req.user;
    if (!user) {
      return next(new HttpError(401, 'Authentification requise.'));
    }
    if (!hasPermission(user, permissionKey)) {
      return next(new HttpError(403, 'Accès refusé pour ce rôle.'));
    }
    return next();
  };
}

module.exports = { requirePermission };
