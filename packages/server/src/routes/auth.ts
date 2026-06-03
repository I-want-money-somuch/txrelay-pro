// ============================================================
// TxRelay Pro – 认证路由 (数据库版)
// ============================================================

import { Router, type Request, type Response, type NextFunction } from 'express';
import { Tier, TIER_LIMITS } from '../shared-types.js';
import { UserRepo, ApiKeyRepo, UsageRepo } from '../db/repositories.js';
import { requireApiKey } from '../middleware/auth.js';
import { AppError } from '../middleware/error.js';

export const authRouter = Router();

/** POST /api/v1/auth/register – 注册并获取 API Key */
authRouter.post('/register', (req: Request, res: Response, next: NextFunction) => {
  try {
    const { userId, email, tier = Tier.FREE as Tier } = req.body;

    if (!email) {
      throw new AppError(400, 'email 为必填项', 'INVALID_REQUEST');
    }
    if (!Object.values(Tier).includes(tier)) {
      throw new AppError(400, `无效的 tier: ${tier}`, 'INVALID_TIER');
    }

    // Find or create user
    let user = UserRepo.findByEmail(email);
    if (!user) {
      user = UserRepo.create(email, tier);
    }

    // Create API key
    const { row, rawKey } = ApiKeyRepo.create(user.id, tier, '');
    const limits = TIER_LIMITS[tier as Tier];

    res.status(201).json({
      apiKey: {
        id: row.id,
        key: rawKey,
        tier: row.tier,
        userId: row.user_id,
        createdAt: row.created_at,
      },
      tier,
      limits: {
        txPerDay: limits.txPerDay === Infinity ? '无限' : limits.txPerDay,
        privateRelay: limits.privateRelay,
        mevProtection: limits.mevProtection,
        bundleMaxTxs: limits.bundleMaxTxs,
        chains: limits.chains,
      },
    });
  } catch (err) {
    next(err);
  }
});

/** POST /api/v1/auth/validate – 验证 API Key */
authRouter.post('/validate', requireApiKey, (req: Request, res: Response) => {
  res.json({
    valid: true,
    tier: req.apiKey!.tier,
    userId: req.apiKey!.userId,
  });
});

/** GET /api/v1/auth/usage – 查看使用统计 */
authRouter.get('/usage', requireApiKey, (req: Request, res: Response) => {
  const today = UsageRepo.getToday(req.apiKey!.id);
  const limits = TIER_LIMITS[req.apiKey!.tier];

  res.json({
    tier: req.apiKey!.tier,
    userId: req.apiKey!.userId,
    totalTx: today.txCount,
    successfulTx: today.successCount,
    failedTx: today.txCount - today.successCount,
    todayRemaining: limits.txPerDay === Infinity
      ? '无限'
      : Math.max(0, limits.txPerDay - today.txCount),
  });
});

/** POST /api/v1/auth/revoke – 吊销 API Key */
authRouter.post('/revoke', requireApiKey, (req: Request, res: Response) => {
  ApiKeyRepo.deactivate(req.apiKey!.id);
  res.json({ message: 'API Key 已吊销', success: true });
});
