require('dotenv').config();
const { createApp } = require('./dist/app');
const { connectToDatabase, getMongoUri } = require('./dist/db/mongo');

const PORT = process.env.PORT || 5000;

if (!process.env.JWT_SECRET) {
  console.error('ERROR: JWT_SECRET environment variable is required but not set!');
  process.exit(1);
}

if (!process.env.JWT_REFRESH_SECRET) {
  console.error('ERROR: JWT_REFRESH_SECRET environment variable is required but not set!');
  process.exit(1);
}

if (!getMongoUri()) {
  console.error('ERROR: MONGODB_URI (or MONGO_URI) environment variable is not set!');
  process.exit(1);
}

const app = createApp();

connectToDatabase()
  .then(() => {
    console.log('MongoDB connected successfully');
    app.listen(PORT, () => {
      console.log(`Server running on port ${PORT}`);
    });
  })
  .catch((err) => {
    console.error('MongoDB connection error:', err.message);
    process.exit(1);
  });
