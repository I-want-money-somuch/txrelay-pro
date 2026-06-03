// ============================================================
// TxRelay Pro – API Key & Auth Manager
// ============================================================

import { createHash, randomBytes } from 'node:crypto';
import { ApiKey, Tier, TIER_LIMITS, UsageStats } from './types.js';

export class AuthManager {
  private keys: Map<string, ApiKey> = new Map();
  private usageCounters: Map<string, { date: string; count: number }> = new Map();

  /** Generate a new API key */
  createApiKey(userId: string, tier: Tier, expiresInDays: number | null = null): ApiKey {
    const id = `txr_${randomBytes(12).toString('hex')}`;
    const raw = randomBytes(32).toString('hex');
    const key = this.hashKey(raw);

    const apiKey: ApiKey = {
      id,
      key,
      tier,
      userId,
      createdAt: Date.now(),
      expiresAt: expiresInDays ? Date.now() + expiresInDays * 86400000 : null,
      isActive: true,
      usageToday: 0,
      lastUsedAt: null,
    };

    this.keys.set(key, apiKey);
    return { ...apiKey, key: raw }; // Return raw key only once
  }

  /** Validate an API key and return its info */
  validateKey(rawKey: string): ApiKey | null {
    const hashed = this.hashKey(rawKey);
    const keyInfo = this.keys.get(hashed);
    if (!keyInfo) return null;
    if (!keyInfo.isActive) return null;
    if (keyInfo.expiresAt && keyInfo.expiresAt < Date.now()) {
      keyInfo.isActive = false;
      return null;
    }
    return keyInfo;
  }

  /** Check if a key has remaining daily capacity */
  checkRateLimit(keyInfo: ApiKey): { allowed: boolean; remaining: number } {
    const limits = TIER_LIMITS[keyInfo.tier];
    const today = new Date().toISOString().split('T')[0];
    const counter = this.usageCounters.get(keyInfo.id);

    if (!counter || counter.date !== today) {
      this.usageCounters.set(keyInfo.id, { date: today, count: 0 });
      return { allowed: true, remaining: limits.txPerDay };
    }

    const remaining = limits.txPerDay === Infinity
      ? Infinity
      : Math.max(0, limits.txPerDay - counter.count);

    return { allowed: counter.count < limits.txPerDay || limits.txPerDay === Infinity, remaining };
  }

  /** Record usage for an API key */
  recordUsage(keyInfo: ApiKey): void {
    const today = new Date().toISOString().split('T')[0];
    const counter = this.usageCounters.get(keyInfo.id);
    if (!counter || counter.date !== today) {
      this.usageCounters.set(keyInfo.id, { date: today, count: 1 });
    } else {
      counter.count++;
    }
    keyInfo.lastUsedAt = Date.now();
    keyInfo.usageToday = (counter?.date === today ? counter.count : 1);
  }

  /** Get usage stats */
  getUsageStats(keyInfo: ApiKey): UsageStats {
    const today = new Date().toISOString().split('T')[0];
    const counter = this.usageCounters.get(keyInfo.id);
    const todayCount = (counter?.date === today ? counter.count : 0);
    const limits = TIER_LIMITS[keyInfo.tier];

    return {
      totalTx: todayCount,
      successfulTx: todayCount, // In production, track separately
      failedTx: 0,
      totalGasSaved: '0',
      mevProtected: keyInfo.tier !== Tier.FREE ? todayCount : 0,
      thisMonth: todayCount,
      todayRemaining: limits.txPerDay === Infinity ? Infinity : Math.max(0, limits.txPerDay - todayCount),
    };
  }

  /** Revoke an API key */
  revokeKey(rawKey: string): boolean {
    const hashed = this.hashKey(rawKey);
    const keyInfo = this.keys.get(hashed);
    if (!keyInfo) return false;
    keyInfo.isActive = false;
    return true;
  }

  /** Upgrade a key's tier */
  upgradeTier(rawKey: string, newTier: Tier): boolean {
    const hashed = this.hashKey(rawKey);
    const keyInfo = this.keys.get(hashed);
    if (!keyInfo) return false;
    // Only allow upgrades, not downgrades
    const tierOrder = [Tier.FREE, Tier.PRO, Tier.ENTERPRISE];
    if (tierOrder.indexOf(newTier) <= tierOrder.indexOf(keyInfo.tier)) return false;
    keyInfo.tier = newTier;
    return true;
  }

  private hashKey(key: string): string {
    return createHash('sha256').update(key).digest('hex');
  }
}
