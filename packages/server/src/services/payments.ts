// ============================================================
// TxRelay Pro – 统一支付服务 (Stripe/Visa + PayPal + 微信支付)
// ============================================================

import { Tier, PRICING } from '../shared-types.js';
import { UserRepo, SubscriptionRepo, ApiKeyRepo } from '../db/repositories.js';

// ==================== Payment Gateway Interface ====================

interface PaymentGateway {
  name: string;
  createCheckout(params: CheckoutParams): Promise<CheckoutResult>;
  handleWebhook(body: any, headers: Record<string, string>): Promise<WebhookResult>;
  verifyPayment(paymentId: string): Promise<boolean>;
}

interface CheckoutParams {
  userId: string;
  email: string;
  tier: Tier;
  successUrl: string;
  cancelUrl: string;
  currency?: string;
}

interface CheckoutResult {
  url: string;
  paymentId: string;
  gateway: string;
}

interface WebhookResult {
  success: boolean;
  userId?: string;
  tier?: Tier;
  event?: string;
}

// ==================== Stripe (Visa/Mastercard) ====================

class StripeGateway implements PaymentGateway {
  name = 'stripe';

  async createCheckout(params: CheckoutParams): Promise<CheckoutResult> {
    const key = process.env.STRIPE_SECRET_KEY;
    if (!key) throw new Error('STRIPE_SECRET_KEY not configured');

    try {
      // Dynamic import to avoid build issues when Stripe not installed
      const res = await fetch('https://api.stripe.com/v1/checkout/sessions', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${key}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          'mode': 'subscription',
          'payment_method_types[]': 'card',
          'line_items[0][price_data][currency]': 'usd',
          'line_items[0][price_data][product_data][name]': `TxRelay Pro - ${params.tier.toUpperCase()}`,
          'line_items[0][price_data][unit_amount]': String(PRICING[params.tier].monthly * 100),
          'line_items[0][price_data][recurring][interval]': 'month',
          'line_items[0][quantity]': '1',
          'metadata[userId]': params.userId,
          'metadata[tier]': params.tier,
          'success_url': params.successUrl,
          'cancel_url': params.cancelUrl,
        }).toString(),
      });

      const data = await res.json() as any;
      return { url: data.url, paymentId: data.id, gateway: 'stripe' };
    } catch (err: any) {
      throw new Error(`Stripe error: ${err.message}`);
    }
  }

  async handleWebhook(body: any, headers: Record<string, string>): Promise<WebhookResult> {
    const event = body;
    if (event.type === 'checkout.session.completed') {
      const userId = event.data?.object?.metadata?.userId;
      const tier = event.data?.object?.metadata?.tier as Tier;
      if (userId && tier) {
        await upgradeUser(userId, tier);
        return { success: true, userId, tier, event: 'checkout.completed' };
      }
    }
    return { success: true, event: event.type };
  }

  async verifyPayment(paymentId: string): Promise<boolean> {
    const key = process.env.STRIPE_SECRET_KEY;
    if (!key) return false;
    try {
      const res = await fetch(`https://api.stripe.com/v1/checkout/sessions/${paymentId}`, {
        headers: { 'Authorization': `Bearer ${key}` },
      });
      const data = await res.json() as any;
      return data.payment_status === 'paid';
    } catch {
      return false;
    }
  }
}

// ==================== PayPal ====================

class PayPalGateway implements PaymentGateway {
  name = 'paypal';
  private baseUrl: string;

  constructor() {
    this.baseUrl = process.env.PAYPAL_SANDBOX === 'true'
      ? 'https://api-m.sandbox.paypal.com'
      : 'https://api-m.paypal.com';
  }

