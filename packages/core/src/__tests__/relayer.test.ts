import { describe, it, expect } from 'vitest';
import { RelayEngine } from '../relayer';
import { Tier } from '../types';

describe('RelayEngine', () => {
  const engine = new RelayEngine();

  it('should support configured chain providers', () => {
    expect(engine.getProvider('ethereum')).toBeDefined();
    expect(engine.getProvider('polygon')).toBeDefined();
    expect(engine.getProvider('arbitrum')).toBeDefined();
  });

  it('should throw for unsupported chain', () => {
    expect(() => engine.getProvider('solana')).toThrow('Unsupported chain');
    expect(() => engine.getProvider('avalanche')).toThrow('Unsupported chain');
  });

  it('should reject unsupported chain in relay', async () => {
    const result = await engine.relayTransaction(
      { chain: 'avalanche', to: '0x123', data: '0x' },
      Tier.FREE, 'test-key-id',
    );
    expect(result.success).toBe(false);
    expect(result.error).toContain('Unsupported chain');
  });

  it('should detect swapExactETHForTokens as sandwich risk', async () => {
    const result = await engine.simulateMEV({
      chain: 'ethereum',
      to: '0x7a250d5630B4cF539739dF2C5dAcb4c659F2488D',
      data: '0x7ff36ab50000000000000000000000000000000000000000000000000000000000000000',
    });
    expect(result.safe).toBe(false);
    expect(result.risks.some(r => r.includes('sandwich'))).toBe(true);
  });

  it('should detect swapExactTokensForTokens as sandwich risk', async () => {
    const result = await engine.simulateMEV({
      chain: 'ethereum',
      to: '0x7a250d5630B4cF539739dF2C5dAcb4c659F2488D',
      data: '0x38ed17390000000000000000000000000000000000000000000000000000000000000000',
    });
    expect(result.safe).toBe(false);
    expect(result.risks.some(r => r.includes('sandwich'))).toBe(true);
  });

  it('should report safe for protected transactions', async () => {
    const result = await engine.simulateMEV({
      chain: 'ethereum',
      to: '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045',
      data: '0x',
      hints: { mevProtect: true },
    });
    expect(result.safe).toBe(true);
  });

  it('should detect missing MEV protection', async () => {
    const result = await engine.simulateMEV({
      chain: 'ethereum',
      to: '0x7a250d5630B4cF539739dF2C5dAcb4c659F2488D',
      data: '0x38ed1739',
    });
    expect(result.risks.some(r => r.includes('not enabled'))).toBe(true);
  });

  it('should detect large value risk', async () => {
    const result = await engine.simulateMEV({
      chain: 'ethereum',
      to: '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045',
      data: '0x',
      value: '100',
    });
    expect(result.risks.some(r => r.includes('Large value'))).toBe(true);
  });

  it('should calculate fees by tier', () => {
    expect(engine.calculateFee(Tier.FREE, 1, 'ethereum')).toBe('0');
    expect(engine.calculateFee(Tier.PRO, 1, 'ethereum')).toBeTruthy();
    expect(engine.calculateFee(Tier.PRO, 5, 'ethereum')).toBeTruthy();
  });

  it('should verify bundle fee calculation', () => {
    const base = engine.calculateFee(Tier.PRO, 1, 'ethereum');
    expect(base).not.toBe('0');
  });
});
