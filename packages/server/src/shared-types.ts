// Shared types from @txrelay/core (inlined to avoid module resolution issues)

export enum Tier {
  FREE = 'free',
  PRO = 'pro',
  ENTERPRISE = 'enterprise',
}

export const TIER_LIMITS: Record<Tier, {
  txPerMinute: number;
  txPerDay: number;
  bundleMaxTxs: number;
  privateRelay: boolean;
  mevProtection: boolean;
  priorityFee: boolean;
  chains: string[];
  supportSLA: string;
}> = {
  [Tier.FREE]: {
    txPerMinute: 5, txPerDay: 100, bundleMaxTxs: 1,
    privateRelay: false, mevProtection: false, priorityFee: false,
    chains: ['ethereum', 'polygon'], supportSLA: 'community',
  },
  [Tier.PRO]: {
    txPerMinute: 30, txPerDay: 5000, bundleMaxTxs: 10,
    privateRelay: true, mevProtection: true, priorityFee: true,
    chains: ['ethereum', 'polygon', 'arbitrum', 'optimism', 'base', 'bsc'],
    supportSLA: '4h',
  },
  [Tier.ENTERPRISE]: {
    txPerMinute: 200, txPerDay: Infinity, bundleMaxTxs: 50,
    privateRelay: true, mevProtection: true, priorityFee: true,
    chains: ['ethereum', 'polygon', 'arbitrum', 'optimism', 'base', 'bsc', 'avalanche', 'linea', 'zksync'],
    supportSLA: '15min',
  },
};

export const PRICING: Record<Tier, { monthly: number; yearly: number }> = {
  [Tier.FREE]: { monthly: 0, yearly: 0 },
  [Tier.PRO]: { monthly: 49, yearly: 470 },
  [Tier.ENTERPRISE]: { monthly: 499, yearly: 4790 },
};

export interface ApiKey {
  id: string;
  key: string;
  tier: Tier;
  userId: string;
  createdAt: number;
  expiresAt: number | null;
  isActive: boolean;
  usageToday: number;
  lastUsedAt: number | null;
}

export interface UsageStats {
  totalTx: number;
  successfulTx: number;
  failedTx: number;
  totalGasSaved: string;
  mevProtected: number;
  thisMonth: number;
  todayRemaining: number;
}

export interface ChainConfig {
  chainId: number;
  name: string;
  rpcUrl: string;
  blockExplorer: string;
  currency: string;
  confirmations: number;
}

export const CHAINS: Record<string, ChainConfig> = {
  ethereum: { chainId: 1, name: 'Ethereum', rpcUrl: 'https://eth.llamarpc.com', blockExplorer: 'https://etherscan.io', currency: 'ETH', confirmations: 2 },
  polygon: { chainId: 137, name: 'Polygon', rpcUrl: 'https://polygon.llamarpc.com', blockExplorer: 'https://polygonscan.com', currency: 'MATIC', confirmations: 10 },
  arbitrum: { chainId: 42161, name: 'Arbitrum', rpcUrl: 'https://arb1.arbitrum.io/rpc', blockExplorer: 'https://arbiscan.io', currency: 'ETH', confirmations: 1 },
  optimism: { chainId: 10, name: 'Optimism', rpcUrl: 'https://mainnet.optimism.io', blockExplorer: 'https://optimistic.etherscan.io', currency: 'ETH', confirmations: 1 },
  base: { chainId: 8453, name: 'Base', rpcUrl: 'https://mainnet.base.org', blockExplorer: 'https://basescan.org', currency: 'ETH', confirmations: 1 },
  bsc: { chainId: 56, name: 'BSC', rpcUrl: 'https://bsc-dataseed.binance.org', blockExplorer: 'https://bscscan.com', currency: 'BNB', confirmations: 10 },
};

export interface RelayRequest {
  chain: string;
  to: string;
  data: string;
  value?: string;
  gasLimit?: string;
  maxFeePerGas?: string;
  maxPriorityFeePerGas?: string;
  nonce?: number;
  deadline?: number;
  hints?: RelayHints;
}

export interface RelayHints {
  calldata?: boolean;
  gasPrice?: boolean;
  mevProtect?: boolean;
  fastMode?: boolean;
  flashbots?: boolean;
  targetBlock?: number;
  tip?: string;
}

export interface BundleRequest {
  chain: string;
  transactions: RelayRequest[];
  refundAddress?: string;
  refundPercent?: number;
}

export interface RelayResponse {
  success: boolean;
  txHash?: string;
  bundleHash?: string;
  error?: string;
  relayedVia?: 'public' | 'flashbots' | 'private';
  gasEstimate?: string;
  estimatedInclusion?: number;
  fee?: string;
  timestamp: number;
}
