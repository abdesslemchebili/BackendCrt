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

/** Limitation des routes publiques mot de passe oublié / réinitialisation (anti-abus). */
const authFlowLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 15,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Trop de demandes. Réessayez dans une heure.' },
});

module.exports = { loginLimiter, authFlowLimiter };
