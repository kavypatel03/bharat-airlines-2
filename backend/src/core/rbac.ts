import type { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { User, type UserRole } from '../models/User';

export interface AuthTokenPayload {
  userId: string;
  email: string;
  fullName: string;
  role: UserRole;
  sessionVersion: number;
}

export interface AuthedRequest extends Request {
  user?: AuthTokenPayload;
}

export function signAuthToken(user: {
  _id: { toString(): string };
  email: string;
  fullName: string;
  role: UserRole;
  sessionVersion: number;
}): string {
  const payload: AuthTokenPayload = {
    userId: user._id.toString(),
    email: user.email,
    fullName: user.fullName,
    role: user.role,
    sessionVersion: user.sessionVersion,
  };
  return jwt.sign(payload, env.jwtSecret, { expiresIn: env.jwtExpiresIn as jwt.SignOptions['expiresIn'] });
}

export async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }

  const token = authHeader.slice(7);
  try {
    const decoded = jwt.verify(token, env.jwtSecret) as AuthTokenPayload;
    const dbUser = await User.findById(decoded.userId).select('active sessionVersion role email fullName');
    if (!dbUser || !dbUser.active) {
      res.status(401).json({ error: 'Account is inactive or no longer exists.' });
      return;
    }
    if (dbUser.sessionVersion !== decoded.sessionVersion) {
      res.status(401).json({ error: 'Session has been revoked. Please sign in again.' });
      return;
    }
    req.user = {
      userId: dbUser._id.toString(),
      email: dbUser.email,
      fullName: dbUser.fullName,
      role: dbUser.role,
      sessionVersion: dbUser.sessionVersion,
    };
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired session token.' });
  }
}

export function requireRoles(...allowedRoles: UserRole[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!allowedRoles.includes(req.user.role)) {
      res.status(403).json({
        error: `Access denied. Required role: ${allowedRoles.join(', ')}.`,
      });
      return;
    }
    next();
  };
}
