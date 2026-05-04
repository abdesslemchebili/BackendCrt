const pino = require('pino');

const level = process.env.LOG_LEVEL || (process.env.NODE_ENV === 'production' ? 'info' : 'debug');

/** Structured application logger (JSON in production). */
const logger = pino({
  level,
  name: 'backendcrt',
  redact: {
    paths: ['req.headers.authorization', 'password', 'passwordHash', 'token', 'refreshToken', 'newPassword'],
    remove: true,
  },
});

module.exports = { logger };
