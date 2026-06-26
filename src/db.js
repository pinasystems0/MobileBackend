require('dotenv').config({ path: require('path').resolve(__dirname, '../.env') });

const mongoose = require('mongoose');

let connectionPromise = null;

function getConnectedDatabase() {
  if (mongoose.connection.readyState === 1 && mongoose.connection.db) {
    return mongoose.connection.db;
  }
  return null;
}

function hasMongoDatabasePath(uri) {
  const normalizedUri = String(uri || '').trim();
  const match = normalizedUri.match(
    /^mongodb(?:\+srv)?:\/\/(?:[^@/]+@)?[^/]+\/([^?]*)/i
  );

  return Boolean(match && match[1] && match[1].trim());
}

const connectToDatabase = async () => {
  const existingDb = getConnectedDatabase();

  if (existingDb) {
    return existingDb;
  }

  if (connectionPromise) {
    await connectionPromise;
    return getConnectedDatabase();
  }

  console.log('=== DB CONNECTION START ===');

  const mongoUri = process.env.MONGODB_URI;
  const dbName = process.env.MONGODB_DB || 'visitsdb';

  console.log('MONGODB_URI:', mongoUri ? 'SET' : 'NOT SET');
  console.log('MONGODB_DB:', dbName);

  if (!mongoUri) {
    console.error('❌ MONGODB_URI environment variable is not set!');
    throw new Error('MONGODB_URI is required');
  }

  let fullUri = mongoUri;

  // Append the configured database only when the URI points to a host without a DB path.
  if (!hasMongoDatabasePath(mongoUri)) {
    fullUri = mongoUri.endsWith('/')
      ? `${mongoUri}${dbName}`
      : `${mongoUri}/${dbName}`;
  }

  console.log(
    'Full connection URI:',
    fullUri.replace(/\/\/.*@/, '//***:***@')
  );

  mongoose.set('strictQuery', true);

  try {
    console.log('Attempting to connect to MongoDB...');

    connectionPromise = mongoose.connect(fullUri, {
      autoIndex: true,
    });

    await connectionPromise;

    console.log('✅ MongoDB connected successfully');
    console.log('Connected to database:', mongoose.connection.db.databaseName);
    console.log('=== DB CONNECTION SUCCESS ===');

    return mongoose.connection.db;
  } catch (error) {
    connectionPromise = null;

    console.error('=== DB CONNECTION ERROR ===');
    console.error('Error type:', error.name);
    console.error('Error message:', error.message);
    console.error('=== DB CONNECTION ERROR END ===');

    throw error;
  } finally {
    connectionPromise = null;
  }
};

module.exports = { connectToDatabase };
