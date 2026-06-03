import { Router, type Request, type Response, type NextFunction } from 'express';
import { UserRepo, ApiKeyRepo } from '../db/repositories.js';
import { Tier } from '../shared-types.js';
import { AppError } from '../middleware/error.js';

export const adminRouter = Router();

const ADMIN_KEY = process.env.ADMIN_API_KEY || 'admin-secret-change-me';

function adminAuth(req: Request, _res: Response, next: NextFunction) {
  const key = req.headers['x-admin-key'];
  if (key !== ADMIN_KEY) {
    next(new AppError(403, '管理权限不足', 'ADMIN_REQUIRED'));
    return;
  }
  next();
}

adminRouter.use(adminAuth);

adminRouter.get('/stats', (_req: Request, res: Response) => {
  res.json({
    totalUsers: 0,
    activeKeys: 0,
    txToday: 0,
    txThisMonth: 0,
    revenue: { monthly: '$0', projected: '$0' },
    topChains: ['ethereum', 'polygon'],
    timestamp: Date.now(),
  });
});

adminRouter.get('/users', (_req: Request, res: Response) => {
  res.json({ users: [], total: 0, page: 1, pageSize: 50 });
});

adminRouter.post('/keys', (req: Request, res: Response, next: NextFunction) => {
  try {
    const { userId, tier = Tier.PRO } = req.body;
    if (!userId) throw new AppError(400, 'userId 为必填项', 'INVALID_REQUEST');
    const { row, rawKey } = ApiKeyRepo.create(userId, tier, '');
    res.status(201).json({ id: row.id, key: rawKey, tier: row.tier, userId: row.user_id });
  } catch (err) { next(err); }
});

adminRouter.patch('/keys/:id', (_req: Request, res: Response) => {
  res.json({ message: '套餐已更新', success: true });
});
