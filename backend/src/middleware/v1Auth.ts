import { Request, Response, NextFunction } from 'express';
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import type { ErrorCode } from '@spendlog/contracts';

export interface AuthenticatedRequest extends Request {
  userId?: string;
  requestId?: string;
}

export function attachRequestId(req: AuthenticatedRequest, _res: Response, next: NextFunction) {
  req.requestId = `req-${crypto.randomUUID().slice(0, 8)}`;
  next();
}

export function sendSuccess<T>(
  req: AuthenticatedRequest,
  res: Response,
  data: T,
  status = 200,
  watermark?: string
) {
  return res.status(status).json({
    data,
    meta: {
      requestId: req.requestId ?? 'req-unknown',
      ...(watermark ? { watermark } : {}),
    },
  });
}

export function sendError(
  req: AuthenticatedRequest,
  res: Response,
  status: number,
  code: ErrorCode,
  message: string,
  extra: {
    retryable?: boolean;
    currentRevision?: number;
    fieldErrors?: Array<{ path: string; message: string }>;
  } = {}
) {
  return res.status(status).json({
    error: {
      code,
      message,
      retryable: extra.retryable ?? false,
      ...(extra.currentRevision !== undefined ? { currentRevision: extra.currentRevision } : {}),
      ...(extra.fieldErrors ? { fieldErrors: extra.fieldErrors } : {}),
    },
    meta: {
      requestId: req.requestId ?? 'req-unknown',
    },
  });
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  const token = authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
  if (!token) {
    return sendError(req, res, 401, 'UNAUTHORIZED', 'Authentication required');
  }
  try {
    const secret = process.env.JWT_SECRET;
    if (!secret) {
      return sendError(req, res, 500, 'INTERNAL_ERROR', 'Server configuration error');
    }
    const decoded = jwt.verify(token, secret) as { userId?: string };
    if (!decoded?.userId) {
      return sendError(req, res, 401, 'UNAUTHORIZED', 'Invalid token');
    }
    req.userId = decoded.userId;
    return next();
  } catch {
    return sendError(req, res, 401, 'UNAUTHORIZED', 'Session expired or invalid');
  }
}
