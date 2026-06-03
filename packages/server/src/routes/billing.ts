import { Router, type Request, type Response, type NextFunction } from 'express';
import { Tier, PRICING } from '../shared-types.js';
import { requireApiKey } from '../middleware/auth.js';
import { AppError } from '../middleware/error.js';
import { paymentManager } from '../services/payments.js';

export const billingRouter = Router();

/** GET /api/v1/billing/plans – 获取所有套餐 */
billingRouter.get('/plans', (_req: Request, res: Response) => {
  res.json({
    plans: [
      {
        id: Tier.FREE, name: '免费版', price: PRICING[Tier.FREE],
        features: ['每日 100 笔交易', '以太坊 & Polygon', '公开 Mempool 中继', '社区支持'],
        highlighted: false,
      },
      {
        id: Tier.PRO, name: '专业版', price: PRICING[Tier.PRO],
        features: ['每日 5,000 笔', '6 条链', '私有中继 & Flashbots', 'MEV 保护', '交易捆绑(10笔)', '优先 Gas', '4h SLA'],
        highlighted: true,
      },
      {
        id: Tier.ENTERPRISE, name: '企业版', price: PRICING[Tier.ENTERPRISE],
        features: ['无限交易量', '全部 9+ 链', '私有中继池', '高级 MEV', '捆绑(50笔)', '专属 RPC', '15min SLA'],
        highlighted: false,
      },
    ],
    gateways: paymentManager.getAvailableGateways(),
  });
});

/** POST /api/v1/billing/checkout – 创建支付会话 */
billingRouter.post('/checkout', requireApiKey, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { tier, gateway = 'stripe', currency } = req.body;

    if (!tier || !Object.values(Tier).includes(tier)) {
      throw new AppError(400, '无效套餐', 'INVALID_TIER');
    }

    if (tier === Tier.FREE) {
      throw new AppError(400, '免费套餐无需支付', 'FREE_TIER');
    }

    const result = await paymentManager.createCheckout(gateway, {
      userId: req.apiKey!.userId,
      email: 'user@txrelay.pro',
      tier,
      successUrl: `${process.env.BASE_URL || 'http://localhost:3000'}/dashboard?payment=success`,
      cancelUrl: `${process.env.BASE_URL || 'http://localhost:3000'}/plans`,
      currency,
    });

    res.json({
      success: true,
      checkoutUrl: result.url,
      paymentId: result.paymentId,
      gateway: result.gateway,
      message: `跳转到 ${result.gateway.toUpperCase()} 完成支付`,
    });
  } catch (err) { next(err); }
});

/** POST /api/v1/billing/verify – 验证支付状态 */
billingRouter.post('/verify', requireApiKey, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { gateway, paymentId } = req.body;

    if (!gateway || !paymentId) {
      throw new AppError(400, 'gateway 和 paymentId 为必填', 'INVALID_REQUEST');
    }

    const paid = await paymentManager.verifyPayment(gateway, paymentId);
    res.json({ paid, paymentId, gateway });
  } catch (err) { next(err); }
});

/** GET /api/v1/billing/gateways – 列出可用支付方式 */
billingRouter.get('/gateways', (_req: Request, res: Response) => {
  const gateways = [
    { id: 'stripe', name: 'Visa / Mastercard', icon: '💳', supported: true },
    { id: 'paypal', name: 'PayPal', icon: '🅿️', supported: !!process.env.PAYPAL_CLIENT_ID },
    { id: 'wechat', name: '微信支付', icon: '💚', supported: !!process.env.WECHAT_APP_ID },
  ];
  res.json({ gateways });
});

/** GET /api/v1/billing/usage – 当前用量 */
billingRouter.get('/usage', requireApiKey, (req: Request, res: Response) => {
  res.json({
    tier: req.apiKey!.tier,
    currentPeriod: {
      start: new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString(),
      end: new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0).toISOString(),
    },
    estimatedBill: req.apiKey!.tier === Tier.FREE ? '$0.00'
      : req.apiKey!.tier === Tier.PRO ? '$49.00' : '$499.00',
  });
});
