import { Router, type Request, type Response, type NextFunction } from 'express';
import { Tier } from '../shared-types.js';
import { CrossChainRelayer } from '../relay-wrapper.js';
import { requireApiKey, requireTier } from '../middleware/auth.js';
import { AppError } from '../middleware/error.js';

export const crosschainRouter = Router();

const crosschain = new CrossChainRelayer();

crosschainRouter.use(requireApiKey);
crosschainRouter.use(requireTier(Tier.PRO));

/** POST /api/v1/crosschain/relay – Cross-chain relay */
crosschainRouter.post('/relay', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { sourceChain, destChain, sourceTx, destTx } = req.body;

    if (!sourceChain || !destChain || !sourceTx || !destTx) {
      throw new AppError(400, 'Missing: sourceChain, destChain, sourceTx, destTx', 'INVALID_REQUEST');
    }

    const result = await crosschain.relayCrossChain(
      { sourceChain, destChain, sourceTx, destTx },
      req.apiKey!.tier,
      req.apiKey!.id,
    );

    res.status(result.success ? 200 : 400).json(result);
  } catch (err) { next(err); }
});

/** GET /api/v1/crosschain/bridges – List available bridges */
crosschainRouter.get('/bridges', (_req: Request, res: Response) => {
  const bridges = CrossChainRelayer.getAvailableBridges();
  res.json({ bridges });
});

/** GET /api/v1/crosschain/estimate – Estimate cross-chain time */
crosschainRouter.get('/estimate', (req: Request, res: Response) => {
  const source = String(req.query.source || '');
  const dest = String(req.query.dest || '');
  const time = CrossChainRelayer.estimateTime(source, dest);
  res.json({ sourceChain: source, destChain: dest, estimatedSeconds: time });
});
