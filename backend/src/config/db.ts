import mongoose from 'mongoose';
import { env, logger } from './env';

export async function connectDatabase(): Promise<typeof mongoose> {
  if (mongoose.connection.readyState === 1) return mongoose;
  const conn = await mongoose.connect(env.mongodbUri, {
    serverSelectionTimeoutMS: 8000,
  });
  logger.info({ db: conn.connection.name }, 'Connected to MongoDB');
  return conn;
}

export async function disconnectDatabase(): Promise<void> {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}
