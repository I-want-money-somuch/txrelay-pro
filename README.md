# 🚀 TxRelay Pro

**高级去中心化交易中继服务** —— 带分层定价的 MEV 保护 & 私有交易中继。

## 💡 是什么

TxRelay Pro 是一个**可盈利的**交易中继基础设施，帮助用户：
- 🔒 **防止 MEV 攻击**（抢跑、三明治攻击）
- ⚡ **加速交易入块**（私有 Mempool + Flashbots）
- 📦 **原子交易捆绑**（多笔交易一起执行）
- 💰 **节省 Gas**（智能 Gas 优化）
- 📊 **实时分析**（交易成功率和费用追踪）

## 🏗️ 架构

```
txrelay/
├── packages/
│   ├── core/          # 核心中继引擎 + 认证管理
│   ├── server/        # Express API 服务器（认证/计费/中继）
│   ├── contracts/     # Solidity 智能合约（Hardhat）
│   ├── cli/           # 命令行工具
│   └── dashboard/     # React + Vite 管理面板
├── docker-compose.yml
└── README.md
```

## 💵 盈利模式

| 套餐 | 价格 | 交易量 | 核心功能 |
|------|------|--------|----------|
| **免费版** | $0 | 100/天 | 公开中继、2 条链 |
| **专业版** | $49/月 | 5,000/天 | 私有中继、MEV 保护、6 条链、Flashbots |
| **企业版** | $499/月 | 无限 | 全部功能、专属端点、15min SLA |

**额外收入**：质押折扣（ETH 质押获得手续费折扣）、Gas 差价、合约费用。

## 🚀 快速启动

```bash
# 安装依赖
npm install

# 启动开发服务器
npm run dev

# 构建所有包
npm run build

# 运行测试
npm test
```

### API 服务器

```bash
cd packages/server
cp .env.example .env
npm run dev
# → http://localhost:3000
```

### 仪表盘

```bash
cd packages/dashboard
npm run dev
# → http://localhost:5173
```

### CLI

```bash
cd packages/cli
npm run build
export TXRELAY_API_KEY=txr_your_key
node dist/index.js relay send -c ethereum -t 0x... -d 0x...
```

### 部署合约

```bash
cd packages/contracts
npx hardhat compile
npx hardhat run scripts/deploy.ts --network sepolia
```

## 📡 API 概览

| 方法 | 路径 | 说明 | 套餐要求 |
|------|------|------|----------|
| POST | `/relay` | 提交交易 | 免费 |
| POST | `/relay/bundle` | 交易捆绑 | PRO |
| POST | `/relay/simulate` | 模拟交易 | 免费 |
| GET | `/relay/status/:hash` | 查询状态 | 免费 |
| GET | `/relay/chains` | 支持的链 | 免费 |
| POST | `/auth/register` | 注册 API Key | 免费 |
| GET | `/auth/usage` | 使用统计 | 免费 |
| GET | `/billing/plans` | 查看套餐 | 免费 |
| POST | `/billing/upgrade` | 升级套餐 | 免费 |

## 🔗 支持的链

- **Ethereum** (ChainID: 1) — Flashbots 支持
- **Polygon** (ChainID: 137)
- **Arbitrum** (ChainID: 42161)
- **Optimism** (ChainID: 10)
- **Base** (ChainID: 8453)
- **BSC** (ChainID: 56)

企业版额外支持：Avalanche、Linea、zkSync

## 🛡️ MEV 保护机制

1. **Commit-Reveal** — 防止抢跑交易
2. **隐私交易池** — 延迟执行，避免被监控
3. **Flashbots 中继** — 绕过公开 Mempool
4. **三明治检测** — 实时滑点分析
5. **可信 Builder** — 白名单区块构建者

## 📄 许可证

MIT
