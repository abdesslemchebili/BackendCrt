const { rateLimit } = require('express-rate-limit');

/** Rafraîchissement de jetons (sans mot de passe). */
const refreshLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Trop de demandes de rafraîchissement. Réessayez plus tard.' },
});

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

/** Formulaire candidature bénévole (sans compte). */
const publicVolunteerApplyLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 8,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Trop de candidatures envoyées depuis cette connexion. Réessayez plus tard.' },
});

/** Message au bureau depuis l’espace public (sans compte). */
const publicBoardContactLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Trop de messages envoyés. Réessayez plus tard.' },
});

module.exports = {
  refreshLimiter,
  loginLimiter,
  authFlowLimiter,
  publicVolunteerApplyLimiter,
  publicBoardContactLimiter,
};
