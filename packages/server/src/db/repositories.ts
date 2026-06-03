// ============================================================
// TxRelay Pro – 数据仓库 (Repositories)
// ============================================================

import { v4 as uuid } from 'uuid';
import { createHash } from 'node:crypto';
import { getDb } from './connection.js';
import type { ApiKey, Tier, UsageStats } from '../shared-types.js';

// ==================== Users ====================

export interface UserRow {
  id: string;
  email: string;
  tier: Tier;
  created_at: number;
  updated_at: number;
  is_active: number;
}

export const UserRepo = {
  create(email: string, tier: Tier = 'free' as Tier): UserRow {
    const db = getDb();
    const id = `usr_${uuid().slice(0, 12)}`;
    const now = Date.now();
    db.prepare(
      'INSERT INTO users (id, email, tier, created_at, updated_at, is_active) VALUES (?, ?, ?, ?, ?, 1)',
    ).run(id, email, tier, now, now);
    return UserRepo.findById(id)!;
  },

  findById(id: string): UserRow | undefined {
    return getDb().prepare('SELECT * FROM users WHERE id = ?').get(id) as UserRow | undefined;
  },

  findByEmail(email: string): UserRow | undefined {
    return getDb().prepare('SELECT * FROM users WHERE email = ?').get(email) as UserRow | undefined;
  },

  updateTier(id: string, tier: Tier): void {
    getDb().prepare('UPDATE users SET tier = ?, updated_at = ? WHERE id = ?').run(tier, Date.now(), id);
  },

  deactivate(id: string): void {
    getDb().prepare('UPDATE users SET is_active = 0, updated_at = ? WHERE id = ?').run(Date.now(), id);
  },
};

// ==================== API Keys ====================

export interface ApiKeyRow {
  id: string;
  key_hash: string;
  user_id: string;
  tier: Tier;
  created_at: number;
  expires_at: number | null;
  is_active: number;
  last_used_at: number | null;
}

export const ApiKeyRepo = {
  create(userId: string, tier: Tier, rawKey: string): { row: ApiKeyRow; rawKey: string } {
    const db = getDb();
    const id = `txr_${uuid().slice(0, 16).replace(/-/g, '')}`;
    // Use the provided rawKey or generate one
    const actualRaw = rawKey || `${uuid()}${uuid()}`.replace(/-/g, '');
    const keyHash = createHash('sha256').update(actualRaw).digest('hex');
    const now = Date.now();

    db.prepare(
      'INSERT INTO api_keys (id, key_hash, user_id, tier, created_at, expires_at, is_active) VALUES (?, ?, ?, ?, ?, ?, 1)',
    ).run(id, keyHash, userId, tier, now, null);

    const row = db.prepare('SELECT * FROM api_keys WHERE id = ?').get(id) as ApiKeyRow;
    return { row, rawKey: actualRaw };
  },

  findByRawKey(rawKey: string): ApiKeyRow | undefined {
    const keyHash = createHash('sha256').update(rawKey).digest('hex');
    return getDb().prepare('SELECT * FROM api_keys WHERE key_hash = ? AND is_active = 1').get(keyHash) as ApiKeyRow | undefined;
  },

  findByUserId(userId: string): ApiKeyRow[] {
    return getDb().prepare('SELECT * FROM api_keys WHERE user_id = ? AND is_active = 1').all(userId) as ApiKeyRow[];
  },

  touchLastUsed(id: string): void {
    getDb().prepare('UPDATE api_keys SET last_used_at = ? WHERE id = ?').run(Date.now(), id);
  },

  deactivate(id: string): void {
    getDb().prepare('UPDATE api_keys SET is_active = 0 WHERE id = ?').run(id);
  },

  upgradeTier(id: string, tier: Tier): void {
    getDb().prepare('UPDATE api_keys SET tier = ? WHERE id = ?').run(tier, id);
  },
};

// ==================== Transactions ====================

export interface TxRow {
  id: string;
  api_key_id: string;
  user_id: string;
  chain: string;
  tx_hash: string | null;
  bundle_hash: string | null;
  target_address: string;
  value: string;
  gas_estimate: string | null;
  gas_used: string | null;
  relayed_via: string;
  mev_protected: number;
  status: string;
  error_message: string | null;
  fee: string;
  created_at: number;
  confirmed_at: number | null;
}

