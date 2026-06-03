// ============================================================
// TxRelay Pro – 多节点 Provider 管理器
// ============================================================

import { ethers, WebSocketProvider, JsonRpcProvider } from 'ethers';

export interface RpcEndpoint {
  url: string;
  name: string;
  weight: number;      // 负载均衡权重
  wsUrl?: string;      // WebSocket 端点（实时监听）
  priority: number;    // 优先级：1=最高
  headers?: Record<string, string>;
}

export interface ProviderNode {
  endpoint: RpcEndpoint;
  provider: JsonRpcProvider;
  wsProvider?: WebSocketProvider;
  failures: number;
  lastFailure: number;
  isHealthy: boolean;
}

export class ProviderManager {
  private nodes: Map<string, ProviderNode[]> = new Map();
  private healthCheckInterval: NodeJS.Timeout | null = null;

  constructor() {
    // 启动健康检查
    this.healthCheckInterval = setInterval(() => this.checkHealth(), 30000);
  }

  /** 为链注册多个 RPC 端点 */
  registerEndpoints(chain: string, endpoints: RpcEndpoint[]): void {
    const nodes: ProviderNode[] = endpoints.map(ep => ({
      endpoint: ep,
      provider: new JsonRpcProvider(ep.url, undefined, {
        staticNetwork: true,
        batchMaxCount: 10,
      }),
      wsProvider: ep.wsUrl ? new WebSocketProvider(ep.wsUrl) : undefined,
      failures: 0,
      lastFailure: 0,
      isHealthy: true,
    }));

    this.nodes.set(chain, nodes);
    console.log(`🔗 ${chain}: ${endpoints.length} 个 RPC 端点已注册`);
  }

  /** 获取最优 Provider（按权重 + 健康状态） */
  getProvider(chain: string): JsonRpcProvider {
    const nodes = this.nodes.get(chain);
    if (!nodes || nodes.length === 0) {
      throw new Error(`未找到 ${chain} 的 RPC 端点`);
    }

    // 选择健康节点，按权重排序
    const healthy = nodes
      .filter(n => n.isHealthy)
      .sort((a, b) => {
        if (a.endpoint.priority !== b.endpoint.priority) {
          return a.endpoint.priority - b.endpoint.priority;
        }
        return b.endpoint.weight - a.endpoint.weight;
      });

    if (healthy.length === 0) {
      // 所有节点都挂了，尝试第一个
      console.warn(`⚠️ ${chain} 所有端点不健康，使用第一个`);
      return nodes[0].provider;
    }

    return healthy[0].provider;
  }

  /** 获取 WebSocket Provider（用于实时监听） */
  getWsProvider(chain: string): WebSocketProvider | null {
    const nodes = this.nodes.get(chain);
    if (!nodes) return null;

    const healthy = nodes.filter(n => n.isHealthy && n.wsProvider);
    return healthy[0]?.wsProvider || null;
  }

  /** 获取所有 Provider（用于广播到多节点） */
  getProviders(chain: string): JsonRpcProvider[] {
    const nodes = this.nodes.get(chain);
    if (!nodes) return [];
    return nodes.filter(n => n.isHealthy).map(n => n.provider);
  }

  /** 标记节点故障 */
  markFailure(chain: string, providerUrl: string): void {
    const nodes = this.nodes.get(chain);
    if (!nodes) return;

    const node = nodes.find(n => n.endpoint.url === providerUrl);
    if (node) {
      node.failures++;
      node.lastFailure = Date.now();
      if (node.failures >= 3) {
        node.isHealthy = false;
        console.warn(`❌ ${chain} 节点 ${node.endpoint.name} 已标记为不健康`);
      }
    }
  }

  /** 重置节点状态 */
  markSuccess(chain: string, providerUrl: string): void {
    const nodes = this.nodes.get(chain);
    if (!nodes) return;

    const node = nodes.find(n => n.endpoint.url === providerUrl);
    if (node) {
      node.failures = 0;
      node.isHealthy = true;
    }
  }

