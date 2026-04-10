const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { HttpError } = require('../utils/httpError');
const { asyncHandler } = require('../utils/asyncHandler');

function signToken(userId) {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error('JWT_SECRET is not configured');
  }
  return jwt.sign({ sub: userId }, secret, {
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
  });
}

const requireAuth = asyncHandler(async (req, res, next) => {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    throw new HttpError(401, 'Authentification requise.');
  }
  const token = header.slice(7);
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new HttpError(500, 'Configuration serveur invalide.');
  }
  let payload;
  try {
    payload = jwt.verify(token, secret);
  } catch {
    throw new HttpError(401, 'Session invalide ou expirée.');
  }
  const user = await User.findById(payload.sub);
  if (!user || user.archived) {
    throw new HttpError(403, 'Ce compte est archivé ou introuvable.');
  }
  req.user = user;
  req.userId = user.id;
  next();
});

module.exports = { signToken, requireAuth };
