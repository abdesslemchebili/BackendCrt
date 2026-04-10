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
    if (process.env.CORS_ORIGIN === '*') {
      console.warn(
        '[config] CORS_ORIGIN=* allows any browser origin. For internal testing this may be acceptable; restrict to your admin URL when possible.',
      );
    }
  }
}

module.exports = { validateEnv };
