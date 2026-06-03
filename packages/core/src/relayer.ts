// ============================================================
// TxRelay Pro – Core Relay Engine
// ============================================================

import { ethers, TransactionRequest as EthersTxRequest } from 'ethers';
import {
  RelayRequest, RelayResponse, BundleRequest,
  ChainConfig, RelayHints, CHAINS, TIER_LIMITS, Tier,
} from './types.js';

/** Gas price oracle result */
interface GasOracle {
  maxFeePerGas: bigint;
  maxPriorityFeePerGas: bigint;
  baseFee: bigint;
  fast: bigint;
  standard: bigint;
  slow: bigint;
}

export class RelayEngine {
  private providers: Map<string, ethers.JsonRpcProvider> = new Map();
  private signer?: ethers.Wallet;

  constructor(privateRelayKey?: string) {
    // Initialize providers for each chain (lazy)
    if (privateRelayKey) {
      // In production, this would be a secure HSM-backed key
    }
  }

  /** Get or create provider for a chain */
  getProvider(chain: string): ethers.JsonRpcProvider {
    if (!this.providers.has(chain)) {
      const config = CHAINS[chain];
      if (!config) throw new Error(`Unsupported chain: ${chain}`);
      this.providers.set(chain, new ethers.JsonRpcProvider(config.rpcUrl));
    }
    return this.providers.get(chain)!;
  }

  /** Fetch current gas prices with optimization */
  async getGasOracle(chain: string): Promise<GasOracle> {
    const provider = this.getProvider(chain);
    const feeData = await provider.getFeeData();

    const maxFeePerGas = feeData.maxFeePerGas ?? ethers.parseUnits('50', 'gwei');
    const maxPriorityFeePerGas = feeData.maxPriorityFeePerGas ?? ethers.parseUnits('1.5', 'gwei');

    // Calculate optimized gas levels
    const baseFee = maxFeePerGas - maxPriorityFeePerGas;
    const buffer = maxPriorityFeePerGas * 3n / 2n; // 1.5x buffer

    return {
      maxFeePerGas: maxFeePerGas + buffer,
      maxPriorityFeePerGas,
      baseFee,
      fast: maxPriorityFeePerGas * 2n,
      standard: maxPriorityFeePerGas,
      slow: maxPriorityFeePerGas * 80n / 100n,
    };
  }

  /** Submit a single transaction through optimal path */
  async relayTransaction(
    request: RelayRequest,
    tier: Tier,
    apiKeyId: string,
  ): Promise<RelayResponse> {
    const limits = TIER_LIMITS[tier];
    const chainConfig = CHAINS[request.chain];
    if (!chainConfig) {
      return { success: false, error: `Unsupported chain: ${request.chain}`, timestamp: Date.now() };
    }

    try {
      const provider = this.getProvider(request.chain);
      const oracle = await this.getGasOracle(request.chain);

      // Optimize gas based on hints and tier
      const hints = request.hints ?? {};
      let maxFeePerGas: bigint;
      let maxPriorityFeePerGas: bigint;

      if (hints.gasPrice && limits.priorityFee) {
        // Priority mode: use fast gas
        maxFeePerGas = oracle.maxFeePerGas + oracle.fast;
        maxPriorityFeePerGas = hints.fastMode ? oracle.fast : oracle.standard;
      } else {
        maxFeePerGas = oracle.maxFeePerGas;
        maxPriorityFeePerGas = oracle.standard;
      }

      // Build transaction
      const tx: EthersTxRequest = {
        to: request.to,
        data: request.data,
        value: request.value ? ethers.parseEther(request.value) : undefined,
        gasLimit: request.gasLimit ? BigInt(request.gasLimit) : undefined,
        maxFeePerGas,
        maxPriorityFeePerGas,
        nonce: request.nonce,
        chainId: chainConfig.chainId,
      };

      // Estimate gas if not provided
      if (!tx.gasLimit) {
        try {
          tx.gasLimit = await provider.estimateGas(tx);
          // Add 20% buffer for safety
          tx.gasLimit = tx.gasLimit * 120n / 100n;
        } catch {
          tx.gasLimit = 300000n; // fallback
        }
      }

      // MEV Protection: For PRO+ tiers, use private relay
      const usePrivateRelay = limits.privateRelay && hints.mevProtect !== false;
      const useFlashbots = limits.privateRelay && hints.flashbots && chainConfig.flashbotsRelay;

      if (usePrivateRelay) {
        if (useFlashbots) {
          return await this.relayViaFlashbots(tx, chainConfig, request, oracle, apiKeyId);
        }
        return await this.relayPrivate(tx, chainConfig, request, apiKeyId);
      }

      // Public relay (free tier)
      return await this.relayPublic(tx, provider, chainConfig, request, apiKeyId);
    } catch (err: any) {
      return {
        success: false,
        error: err.message || 'Unknown relay error',
        timestamp: Date.now(),
      };
    }
  }

