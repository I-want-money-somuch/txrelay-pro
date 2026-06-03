import Stripe from 'stripe';
import { Tier, PRICING } from '../shared-types.js';
import { UserRepo, SubscriptionRepo, ApiKeyRepo } from '../db/repositories.js';

let stripe: Stripe | null = null;

function getStripe(): Stripe {
  if (!stripe) {
    const key = process.env.STRIPE_SECRET_KEY;
    if (!key) throw new Error('STRIPE_SECRET_KEY not configured');
    stripe = new Stripe(key, { apiVersion: '2025-06-02.acacia' as any });
  }
  return stripe;
}

export async function createCheckoutSession(params: {
  userId: string; email: string; tier: Tier;
  successUrl: string; cancelUrl: string;
}): Promise<{ url: string; sessionId: string }> {
  const s = getStripe();
  const price = PRICING[params.tier];

  let user = UserRepo.findById(params.userId);
  if (!user) user = UserRepo.create(params.email, params.tier);

  const sub = SubscriptionRepo.findByUserId(params.userId);
  let customerId = sub?.stripe_customer_id;

  if (!customerId) {
    const customer = await s.customers.create({
      email: params.email,
      metadata: { userId: params.userId },
    });
    customerId = customer.id;
    if (sub) SubscriptionRepo.updateStripeInfo(sub.id, '', customerId);
  }

  const session = await s.checkout.sessions.create({
    customer: customerId,
    mode: 'subscription',
    payment_method_types: ['card'],
    line_items: [{
      price_data: {
        currency: 'usd',
        product_data: {
          name: `TxRelay Pro - ${params.tier.toUpperCase()}`,
          description: params.tier === Tier.PRO
            ? 'Private relay, MEV protection, 5000 tx/day'
            : params.tier === Tier.ENTERPRISE
            ? 'Unlimited txs, dedicated RPC, 15min SLA'
            : '100 tx/day, public relay',
        },
        unit_amount: price.monthly * 100,
        recurring: { interval: 'month' as const },
      },
      quantity: 1,
    }],
    metadata: { userId: params.userId, tier: params.tier },
    success_url: params.successUrl,
    cancel_url: params.cancelUrl,
    allow_promotion_codes: true,
  });

  return { url: session.url!, sessionId: session.id };
}

export async function createPortalSession(params: {
  customerId: string; returnUrl: string;
}): Promise<string> {
  const s = getStripe();
  const session = await s.billingPortal.sessions.create({
    customer: params.customerId,
    return_url: params.returnUrl,
  });
  return session.url;
}

export async function handleWebhookEvent(
  rawBody: string, signature: string,
): Promise<{ received: boolean; event?: string }> {
  const s = getStripe();
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) { console.warn('STRIPE_WEBHOOK_SECRET not set'); return { received: true }; }

  let event: Stripe.Event;
  try {
    event = s.webhooks.constructEvent(rawBody, signature, secret);
  } catch (err: any) {
    console.error('Webhook sig fail:', err.message);
    throw err;
  }

  console.log(`Stripe: ${event.type}`);

  switch (event.type) {
    case 'checkout.session.completed': {
      const session = event.data.object as Stripe.Checkout.Session;
      const userId = session.metadata?.userId;
      const tier = session.metadata?.tier as Tier;
      if (userId && tier) {
        UserRepo.updateTier(userId, tier);
        const sub = SubscriptionRepo.findByUserId(userId);
        if (sub) SubscriptionRepo.updateStripeInfo(sub.id, session.subscription as string, session.customer as string);
        else {
          const newSub = SubscriptionRepo.create(userId, tier);
          SubscriptionRepo.updateStripeInfo(newSub.id, session.subscription as string, session.customer as string);
        }
        const keys = ApiKeyRepo.findByUserId(userId);
        keys.forEach(k => ApiKeyRepo.upgradeTier(k.id, tier));
        console.log(`Upgraded ${userId} to ${tier}`);
      }
      break;
    }
    case 'customer.subscription.deleted': {
      const sub = event.data.object as Stripe.Subscription;
      const userId = sub.metadata?.userId;
      if (userId) {
        UserRepo.updateTier(userId, Tier.FREE);
        const subRow = SubscriptionRepo.findByUserId(userId);
        if (subRow) SubscriptionRepo.cancel(subRow.id);
      }
      break;
    }
  }
  return { received: true, event: event.type };
}
