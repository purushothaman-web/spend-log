import { Router, Response } from 'express';
import { z } from 'zod';
import {
  AuthenticatedRequest,
  requireAuth,
  sendError,
  sendSuccess,
} from '../../middleware/v1Auth';
import { WorkspaceModel, FinancialAccountModel } from '../../models/v1';
import { ValuationSnapshotModel, ContactModel } from '../../models/v1/LedgerExtras';
import { computeAccountBalanceMinor } from './accounts';

export function createV1NetWorthRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  // GET /api/v1/net-worth?workspaceId=...
  router.get('/', async (req: AuthenticatedRequest, res: Response) => {
    const workspaceId = String(req.query.workspaceId || '').trim();
    const ws = await WorkspaceModel.findOne({ _id: workspaceId, ownerId: req.userId });
    if (!ws) return sendError(req, res, 404, 'NOT_FOUND', 'Workspace not found');

    const [accounts, contacts, snapshots] = await Promise.all([
      FinancialAccountModel.find({ workspaceId: ws._id, ownerId: req.userId }),
      ContactModel.find({ workspaceId: ws._id, ownerId: req.userId }),
      ValuationSnapshotModel.find({ workspaceId: ws._id, ownerId: req.userId }).sort({ asOf: -1 }).limit(50),
    ]);

    let assetsMinor = 0n;
    let liabilitiesMinor = 0n;

    for (const acc of accounts) {
      const bal = await computeAccountBalanceMinor(String(acc._id), acc.openingBalanceMinor);
      if (acc.type === 'credit_card' || acc.type === 'loan') {
        liabilitiesMinor += bal < 0n ? -bal : bal;
      } else if (acc.type === 'investment') {
        const latest = snapshots.find((s) => String(s.accountId) === String(acc._id));
        assetsMinor += latest ? BigInt(latest.valuationMinor) : bal;
      } else {
        assetsMinor += bal;
      }
    }

    for (const c of contacts) {
      const nb = BigInt(c.netBalanceMinor);
      if (nb > 0n) assetsMinor += nb;
      else if (nb < 0n) liabilitiesMinor += -nb;
    }

    return sendSuccess(req, res, {
      assetsMinor: assetsMinor.toString(),
      liabilitiesMinor: liabilitiesMinor.toString(),
      netWorthMinor: (assetsMinor - liabilitiesMinor).toString(),
      currency: ws.currency,
      snapshots: snapshots.map((s) => ({
        id: String(s._id),
        accountId: String(s.accountId),
        asOf: s.asOf,
        valuationMinor: s.valuationMinor,
        contributionDeltaMinor: s.contributionDeltaMinor,
        note: s.note,
      })),
    });
  });

  // POST /api/v1/net-worth/valuations
  router.post('/valuations', async (req: AuthenticatedRequest, res: Response) => {
    const parsed = z
      .object({
        workspaceId: z.string().min(1),
        accountId: z.string().min(1),
        asOf: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        valuationMinor: z.string().regex(/^\d+$/),
        contributionDeltaMinor: z.string().regex(/^-?\d+$/).default('0'),
        note: z.string().max(200).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) return sendError(req, res, 400, 'VALIDATION_ERROR', 'Invalid valuation input');

    const ws = await WorkspaceModel.findOne({ _id: parsed.data.workspaceId, ownerId: req.userId });
    if (!ws) return sendError(req, res, 404, 'NOT_FOUND', 'Workspace not found');

    const snap = await ValuationSnapshotModel.create({
      ...parsed.data,
      workspaceId: ws._id,
      ownerId: req.userId,
    });
    return sendSuccess(req, res, { id: String(snap._id) }, 201);
  });

  return router;
}
