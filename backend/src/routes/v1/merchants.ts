import { Router, Response } from 'express';
import {
  AuthenticatedRequest,
  requireAuth,
  sendError,
  sendSuccess,
} from '../../middleware/v1Auth';
import { WorkspaceModel, LedgerTransactionModel } from '../../models/v1';

export function createV1MerchantsRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  // GET /api/v1/merchants?workspaceId=...
  router.get('/', async (req: AuthenticatedRequest, res: Response) => {
    const workspaceId = String(req.query.workspaceId || '').trim();
    const ws = await WorkspaceModel.findOne({ _id: workspaceId, ownerId: req.userId });
    if (!ws) return sendError(req, res, 404, 'NOT_FOUND', 'Workspace not found');

    const txs = await LedgerTransactionModel.find({
      workspaceId: ws._id,
      ownerId: req.userId,
      deletedAt: null,
    }).select('merchant amountMinor categoryId occurredOn kind');

    const byMerchant = new Map<
      string,
      { merchant: string; visits: number; totalMinor: bigint; lastDate: string; categories: Set<string> }
    >();

    for (const tx of txs) {
      if (tx.kind !== 'expense' && tx.kind !== 'split') continue;
      const key = tx.merchant.trim().toLowerCase();
      const entry = byMerchant.get(key) ?? {
        merchant: tx.merchant.trim(),
        visits: 0,
        totalMinor: 0n,
        lastDate: tx.occurredOn,
        categories: new Set<string>(),
      };
      entry.visits += 1;
      entry.totalMinor += BigInt(tx.amountMinor);
      if (tx.occurredOn > entry.lastDate) entry.lastDate = tx.occurredOn;
      entry.categories.add(tx.categoryId);
      byMerchant.set(key, entry);
    }

    const merchants = [...byMerchant.values()]
      .sort((a, b) => (b.totalMinor > a.totalMinor ? 1 : -1))
      .map((m) => ({
        merchant: m.merchant,
        visits: m.visits,
        totalMinor: m.totalMinor.toString(),
        averageMinor: (m.totalMinor / BigInt(m.visits)).toString(),
        lastDate: m.lastDate,
        categories: [...m.categories],
      }));

    return sendSuccess(req, res, { merchants, currency: ws.currency });
  });

  return router;
}
