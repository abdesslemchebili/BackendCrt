const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const { logger } = require('./logger');
const { validateEnv } = require('./config/validateEnv');
const { createApp } = require('./app');
const { connectDb } = require('./config/db');
const { startScheduler } = require('./jobs/scheduler');

const port = Number(process.env.PORT) || 4000;

async function main() {
  validateEnv();
  await connectDb();
  startScheduler();
  const app = createApp();
  app.listen(port, () => {
    logger.info({ port }, 'CRT Rades API listening');
  });
}

main().catch((err) => {
  logger.fatal({ err }, 'Server failed to start');
  process.exit(1);
});
