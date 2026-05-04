const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const apiRouter = require('./routes/api');
const { errorHandler } = require('./middleware/errorHandler');

function getCorsOrigin() {
  const nodeEnv = process.env.NODE_ENV || 'development';
  const raw = process.env.CORS_ORIGIN;
  if (nodeEnv !== 'production') {
    return raw === '*' || !raw ? true : raw.split(',').map((s) => s.trim());
  }
  return (raw || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

function createApp() {
  const app = express();
  if (process.env.NODE_ENV === 'production' || process.env.TRUST_PROXY === 'true') {
    app.set('trust proxy', 1);
  }
  app.use(helmet());
  app.use(
    cors({
      origin: getCorsOrigin(),
      credentials: true,
    }),
  );
  app.use(morgan(process.env.NODE_ENV === 'production' ? 'combined' : 'dev'));
  app.use(express.json({ limit: '2mb' }));

  app.get('/health', (_req, res) => {
    res.json({ ok: true, service: 'crt-rades-api' });
  });

  app.use('/api/v1', apiRouter);

  app.use((_req, res) => {
    res.status(404).json({ error: 'Not found' });
  });

  app.use(errorHandler);
  return app;
}

module.exports = { createApp };
