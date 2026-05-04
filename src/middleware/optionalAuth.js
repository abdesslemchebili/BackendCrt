const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { asyncHandler } = require('../utils/asyncHandler');

/** Attaches req.user / req.userId when a valid Bearer token is present; otherwise continues. */
const optionalAuth = asyncHandler(async (req, res, next) => {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    return next();
  }
  const token = header.slice(7);
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    return next();
  }
  try {
    const payload = jwt.verify(token, secret);
    if (payload.typ === 'refresh' || payload.typ === 'presence') {
      return next();
    }
    const user = await User.findById(payload.sub);
    if (user && !user.archived) {
      req.user = user;
      req.userId = user.id;
    }
  } catch {
    // ignore invalid token for optional auth
  }
  next();
});

module.exports = { optionalAuth };
