const { HttpError } = require('../utils/httpError');
const { logger } = require('../logger');

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  let status =
    err instanceof HttpError
      ? err.status
      : err.name === 'ValidationError'
        ? 400
        : err.name === 'MulterError'
          ? 400
          : 500;
  if (err.message && (/Format accepté/i.test(err.message) || /CV : PDF/i.test(err.message))) {
    status = 400;
  }
  const message =
    status === 500 && process.env.NODE_ENV === 'production'
      ? 'Erreur interne du serveur.'
      : err.message || 'Erreur';

  if (status === 500) {
    logger.error({ err }, 'Unhandled error');
  }

  res.status(status).json({
    error: message,
    ...(process.env.NODE_ENV !== 'production' && status === 500 && { stack: err.stack }),
  });
}

module.exports = { errorHandler };
