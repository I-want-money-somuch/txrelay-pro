import { Router, type Request, type Response, type NextFunction } from 'express';
import { paymentManager } from '../services/payments.js';
import express from 'express';

export const webhookRouter = Router();

// Stripe webhook (needs raw body)
webhookRouter.post('/stripe', express.raw({ type: 'application/json' }), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const sig = req.headers['stripe-signature'] as string;
    // Parse raw body for Stripe verification
    let body: any;
    try { body = JSON.parse(req.body.toString()); } catch { body = {}; }
    const result = await paymentManager.handleWebhook('stripe', body, { 'stripe-signature': sig });
    res.json(result);
  } catch (err) { next(err); }
});

// PayPal webhook
webhookRouter.post('/paypal', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const result = await paymentManager.handleWebhook('paypal', req.body, req.headers as Record<string, string>);
    res.json(result);
  } catch (err) { next(err); }
});

// 微信支付回调
webhookRouter.post('/wechat', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const result = await paymentManager.handleWebhook('wechat', req.body, req.headers as Record<string, string>);
    // 微信要求返回特定格式
    res.status(200).json({ code: 'SUCCESS', message: 'OK' });
  } catch (err) { next(err); }
});

// Custom notification webhook
webhookRouter.post('/notify', (req: Request, res: Response) => {
  const { event, txHash, url } = req.body;
  if (!url) return res.status(400).json({ error: 'URL required' });
  console.log(`📢 Notify: ${event} - ${txHash}`);
  res.json({ queued: true });
});