export const TxRepo = {
  create(data: {
    apiKeyId: string; userId: string; chain: string;
    txHash?: string; bundleHash?: string; target: string;
    value?: string; gasEstimate?: string; relayedVia?: string;
    mevProtected?: boolean; fee?: string;
  }): TxRow {
    const db = getDb();
    const id = `tx_${uuid().slice(0, 12)}`;
    const now = Date.now();

    db.prepare(`
      INSERT INTO transactions (id, api_key_id, user_id, chain, tx_hash, bundle_hash,
        target_address, value, gas_estimate, relayed_via, mev_protected, status, fee, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'submitted', ?, ?)
    `).run(
      id, data.apiKeyId, data.userId, data.chain,
      data.txHash || null, data.bundleHash || null,
      data.target, data.value || '0', data.gasEstimate || null,
      data.relayedVia || 'public', data.mevProtected ? 1 : 0,
      data.fee || '0', now,
    );

    return TxRepo.findById(id)!;
  },

  findById(id: string): TxRow | undefined {
    return getDb().prepare('SELECT * FROM transactions WHERE id = ?').get(id) as TxRow | undefined;
  },

  findByUser(userId: string, limit = 50): TxRow[] {
    return getDb().prepare(
      'SELECT * FROM transactions WHERE user_id = ? ORDER BY created_at DESC LIMIT ?',
    ).all(userId, limit) as TxRow[];
  },

  findByApiKey(apiKeyId: string, date?: string): TxRow[] {
    if (date) {
      return getDb().prepare(
        `SELECT * FROM transactions WHERE api_key_id = ? AND date(created_at/1000, 'unixepoch') = ? ORDER BY created_at DESC`,
      ).all(apiKeyId, date) as TxRow[];
    }
    return getDb().prepare(
      'SELECT * FROM transactions WHERE api_key_id = ? ORDER BY created_at DESC LIMIT 100',
    ).all(apiKeyId) as TxRow[];
  },

  updateStatus(id: string, status: string, txHash?: string, errorMsg?: string): void {
    const now = Date.now();
    if (status === 'confirmed') {
      getDb().prepare(
        'UPDATE transactions SET status = ?, tx_hash = COALESCE(?, tx_hash), confirmed_at = ? WHERE id = ?',
      ).run(status, txHash || null, now, id);
    } else {
      getDb().prepare(
        'UPDATE transactions SET status = ?, error_message = ? WHERE id = ?',
      ).run(status, errorMsg || null, id);
    }
  },

  countTodayByApiKey(apiKeyId: string): number {
    const row = getDb().prepare(
      `SELECT COUNT(*) as count FROM transactions WHERE api_key_id = ? AND date(created_at/1000, 'unixepoch') = date('now')`,
    ).get(apiKeyId) as any;
    return row?.count || 0;
  },

  statsByApiKey(apiKeyId: string): { total: number; success: number; failed: number; mevProtected: number } {
    const row = getDb().prepare(`
      SELECT
        COUNT(*) as total,
        SUM(CASE WHEN status = 'confirmed' THEN 1 ELSE 0 END) as success,
        SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) as failed,
        SUM(mev_protected) as mev_protected
      FROM transactions WHERE api_key_id = ?
    `).get(apiKeyId) as any;
    return {
      total: row?.total || 0,
      success: row?.success || 0,
      failed: row?.failed || 0,
      mevProtected: row?.mev_protected || 0,
    };
  },
};

// ==================== Usage Records ====================

export const UsageRepo = {
  upsert(apiKeyId: string, userId: string, success: boolean, mevProtected: boolean): void {
    const db = getDb();
    const today = new Date().toISOString().split('T')[0];
    const now = Date.now();

    const existing = db.prepare(
      'SELECT * FROM usage_records WHERE api_key_id = ? AND date = ?',
    ).get(apiKeyId, today) as any;

    if (existing) {
      db.prepare(`
        UPDATE usage_records SET
          tx_count = tx_count + 1,
          successful_tx = successful_tx + ?,
          failed_tx = failed_tx + ?,
          mev_protected_count = mev_protected_count + ?,
          updated_at = ?
        WHERE api_key_id = ? AND date = ?
      `).run(success ? 1 : 0, success ? 0 : 1, mevProtected ? 1 : 0, now, apiKeyId, today);
    } else {
      const id = `usage_${uuid().slice(0, 12)}`;
      db.prepare(`
        INSERT INTO usage_records (id, api_key_id, user_id, date, tx_count, successful_tx, failed_tx, mev_protected_count, updated_at)
        VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?)
      `).run(id, apiKeyId, userId, today, success ? 1 : 0, success ? 0 : 1, mevProtected ? 1 : 0, now);
    }
  },

  getToday(apiKeyId: string): { txCount: number; successCount: number } {
    const today = new Date().toISOString().split('T')[0];
    const row = getDb().prepare(
      'SELECT tx_count, successful_tx FROM usage_records WHERE api_key_id = ? AND date = ?',
    ).get(apiKeyId, today) as any;
    return { txCount: row?.tx_count || 0, successCount: row?.successful_tx || 0 };
  },
};