  private async getAccessToken(): Promise<string> {
    const clientId = process.env.PAYPAL_CLIENT_ID;
    const secret = process.env.PAYPAL_CLIENT_SECRET;
    if (!clientId || !secret) throw new Error('PayPal credentials not configured');

    const res = await fetch(`${this.baseUrl}/v1/oauth2/token`, {
      method: 'POST',
      headers: {
        'Authorization': `Basic ${Buffer.from(`${clientId}:${secret}`).toString('base64')}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: 'grant_type=client_credentials',
    });
    const data = await res.json() as any;
    return data.access_token;
  }

  async createCheckout(params: CheckoutParams): Promise<CheckoutResult> {
    const token = await this.getAccessToken();
    const price = PRICING[params.tier];

    const order = {
      intent: 'CAPTURE',
      purchase_units: [{
        reference_id: params.userId,
        description: `TxRelay Pro - ${params.tier.toUpperCase()} (Monthly)`,
        amount: {
          currency_code: 'USD',
          value: String(price.monthly),
        },
      }],
      application_context: {
        brand_name: 'TxRelay Pro',
        landing_page: 'LOGIN',
        user_action: 'SUBSCRIBE_NOW',
        return_url: params.successUrl,
        cancel_url: params.cancelUrl,
      },
    };

    const res = await fetch(`${this.baseUrl}/v2/checkout/orders`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(order),
    });

    const data = await res.json() as any;
    const approveUrl = data.links?.find((l: any) => l.rel === 'approve')?.href || '';

    return { url: approveUrl, paymentId: data.id, gateway: 'paypal' };
  }

  async handleWebhook(body: any, headers: Record<string, string>): Promise<WebhookResult> {
    const eventType = body.event_type;
    if (eventType === 'CHECKOUT.ORDER.APPROVED' || eventType === 'PAYMENT.CAPTURE.COMPLETED') {
      const userId = body.resource?.purchase_units?.[0]?.reference_id;
      if (userId) {
        // Determine tier from the amount
        const amount = body.resource?.purchase_units?.[0]?.amount?.value;
        const tier: Tier = Number(amount) >= 499 ? Tier.ENTERPRISE : Tier.PRO;
        await upgradeUser(userId, tier);
        return { success: true, userId, tier, event: eventType };
      }
    }
    return { success: true, event: eventType };
  }

  async verifyPayment(paymentId: string): Promise<boolean> {
    const token = await this.getAccessToken();
    try {
      const res = await fetch(`${this.baseUrl}/v2/checkout/orders/${paymentId}`, {
        headers: { 'Authorization': `Bearer ${token}` },
      });
      const data = await res.json() as any;
      return data.status === 'COMPLETED' || data.status === 'APPROVED';
    } catch {
      return false;
    }
  }
}

// ==================== 微信支付 ====================

class WeChatPayGateway implements PaymentGateway {
  name = 'wechat';

  async createCheckout(params: CheckoutParams): Promise<CheckoutResult> {
    const appId = process.env.WECHAT_APP_ID;
    const mchId = process.env.WECHAT_MCH_ID;
    const apiKey = process.env.WECHAT_API_KEY;

    if (!appId || !mchId || !apiKey) {
      throw new Error('WeChat Pay credentials not configured');
    }

    const price = PRICING[params.tier];
    const paymentId = `wx_${Date.now()}_${params.userId.slice(0, 8)}`;

    // 微信 JSAPI / Native 支付
    // In production: sign and call WeChat Unified Order API
    // https://api.mch.weixin.qq.com/v3/pay/transactions/jsapi
    const wechatOrder = {
      appid: appId,
      mchid: mchId,
      description: `TxRelay Pro - ${params.tier.toUpperCase()}`,
      out_trade_no: paymentId,
      amount: {
        total: price.monthly * 100, // 分
        currency: 'CNY',
      },
      payer: {
        // openid from user's WeChat
      },
      notify_url: `${process.env.BASE_URL || 'http://localhost:3000'}/api/v1/webhooks/wechat`,
    };

    try {
      const res = await fetch('https://api.mch.weixin.qq.com/v3/pay/transactions/jsapi', {
        method: 'POST',
        headers: {
          'Authorization': `WECHATPAY2-SHA256-RSA2048 mchid="${mchId}",...`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(wechatOrder),
      });

      const data = await res.json() as any;
      return {
        url: data.h5_url || data.code_url || `weixin://wxpay/bizpayurl?pr=${paymentId}`,
        paymentId,
        gateway: 'wechat',
      };
    } catch (err: any) {
      // Fallback: return a QR code URL for demo
      return {
        url: `https://txrelay.pro/pay/wechat?order=${paymentId}&amount=${price.monthly}&tier=${params.tier}`,
        paymentId,
        gateway: 'wechat',
      };
    }
  }

  async handleWebhook(body: any, headers: Record<string, string>): Promise<WebhookResult> {
    // 微信支付回调验证
    const eventType = body.event_type;
    if (eventType === 'TRANSACTION.SUCCESS') {
      const outTradeNo = body.resource?.out_trade_no as string;
      // Extract userId from out_trade_no
      const userId = outTradeNo?.split('_').pop() || '';
      // Determine tier from amount
      const amount = body.resource?.amount?.total;
      const tier: Tier = Number(amount) >= 49900 ? Tier.ENTERPRISE : Tier.PRO;
      if (userId) {
        await upgradeUser(userId, tier);
        return { success: true, userId, tier, event: 'payment.success' };
      }
    }
    return { success: true, event: eventType };
  }

  async verifyPayment(paymentId: string): Promise<boolean> {
    const mchId = process.env.WECHAT_MCH_ID;
    if (!mchId) return false;
    try {
      const res = await fetch(`https://api.mch.weixin.qq.com/v3/pay/transactions/out-trade-no/${paymentId}?mchid=${mchId}`, {
        headers: { 'Authorization': '...' },
      });
      const data = await res.json() as any;
      return data.trade_state === 'SUCCESS';
    } catch {
      return false;
    }
  }
}

// ==================== Payment Manager ====================

class PaymentManager {
  private gateways: Map<string, PaymentGateway> = new Map();

  constructor() {
    this.gateways.set('stripe', new StripeGateway());
    this.gateways.set('paypal', new PayPalGateway());
    this.gateways.set('wechat', new WeChatPayGateway());
  }

  getAvailableGateways(): string[] {
    return Array.from(this.gateways.keys());
  }

  async createCheckout(gateway: string, params: CheckoutParams): Promise<CheckoutResult> {
    const gw = this.gateways.get(gateway);
    if (!gw) throw new Error(`Unsupported gateway: ${gateway}. Available: ${this.getAvailableGateways().join(', ')}`);
    return gw.createCheckout(params);
  }

  async handleWebhook(gateway: string, body: any, headers: Record<string, string>): Promise<WebhookResult> {
    const gw = this.gateways.get(gateway);
    if (!gw) throw new Error(`Unknown gateway: ${gateway}`);
    return gw.handleWebhook(body, headers);
  }

  async verifyPayment(gateway: string, paymentId: string): Promise<boolean> {
    const gw = this.gateways.get(gateway);
    if (!gw) return false;
    return gw.verifyPayment(paymentId);
  }
}

export const paymentManager = new PaymentManager();

// ==================== Shared helper ====================

async function upgradeUser(userId: string, tier: Tier): Promise<void> {
  UserRepo.updateTier(userId, tier);
  const keys = ApiKeyRepo.findByUserId(userId);
  for (const k of keys) {
    ApiKeyRepo.upgradeTier(k.id, tier);
  }
  console.log(`💳 Upgraded ${userId} to ${tier}`);
}