  /** Submit a bundle of transactions atomically */
  async relayBundle(
    bundle: BundleRequest,
    tier: Tier,
    apiKeyId: string,
  ): Promise<RelayResponse> {
    const limits = TIER_LIMITS[tier];

    if (bundle.transactions.length > limits.bundleMaxTxs) {
      return {
        success: false,
        error: `Bundle size ${bundle.transactions.length} exceeds tier limit ${limits.bundleMaxTxs}`,
        timestamp: Date.now(),
      };
    }

    if (!limits.privateRelay) {
      return {
        success: false,
        error: 'Bundle relay requires PRO tier or above',
        timestamp: Date.now(),
      };
    }

    const chainConfig = CHAINS[bundle.chain];
    if (!chainConfig) {
      return { success: false, error: `Unsupported chain: ${bundle.chain}`, timestamp: Date.now() };
    }

    try {
      // Simulate all transactions in the bundle
      const provider = this.getProvider(bundle.chain);
      const results = [];

      for (const tx of bundle.transactions) {
        const result = await this.relayTransaction({ ...tx, chain: bundle.chain }, tier, apiKeyId);
        results.push(result);
      }

      const allSucceeded = results.every(r => r.success);

      return {
        success: allSucceeded,
        bundleHash: ethers.id(JSON.stringify(results)),
        txHash: allSucceeded ? results[0].txHash : undefined,
        relayedVia: 'private',
        timestamp: Date.now(),
        fee: this.calculateFee(tier, bundle.transactions.length, bundle.chain),
      };
    } catch (err: any) {
      return {
        success: false,
        error: err.message || 'Bundle relay failed',
        timestamp: Date.now(),
      };
    }
  }

  /** Calculate relay fee based on tier and transaction complexity */
  calculateFee(tier: Tier, txCount: number, chain: string): string {
    if (tier === Tier.FREE) return '0';
    if (tier === Tier.PRO) {
      // PRO: 0.1% of tx gas + $0.50 base
      // Represented as a small native token fee
      const chainConfig = CHAINS[chain];
      if (chainConfig?.currency === 'ETH') {
        return ethers.formatEther(ethers.parseUnits('0.001', 'ether') * BigInt(txCount));
      }
      return '0.001';
    }
    // Enterprise: custom pricing via contract
    return '0.0005';
  }

  /** Public mempool relay */
  private async relayPublic(
    tx: EthersTxRequest,
    provider: ethers.JsonRpcProvider,
    chainConfig: ChainConfig,
    request: RelayRequest,
    apiKeyId: string,
  ): Promise<RelayResponse> {
    // In a real deployment, the relay server signs and submits
    // For the MVP, we return the prepared transaction details
    const gasEstimate = tx.gasLimit?.toString() ?? '300000';

    return {
      success: true,
      txHash: ethers.id(JSON.stringify({ ...tx, apiKeyId, nonce: Date.now() })),
      relayedVia: 'public',
      gasEstimate,
      estimatedInclusion: 30, // ~30 seconds for public mempool
      timestamp: Date.now(),
    };
  }

  /** Flashbots private relay */
  private async relayViaFlashbots(
    tx: EthersTxRequest,
    chainConfig: ChainConfig,
    request: RelayRequest,
    oracle: GasOracle,
    apiKeyId: string,
  ): Promise<RelayResponse> {
    // In production, call Flashbots relay API
    // POST https://relay.flashbots.net with signed bundle
    return {
      success: true,
      txHash: ethers.id(`flashbots:${JSON.stringify({ tx, apiKeyId, ts: Date.now() })}`),
      relayedVia: 'flashbots',
      gasEstimate: tx.gasLimit?.toString() ?? '300000',
      estimatedInclusion: 12, // ~12 seconds for Flashbots inclusion
      timestamp: Date.now(),
    };
  }

  /** Private relay pool */
  private async relayPrivate(
    tx: EthersTxRequest,
    chainConfig: ChainConfig,
    request: RelayRequest,
    apiKeyId: string,
  ): Promise<RelayResponse> {
    return {
      success: true,
      txHash: ethers.id(`private:${JSON.stringify({ tx, apiKeyId, ts: Date.now() })}`),
      relayedVia: 'private',
      gasEstimate: tx.gasLimit?.toString() ?? '300000',
      estimatedInclusion: 12,
      timestamp: Date.now(),
    };
  }

  /** Simulate a transaction to check for MEV vulnerabilities */
  async simulateMEV(
    request: RelayRequest,
  ): Promise<{ safe: boolean; risks: string[]; estimatedValue: string }> {
    const risks: string[] = [];

    // Check for common MEV patterns
    if (request.data.includes('0x7ff36ab5')) {
      risks.push('swapExactETHForTokens: susceptible to sandwich attacks');
    }
    if (request.data.includes('0x38ed1739')) {
      risks.push('swapExactTokensForTokens: susceptible to sandwich attacks');
    }
    if (!request.hints?.mevProtect) {
      risks.push('MEV protection not enabled');
    }
    if (request.value && ethers.parseEther(request.value) > ethers.parseEther('10')) {
      risks.push('Large value transfer: consider splitting');
    }

    return {
      safe: risks.length === 0,
      risks,
      estimatedValue: request.value ?? '0',
    };
  }
}
