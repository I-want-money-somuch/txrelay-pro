// ============================================================
// TxRelay Pro – Relay Routes (数据库版)
// ============================================================

import { Router, type Request, type Response, type NextFunction } from 'express';
import { RelayEngine } from '../relay-wrapper.js';
import { Tier, TIER_LIMITS, CHAINS } from '../shared-types.js';
import { TxRepo, UsageRepo } from '../db/repositories.js';
import { requireApiKey, requireTier } from '../middleware/auth.js';
import { AppError } from '../middleware/error.js';

export const relayRouter = Router();

const RELAY_KEY = process.env.RELAY_PRIVATE_KEY;
const relayEngine = new RelayEngine(RELAY_KEY);

relayRouter.use(requireApiKey);

/** POST /api/v1/relay – Submit a single transaction */
relayRouter.post('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { chain, to, data, value, gasLimit, hints } = req.body;

    if (!chain || !to || !data) {
      throw new AppError(400, 'Missing required fields: chain, to, data', 'INVALID_REQUEST');
    }

    const userTier = req.apiKey!.tier;

    // MEV simulation for PRO+ users
    if (userTier !== Tier.FREE && hints?.mevProtect) {
      const mevResult = await relayEngine.simulateMEV({ chain, to, data, value, hints });
      if (!mevResult.safe) {
        res.status(200).json({
          success: false,
          mevWarning: true,
          risks: mevResult.risks,
          message: 'MEV risks detected. Review before proceeding.',
        });
        return;
      }
    }

    const result = await relayEngine.relayTransaction(
      { chain, to, data, value, gasLimit, hints },
      userTier,
      req.apiKey!.id,
    );

    // Persist to database
    TxRepo.create({
      apiKeyId: req.apiKey!.id,
      userId: req.apiKey!.userId,
      chain,
      txHash: result.txHash,
      target: to,
      value,
      gasEstimate: result.gasEstimate,
      relayedVia: result.relayedVia,
      mevProtected: !!hints?.mevProtect,
      fee: result.fee,
    });

    // Update usage
    UsageRepo.upsert(req.apiKey!.id, req.apiKey!.userId, result.success, !!hints?.mevProtect);

    if (result.success) {
      res.status(200).json(result);
    } else {
      res.status(400).json(result);
    }
  } catch (err) {
    next(err);
  }
});

/** POST /api/v1/relay/bundle – Submit a transaction bundle */
relayRouter.post('/bundle', requireTier(Tier.PRO), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { chain, transactions, refundAddress, refundPercent } = req.body;

    if (!chain || !transactions?.length) {
      throw new AppError(400, 'Missing required fields: chain, transactions', 'INVALID_REQUEST');
    }

    const result = await relayEngine.relayBundle(
      { chain, transactions, refundAddress, refundPercent },
      req.apiKey!.tier,
      req.apiKey!.id,
    );

    // Persist each tx in bundle
    for (const tx of transactions) {
      TxRepo.create({
        apiKeyId: req.apiKey!.id,
        userId: req.apiKey!.userId,
        chain,
        bundleHash: result.bundleHash,
        target: tx.to,
        value: tx.value,
        relayedVia: result.relayedVia,
        mevProtected: !!tx.hints?.mevProtect,
        fee: result.fee,
      });
      UsageRepo.upsert(req.apiKey!.id, req.apiKey!.userId, result.success, !!tx.hints?.mevProtect);
    }

    res.status(result.success ? 200 : 400).json(result);
  } catch (err) {
    next(err);
  }
});

/** POST /api/v1/relay/simulate – Simulate a transaction */
relayRouter.post('/simulate', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { chain, to, data, value } = req.body;

    const provider = relayEngine.getProvider(chain);
    const gasOracle = await relayEngine.getGasOracle(chain);

    let gasEstimate = '0';
    try {
      gasEstimate = (await provider.estimateGas({ to, data, value: value ?? '0' })).toString();
    } catch {
      gasEstimate = '300000';
    }

    const mevResult = await relayEngine.simulateMEV({ chain, to, data, value });

    res.json({
      gasEstimate,
      gasPrice: {
        maxFeePerGas: gasOracle.maxFeePerGas.toString(),
        maxPriorityFeePerGas: gasOracle.maxPriorityFeePerGas.toString(),
        estimatedCost: (BigInt(gasEstimate) * gasOracle.maxFeePerGas).toString(),
      },
      mev: mevResult,
    });
  } catch (err) {
    next(err);
  }
});

/** GET /api/v1/relay/chains – List supported chains */
relayRouter.get('/chains', (req: Request, res: Response) => {
  const limits = TIER_LIMITS[req.apiKey!.tier];
  const supported = limits.chains.map((c: string) => ({
    id: c,
    ...CHAINS[c],
  }));
  res.json({ chains: supported });
});

/** GET /api/v1/relay/history – Get transaction history */
relayRouter.get('/history', (req: Request, res: Response) => {
  const limit = Math.min(parseInt(String(req.query.limit || "50")), 200);
  const txs = TxRepo.findByUser(req.apiKey!.userId, limit);

  res.json({
    transactions: txs.map(tx => ({
      id: tx.id,
      txHash: tx.tx_hash,
      chain: tx.chain,
      target: tx.target_address,
      value: tx.value,
      status: tx.status,
      relayedVia: tx.relayed_via,
      mevProtected: tx.mev_protected === 1,
      fee: tx.fee,
      createdAt: tx.created_at,
    })),
    total: txs.length,
  });
});

/** GET /api/v1/relay/status/:txHash – Check transaction status */
relayRouter.get('/status/:txHash', (req: Request, res: Response) => {
  const txHash = String(req.params.txHash);
  const tx = TxRepo.findById(txHash);

  if (!tx) {
    // Check by tx_hash
    const allTxs = TxRepo.findByUser(req.apiKey!.userId, 200);
    const found = allTxs.find(t => t.tx_hash === txHash);

    if (found) {
      res.json({
        txHash: found.tx_hash,
        status: found.status,
        chain: found.chain,
        createdAt: found.created_at,
        confirmedAt: found.confirmed_at,
      });
      return;
    }

    res.json({
      txHash,
      status: 'not_found',
      message: 'Transaction not found in our records',
    });
    return;
  }

  res.json({
    txHash: tx.tx_hash,
    status: tx.status,
    chain: tx.chain,
    target: tx.target_address,
    value: tx.value,
    fee: tx.fee,
    createdAt: tx.created_at,
    confirmedAt: tx.confirmed_at,
  });
});

// WebSocket hooks are injected by the server
export function getWsEmit() {
  try {
    const { wsService } = require('../services/websocket.js');
    return wsService;
  } catch {
    return null;
  }
}
