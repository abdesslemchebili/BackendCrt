const { rateLimit } = require('express-rate-limit');

/** Brute-force protection: only failed attempts count (successful logins are not limited). */
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 40,
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Trop de tentatives de connexion. Réessayez plus tard.' },
});

module.exports = { loginLimiter };
