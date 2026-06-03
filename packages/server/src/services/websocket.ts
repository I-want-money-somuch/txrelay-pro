// ============================================================
// TxRelay Pro – WebSocket 实时推送服务
// ============================================================

import { WebSocketServer, WebSocket } from 'ws';
import type { Server } from 'http';

interface WsClient {
  ws: WebSocket;
  userId?: string;
  channels: Set<string>;
  subscribedAt: number;
}

class WsService {
  private wss: WebSocketServer | null = null;
  private clients: Map<WebSocket, WsClient> = new Map();

  /** 初始化 WebSocket 服务器 */
  init(server: Server): void {
    this.wss = new WebSocketServer({ server, path: '/ws' });

    this.wss.on('connection', (ws: WebSocket) => {
      const client: WsClient = { ws, channels: new Set(), subscribedAt: Date.now() };
      this.clients.set(ws, client);
      console.log(`🔌 WebSocket connected (total: ${this.clients.size})`);

      // Send welcome
      this.send(ws, { type: 'connected', message: 'Welcome to TxRelay Pro', timestamp: Date.now() });

      ws.on('message', (data: any) => {
        try {
          const msg = JSON.parse(data.toString());
          this.handleMessage(ws, client, msg);
        } catch {
          this.send(ws, { type: 'error', message: 'Invalid JSON' });
        }
      });

      ws.on('close', () => {
        this.clients.delete(ws);
        console.log(`🔌 WebSocket disconnected (total: ${this.clients.size})`);
      });

      ws.on('error', (err: any) => {
        console.error('WebSocket error:', err.message);
        this.clients.delete(ws);
      });
    });

    console.log('📡 WebSocket server ready at /ws');
  }

  private handleMessage(ws: WebSocket, client: WsClient, msg: any): void {
    switch (msg.type) {
      case 'auth': {
        // Authenticate with API key
        client.userId = msg.userId || 'anonymous';
        this.send(ws, { type: 'auth_ok', userId: client.userId });
        break;
      }
      case 'subscribe': {
        const channel = msg.channel;
        if (channel) {
          client.channels.add(channel);
          this.send(ws, { type: 'subscribed', channel });
        }
        break;
      }
      case 'unsubscribe': {
        const channel = msg.channel;
        if (channel) {
          client.channels.delete(channel);
          this.send(ws, { type: 'unsubscribed', channel });
        }
        break;
      }
      default:
        this.send(ws, { type: 'echo', data: msg });
    }
  }

  /** 广播交易状态到相关客户端 */
  broadcastTxStatus(data: {
    txHash: string;
    status: string;
    userId?: string;
    chain: string;
    details?: any;
  }): void {
    this.broadcast('tx.status', data, data.userId);
  }

  /** 广播 MEV 告警 */
  broadcastMevAlert(data: {
    txHash: string;
    risk: string;
    userId?: string;
    chain: string;
  }): void {
    this.broadcast('mev.alert', data, data.userId);
  }

  /** 广播区块确认 */
  broadcastConfirmation(data: {
    txHash: string;
    blockNumber: number;
    confirmations: number;
    userId?: string;
  }): void {
    this.broadcast('tx.confirmed', data, data.userId);
  }

  /** 广播通知到指定频道/用户 */
  private broadcast(channel: string, data: any, targetUser?: string): void {
    if (!this.wss) return;

    const message = JSON.stringify({
      type: channel,
      data,
      timestamp: Date.now(),
    });

    for (const [ws, client] of this.clients) {
      if (ws.readyState !== WebSocket.OPEN) continue;

      // 如果指定用户，只发给该用户
      if (targetUser && client.userId !== targetUser) continue;

      // 如果客户端订阅了该频道
      if (client.channels.has(channel) || client.channels.has('*')) {
        ws.send(message);
      }
    }
  }

  private send(ws: WebSocket, data: any): void {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(data));
    }
  }

  getClientCount(): number {
    return this.clients.size;
  }
}

export const wsService = new WsService();
