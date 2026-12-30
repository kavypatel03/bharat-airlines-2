import mongoose from 'mongoose';
import { env, logger } from './env';

let pendingConnect: Promise<typeof mongoose> | null = null;

export async function connectDatabase(): Promise<typeof mongoose> {
  if (mongoose.connection.readyState === 1) return mongoose;
  if (pendingConnect) return pendingConnect;

  pendingConnect = mongoose
    .connect(env.mongodbUri, {
      serverSelectionTimeoutMS: 8000,
      connectTimeoutMS: 8000,
      socketTimeoutMS: 20000,
      maxPoolSize: 10,
      minPoolSize: 1,
    })
    .then((conn) => {
      logger.info({ db: conn.connection.name }, 'Connected to MongoDB');
      return conn;
    })
    .finally(() => {
      pendingConnect = null;
    });

  return pendingConnect;
}

export async function disconnectDatabase(): Promise<void> {
  pendingConnect = null;
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}
