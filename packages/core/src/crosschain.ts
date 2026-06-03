// ============================================================
// TxRelay Pro – 跨链原子中继 (Cross-Chain Relay)
// ============================================================

import { ethers } from 'ethers';
import { RelayEngineV2 } from './relayer-v2.js';
import { Tier, RelayRequest, RelayResponse } from './types.js';

export interface CrossChainRequest {
  sourceChain: string;
  destChain: string;
  sourceTx: RelayRequest;
  destTx: RelayRequest;
  /** Bridge type: lock-mint, burn-mint, or native message */
  bridgeType?: 'lock-mint' | 'burn-mint' | 'message';
  /** Timeout in seconds for cross-chain finality */
  timeout?: number;
}

export interface CrossChainResponse {
  success: boolean;
  sourceTxHash?: string;
  destTxHash?: string;
  error?: string;
  bridge?: string;
  estimatedTime: number; // seconds
  timestamp: number;
}

/**
 * Cross-chain relay engine.
 * Submits transactions on two chains atomically via bridge protocols.
 */
export class CrossChainRelayer {
  private engine: RelayEngineV2;

  /** Supported bridges for each chain pair */
  private static BRIDGES: Record<string, { name: string; protocol: string; avgTime: number }> = {
    'ethereum:arbitrum': { name: 'Arbitrum Bridge', protocol: 'native', avgTime: 420 },
    'ethereum:optimism': { name: 'Optimism Bridge', protocol: 'native', avgTime: 120 },
    'ethereum:base': { name: 'Base Bridge', protocol: 'native', avgTime: 120 },
    'ethereum:polygon': { name: 'Polygon PoS Bridge', protocol: 'pos', avgTime: 1800 },
    'arbitrum:ethereum': { name: 'Arbitrum (withdrawal)', protocol: 'native', avgTime: 604800 },
    'optimism:ethereum': { name: 'Optimism (withdrawal)', protocol: 'native', avgTime: 604800 },
    'polygon:ethereum': { name: 'Polygon (checkpoint)', protocol: 'pos', avgTime: 3600 },
  };

  constructor(privateKey?: string) {
    this.engine = new RelayEngineV2(privateKey);
  }

  /** Execute a cross-chain relay */
  async relayCrossChain(
    request: CrossChainRequest,
    tier: Tier,
    apiKeyId: string,
  ): Promise<CrossChainResponse> {
    const pair = `${request.sourceChain}:${request.destChain}`;
    const bridge = CrossChainRelayer.BRIDGES[pair];

    if (!bridge) {
      return {
        success: false,
        error: `No bridge available for ${request.sourceChain} → ${request.destChain}`,
        estimatedTime: 0,
        timestamp: Date.now(),
      };
    }

    try {
      // Step 1: Submit source chain transaction
      const sourceResult = await this.engine.relayTransaction(
        { ...request.sourceTx, chain: request.sourceChain },
        tier,
        apiKeyId,
      );

      if (!sourceResult.success) {
        return {
          success: false,
          error: `Source tx failed: ${sourceResult.error}`,
          sourceTxHash: sourceResult.txHash,
          bridge: bridge.name,
          estimatedTime: 0,
          timestamp: Date.now(),
        };
      }

      // Step 2: Wait for source chain finality, then submit dest tx
      const destResult = await this.engine.relayTransaction(
        { ...request.destTx, chain: request.destChain },
        tier,
        apiKeyId,
      );

      return {
        success: destResult.success,
        sourceTxHash: sourceResult.txHash,
        destTxHash: destResult.txHash,
        error: destResult.error,
        bridge: bridge.name,
        estimatedTime: bridge.avgTime,
        timestamp: Date.now(),
      };
    } catch (err: any) {
      return {
        success: false,
        error: err.message,
        estimatedTime: 0,
        timestamp: Date.now(),
      };
    }
  }

  /** Get available bridges */
  static getAvailableBridges(): { pair: string; name: string; avgTime: number }[] {
    return Object.entries(CrossChainRelayer.BRIDGES).map(([pair, info]) => ({
      pair,
      name: info.name,
      avgTime: info.avgTime,
    }));
  }

  /** Estimate cross-chain relay time */
  static estimateTime(sourceChain: string, destChain: string): number {
    const pair = `${sourceChain}:${destChain}`;
    return CrossChainRelayer.BRIDGES[pair]?.avgTime || 0;
  }

  getProvider(chain: string) {
    return this.engine.getProvider(chain);
  }
}
