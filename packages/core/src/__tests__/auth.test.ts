import { describe, it, expect, beforeEach } from 'vitest';
import { AuthManager } from '../auth';
import { Tier } from '../types';

describe('AuthManager', () => {
  let auth: AuthManager;

  beforeEach(() => {
    auth = new AuthManager();
  });

  it('should create and validate API key', () => {
    const key = auth.createApiKey('user1', Tier.FREE);
    expect(key.id).toMatch(/^txr_/);
    expect(key.key).toBeTruthy();
    expect(key.tier).toBe(Tier.FREE);
    expect(key.userId).toBe('user1');

    const validated = auth.validateKey(key.key);
    expect(validated).not.toBeNull();
    expect(validated!.tier).toBe(Tier.FREE);
    expect(validated!.userId).toBe('user1');
  });

  it('should reject invalid key', () => {
    const result = auth.validateKey('invalid_key');
    expect(result).toBeNull();
  });

  it('should enforce rate limits for FREE tier', () => {
    const key = auth.createApiKey('user2', Tier.FREE);

    const result = auth.checkRateLimit(key);
    expect(result.allowed).toBe(true);
    expect(result.remaining).toBe(100);

    for (let i = 0; i < 100; i++) {
      auth.recordUsage(key);
    }

    const afterLimit = auth.checkRateLimit(key);
    expect(afterLimit.allowed).toBe(false);
    expect(afterLimit.remaining).toBe(0);
  });

  it('should allow unlimited for ENTERPRISE', () => {
    const key = auth.createApiKey('user3', Tier.ENTERPRISE);
    const result = auth.checkRateLimit(key);
    expect(result.allowed).toBe(true);
    expect(result.remaining).toBe(Infinity);
  });

  it('should revoke key', () => {
    const key = auth.createApiKey('user4', Tier.PRO);
    const revoked = auth.revokeKey(key.key);
    expect(revoked).toBe(true);
    const validated = auth.validateKey(key.key);
    expect(validated).toBeNull();
  });

  it('should upgrade tier', () => {
    const key = auth.createApiKey('user5', Tier.FREE);
    const upgraded = auth.upgradeTier(key.key, Tier.PRO);
    expect(upgraded).toBe(true);
    const validated = auth.validateKey(key.key);
    expect(validated!.tier).toBe(Tier.PRO);
  });

  it('should not allow downgrade', () => {
    const key = auth.createApiKey('user6', Tier.PRO);
    const downgraded = auth.upgradeTier(key.key, Tier.FREE);
    expect(downgraded).toBe(false);
  });

  it('should report usage stats', () => {
    const key = auth.createApiKey('user7', Tier.PRO);
    for (let i = 0; i < 42; i++) {
      auth.recordUsage(key);
    }
    const stats = auth.getUsageStats(key);
    expect(stats.totalTx).toBe(42);
    expect(stats.todayRemaining).toBe(5000 - 42);
  });
});
