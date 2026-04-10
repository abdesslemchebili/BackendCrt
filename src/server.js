const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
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
    console.log(`CRT Rades API listening on port ${port}`);
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
