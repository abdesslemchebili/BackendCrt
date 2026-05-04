const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { HttpError } = require('../utils/httpError');
const { asyncHandler } = require('../utils/asyncHandler');

const T_ACCESS = 'access';
const T_REFRESH = 'refresh';

function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error('JWT_SECRET is not configured');
  }
  return secret;
}

/**
 * Short-lived API access token (Bearer).
 * Legacy tokens without `typ` remain valid until expiry.
 */
function signAccessToken(userId) {
  const secret = getJwtSecret();
  return jwt.sign({ sub: userId, typ: T_ACCESS }, secret, {
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
  });
}

/**
 * Long-lived refresh token (body-only; not accepted as Bearer on protected routes).
 */
function signRefreshToken(userId) {
  const secret = getJwtSecret();
  return jwt.sign({ sub: userId, typ: T_REFRESH }, secret, {
    expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '30d',
  });
}

/** @deprecated Use signAccessToken — kept for internal clarity */
const signToken = signAccessToken;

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
  if (payload.typ === T_REFRESH || payload.typ === 'presence') {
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

module.exports = { signToken, signAccessToken, signRefreshToken, requireAuth };
