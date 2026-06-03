// ============================================================
// TxRelay Pro – 认证中间件 (数据库版)
// ============================================================

import type { Request, Response, NextFunction } from 'express';
import { Tier, TIER_LIMITS } from '../shared-types.js';
import { ApiKeyRepo, UsageRepo } from '../db/repositories.js';
import { AppError } from './error.js';

declare global {
  namespace Express {
    interface Request {
      apiKey?: {
        id: string;
        tier: Tier;
        userId: string;
      };
    }
  }
}

export function requireApiKey(req: Request, _res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) {
    next(new AppError(401, 'Missing or invalid API key. Use: Bearer <your-api-key>', 'UNAUTHORIZED'));
    return;
  }

  const rawKey = authHeader.slice(7);
  const keyRow = ApiKeyRepo.findByRawKey(rawKey);

  if (!keyRow) {
    next(new AppError(401, 'Invalid or expired API key', 'UNAUTHORIZED'));
    return;
  }

  // Check rate limits
  const limits = TIER_LIMITS[keyRow.tier as Tier];
  const today = UsageRepo.getToday(keyRow.id);
  const remaining = limits.txPerDay === Infinity
    ? Infinity
    : Math.max(0, limits.txPerDay - today.txCount);

  if (today.txCount >= limits.txPerDay && limits.txPerDay !== Infinity) {
    next(new AppError(429, 'Daily rate limit exceeded. Upgrade your plan.', 'RATE_LIMITED'));
    return;
  }

  req.apiKey = {
    id: keyRow.id,
    tier: keyRow.tier as Tier,
    userId: keyRow.user_id,
  };

  _res.setHeader('X-RateLimit-Remaining', remaining.toString());
  _res.setHeader('X-Tier', keyRow.tier);

  ApiKeyRepo.touchLastUsed(keyRow.id);
  next();
}

export function requireTier(minTier: Tier) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.apiKey) {
      next(new AppError(401, 'Authentication required', 'UNAUTHORIZED'));
      return;
    }

    const tierOrder = [Tier.FREE, Tier.PRO, Tier.ENTERPRISE];
    if (tierOrder.indexOf(req.apiKey.tier) < tierOrder.indexOf(minTier)) {
      next(new AppError(403, `This feature requires ${minTier} tier or above`, 'UPGRADE_REQUIRED'));
      return;
    }

    next();
  };
}
