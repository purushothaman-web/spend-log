import mongoose from 'mongoose';

interface CachedConnection {
  conn: typeof mongoose | null;
  promise: Promise<typeof mongoose> | null;
}

const globalForMongoose = globalThis as typeof globalThis & {
  __spendlogMongoose?: CachedConnection;
};

const cached: CachedConnection = globalForMongoose.__spendlogMongoose ?? {
  conn: null,
  promise: null,
};
globalForMongoose.__spendlogMongoose = cached;

export function getMongoUri(): string | undefined {
  return process.env.MONGODB_URI || process.env.MONGO_URI;
}

export async function connectToDatabase(): Promise<typeof mongoose> {
  if (mongoose.connection.readyState === 1 && cached.conn) {
    return cached.conn;
  }

  const uri = getMongoUri();
  if (!uri) {
    throw new Error('MONGODB_URI (or MONGO_URI) environment variable is not configured');
  }

  if (!cached.promise) {
    const dbName = process.env.MONGODB_DB_NAME || 'spendlog';
    cached.promise = mongoose
      .connect(uri, {
        dbName,
        maxPoolSize: 5,
        minPoolSize: 0,
        serverSelectionTimeoutMS: 9000,
        socketTimeoutMS: 45000,
      })
      .then((m) => {
        cached.conn = m;
        return m;
      })
      .catch((err) => {
        cached.promise = null;
        cached.conn = null;
        throw err;
      });
  }

  return cached.promise;
}

export async function pingDatabase(): Promise<boolean> {
  try {
    await connectToDatabase();
    if (!mongoose.connection.db) return false;
    await mongoose.connection.db.command({ ping: 1 });
    return true;
  } catch {
    return false;
  }
}
