import dotenv from 'dotenv';
import pino from 'pino';

dotenv.config();

const nodeEnv = process.env.NODE_ENV || 'development';
const isTest = nodeEnv === 'test';
const isProduction = nodeEnv === 'production';

const rawMongoUri =
  process.env.MONGODB_URI ||
  (isTest
    ? 'mongodb://127.0.0.1:27017/bharat_airlines_2_test'
    : 'mongodb://127.0.0.1:27017/bharat_airlines_2');

function ensureTestDbName(uri: string): string {
  if (!isTest) return uri;
  const [base, query] = uri.split('?');
  const hasDb = /\/[^/]+$/.test(base.replace(/^mongodb(\+srv)?:\/\//, ''));
  if (!hasDb) return `${base}/bharat_airlines_2_test${query ? `?${query}` : ''}`;
  if (base.endsWith('_test')) return uri;
  return `${base}_test${query ? `?${query}` : ''}`;
}

const jwtSecret = process.env.JWT_SECRET || (isProduction ? '' : 'dev-only-bharat-2-jwt-secret-change-in-prod-32ch');

export const productionConfigErrors: string[] = [];
if (isProduction) {
  if (!process.env.MONGODB_URI) productionConfigErrors.push('MONGODB_URI');
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
    productionConfigErrors.push('JWT_SECRET (min 32 chars)');
  }
  if (!process.env.CORS_ORIGINS) productionConfigErrors.push('CORS_ORIGINS');
  if (!process.env.MD_INITIAL_PASSWORD || process.env.MD_INITIAL_PASSWORD.length < 16) {
    productionConfigErrors.push('MD_INITIAL_PASSWORD (min 16 chars)');
  }
}

export const env = {
  nodeEnv,
  isTest,
  isProduction,
  port: Number(process.env.PORT || 4000),
  mongodbUri: ensureTestDbName(rawMongoUri),
  jwtSecret,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '8h',
  corsOrigins: (process.env.CORS_ORIGINS || 'http://localhost:5173,http://localhost:5174')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  mdInitialEmail: process.env.MD_INITIAL_EMAIL || 'md@bharatairlines.in',
  mdInitialPassword: process.env.MD_INITIAL_PASSWORD || (isProduction ? '' : 'BharatAirlines@2026'),
  paymentMode: (process.env.PAYMENT_MODE === 'live' ? 'live' : 'sandbox') as 'sandbox' | 'live',
  productionConfigErrors,
};

export const logger = pino({
  level: isTest ? 'silent' : process.env.LOG_LEVEL || 'info',
});
