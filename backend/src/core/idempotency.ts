import crypto from 'crypto';
import type { Request, Response, NextFunction } from 'express';
import { IdempotencyRecord } from '../models/IdempotencyRecord';

export function idempotencyMiddleware(options?: { required?: boolean }) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const rawKey = req.headers['idempotency-key'];
    const key = typeof rawKey === 'string' ? rawKey.trim() : '';

    if (!key) {
      if (options?.required) {
        res.status(400).json({ error: 'Missing required Idempotency-Key header for safe retries.' });
        return;
      }
      next();
      return;
    }

    if (key.length > 128) {
      res.status(400).json({ error: 'Idempotency-Key header must be 128 characters or fewer.' });
      return;
    }

    const route = req.baseUrl + req.path;
    const method = req.method.toUpperCase();
    const requestHash = crypto.createHash('sha256').update(JSON.stringify(req.body ?? {})).digest('hex');

    const existing = await IdempotencyRecord.findOne({ key, route, method });
    if (existing) {
      if (existing.requestHash !== requestHash) {
        res.status(409).json({
          error: 'Idempotency-Key was already used with a different request payload.',
        });
        return;
      }
      res.setHeader('X-Idempotency-Replayed', 'true');
      res.status(existing.statusCode).json(existing.responseBody);
      return;
    }

    const originalJson = res.json.bind(res);
    res.json = (body: unknown) => {
      if (res.statusCode >= 200 && res.statusCode < 500) {
        void IdempotencyRecord.create({
          key,
          route,
          method,
          requestHash,
          statusCode: res.statusCode,
          responseBody: body,
        }).catch(() => {});
      }
      return originalJson(body);
    };

    next();
  };
}
