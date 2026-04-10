const mongoose = require('mongoose');

async function connectDb() {
  const uri = process.env.MONGODB_URI?.trim();
  if (!uri) {
    throw new Error(
      'MONGODB_URI is not set. Copy .env.example to .env. For local DB use mongodb://127.0.0.1:27017 and run `npm run mongo:up` (Docker) or start mongod.',
    );
  }
  const dbName = process.env.MONGODB_DB_NAME || 'crt_rades';
  await mongoose.connect(uri, {
    dbName,
    serverSelectionTimeoutMS: 10_000,
  });
  return mongoose.connection;
}

module.exports = { connectDb };