// ==================== Subscriptions ====================

export interface SubscriptionRow {
  id: string;
  user_id: string;
  tier: Tier;
  stripe_subscription_id: string | null;
  stripe_customer_id: string | null;
  status: string;
  current_period_start: number | null;
  current_period_end: number | null;
  created_at: number;
  canceled_at: number | null;
}

export const SubscriptionRepo = {
  create(userId: string, tier: Tier): SubscriptionRow {
    const db = getDb();
    const id = `sub_${uuid().slice(0, 12)}`;
    const now = Date.now();
    const periodStart = now;
    const periodEnd = new Date(new Date().setMonth(new Date().getMonth() + 1)).getTime();

    db.prepare(`
      INSERT INTO subscriptions (id, user_id, tier, status, current_period_start, current_period_end, created_at)
      VALUES (?, ?, ?, 'active', ?, ?, ?)
    `).run(id, userId, tier, periodStart, periodEnd, now);

    return SubscriptionRepo.findById(id)!;
  },

  findById(id: string): SubscriptionRow | undefined {
    return getDb().prepare('SELECT * FROM subscriptions WHERE id = ?').get(id) as SubscriptionRow | undefined;
  },

  findByUserId(userId: string): SubscriptionRow | undefined {
    return getDb().prepare(
      'SELECT * FROM subscriptions WHERE user_id = ? AND status = ? ORDER BY created_at DESC LIMIT 1',
    ).get(userId, 'active') as SubscriptionRow | undefined;
  },

  cancel(id: string): void {
    getDb().prepare(
      'UPDATE subscriptions SET status = ?, canceled_at = ? WHERE id = ?',
    ).run('canceled', Date.now(), id);
  },

  updateStripeInfo(id: string, stripeSubId: string, stripeCustId: string): void {
    getDb().prepare(
      'UPDATE subscriptions SET stripe_subscription_id = ?, stripe_customer_id = ? WHERE id = ?',
    ).run(stripeSubId, stripeCustId, id);
  },
};

// ==================== Relayer Nodes ====================

export interface RelayerNodeRow {
  id: string;
  name: string;
  address: string;
  chain: string;
  rpc_url: string;
  is_active: number;
  total_relayed: number;
  success_rate: number;
  last_heartbeat: number | null;
  created_at: number;
}

export const RelayerNodeRepo = {
  create(data: { name: string; address: string; chain: string; rpcUrl: string }): RelayerNodeRow {
    const db = getDb();
    const id = `node_${uuid().slice(0, 12)}`;
    const now = Date.now();

    db.prepare(`
      INSERT INTO relayer_nodes (id, name, address, chain, rpc_url, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(id, data.name, data.address, data.chain, data.rpcUrl, now);

    return RelayerNodeRepo.findById(id)!;
  },

  findById(id: string): RelayerNodeRow | undefined {
    return getDb().prepare('SELECT * FROM relayer_nodes WHERE id = ?').get(id) as RelayerNodeRow | undefined;
  },

  findAllActive(): RelayerNodeRow[] {
    return getDb().prepare('SELECT * FROM relayer_nodes WHERE is_active = 1').all() as RelayerNodeRow[];
  },

  findByChain(chain: string): RelayerNodeRow[] {
    return getDb().prepare(
      'SELECT * FROM relayer_nodes WHERE chain = ? AND is_active = 1',
    ).all(chain) as RelayerNodeRow[];
  },

  updateHeartbeat(id: string): void {
    getDb().prepare('UPDATE relayer_nodes SET last_heartbeat = ? WHERE id = ?').run(Date.now(), id);
  },

  incrementRelayed(id: string, success: boolean): void {
    const node = RelayerNodeRepo.findById(id);
    if (!node) return;
    const newTotal = node.total_relayed + 1;
    const newRate = (node.success_rate * node.total_relayed + (success ? 1 : 0)) / newTotal;
    getDb().prepare(
      'UPDATE relayer_nodes SET total_relayed = ?, success_rate = ? WHERE id = ?',
    ).run(newTotal, Math.round(newRate * 10000) / 10000, id);
  },
};
