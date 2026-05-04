const { logger } = require('../logger');

/**
 * Fail fast on misconfiguration in production (e.g. Render).
 */
function validateEnv() {
  const nodeEnv = process.env.NODE_ENV || 'development';
  const isProd = nodeEnv === 'production';

  if (isProd) {
    const jwt = process.env.JWT_SECRET?.trim() || '';
    const weak = new Set(['', 'change-me-in-production', 'secret', 'changeme']);
    if (weak.has(jwt.toLowerCase()) || jwt.length < 32) {
      throw new Error(
        'JWT_SECRET must be set to a random string of at least 32 characters in production. Generate one (e.g. openssl rand -base64 48) and set it in Render environment variables.',
      );
    }
    const cors = process.env.CORS_ORIGIN?.trim() || '';
    if (!cors || cors === '*') {
      throw new Error(
        'CORS_ORIGIN must list explicit browser origins (comma-separated) in production — not empty and not *. Native/mobile clients without an Origin header are still allowed.',
      );
    }
  } else if (process.env.CORS_ORIGIN === '*') {
    logger.warn('[config] CORS_ORIGIN=* allows any browser origin — use explicit origins in production.');
  }
}

module.exports = { validateEnv };