  /** 健康检查 */
  private async checkHealth(): Promise<void> {
    for (const [chain, nodes] of this.nodes) {
      for (const node of nodes) {
        try {
          await node.provider.getBlockNumber();
          if (!node.isHealthy) {
            node.isHealthy = true;
            node.failures = 0;
            console.log(`✅ ${chain}/${node.endpoint.name} 已恢复`);
          }
        } catch {
          if (node.isHealthy) {
            node.failures++;
            if (node.failures >= 3) {
              node.isHealthy = false;
            }
          }
        }
      }
    }
  }

  /** 获取节点状态 */
  getStatus(): Record<string, { name: string; healthy: boolean; failures: number }[]> {
    const status: Record<string, any[]> = {};
    for (const [chain, nodes] of this.nodes) {
      status[chain] = nodes.map(n => ({
        name: n.endpoint.name,
        url: n.endpoint.url,
        healthy: n.isHealthy,
        failures: n.failures,
      }));
    }
    return status;
  }

  /** 清理 */
  destroy(): void {
    if (this.healthCheckInterval) {
      clearInterval(this.healthCheckInterval);
    }
    for (const [, nodes] of this.nodes) {
      for (const node of nodes) {
        node.provider.destroy();
        node.wsProvider?.destroy();
      }
    }
  }
}

/** 默认 RPC 端点配置 */
export const DEFAULT_ENDPOINTS: Record<string, RpcEndpoint[]> = {
  ethereum: [
    {
      url: `https://mainnet.infura.io/v3/${process.env.INFURA_KEY || 'demo'}`,
      wsUrl: `wss://mainnet.infura.io/ws/v3/${process.env.INFURA_KEY || 'demo'}`,
      name: 'Infura',
      weight: 10,
      priority: 1,
    },
    {
      url: `https://eth-mainnet.g.alchemy.com/v2/${process.env.ALCHEMY_KEY || 'demo'}`,
      wsUrl: `wss://eth-mainnet.g.alchemy.com/v2/${process.env.ALCHEMY_KEY || 'demo'}`,
      name: 'Alchemy',
      weight: 10,
      priority: 2,
    },
    {
      url: 'https://eth.llamarpc.com',
      name: 'LlamaRPC',
      weight: 5,
      priority: 3,
    },
    {
      url: 'https://rpc.ankr.com/eth',
      name: 'Ankr',
      weight: 3,
      priority: 4,
    },
  ],
  polygon: [
    {
      url: `https://polygon-mainnet.infura.io/v3/${process.env.INFURA_KEY || 'demo'}`,
      name: 'Infura',
      weight: 10,
      priority: 1,
    },
    {
      url: `https://polygon-mainnet.g.alchemy.com/v2/${process.env.ALCHEMY_KEY || 'demo'}`,
      name: 'Alchemy',
      weight: 10,
      priority: 2,
    },
    {
      url: 'https://polygon.llamarpc.com',
      name: 'LlamaRPC',
      weight: 5,
      priority: 3,
    },
  ],
  arbitrum: [
    {
      url: `https://arbitrum-mainnet.infura.io/v3/${process.env.INFURA_KEY || 'demo'}`,
      name: 'Infura',
      weight: 10,
      priority: 1,
    },
    {
      url: 'https://arb1.arbitrum.io/rpc',
      name: 'Arbitrum Official',
      weight: 8,
      priority: 2,
    },
  ],
  optimism: [
    {
      url: `https://optimism-mainnet.infura.io/v3/${process.env.INFURA_KEY || 'demo'}`,
      name: 'Infura',
      weight: 10,
      priority: 1,
    },
    {
      url: 'https://mainnet.optimism.io',
      name: 'Optimism Official',
      weight: 8,
      priority: 2,
    },
  ],
  base: [
    {
      url: 'https://mainnet.base.org',
      name: 'Base Official',
      weight: 10,
      priority: 1,
    },
    {
      url: `https://base-mainnet.g.alchemy.com/v2/${process.env.ALCHEMY_KEY || 'demo'}`,
      name: 'Alchemy',
      weight: 8,
      priority: 2,
    },
  ],
  bsc: [
    {
      url: 'https://bsc-dataseed.binance.org',
      name: 'Binance Official',
      weight: 10,
      priority: 1,
    },
    {
      url: 'https://bsc-dataseed1.defibit.io',
      name: 'Defibit',
      weight: 5,
      priority: 2,
    },
  ],
};
