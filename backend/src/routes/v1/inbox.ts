import { Router, Response } from 'express';
import { z } from 'zod';
import { detectAnomaliesMAD } from '@spendlog/finance';
import {
  AuthenticatedRequest,
  requireAuth,
  sendError,
  sendSuccess,
} from '../../middleware/v1Auth';
import { WorkspaceModel, LedgerTransactionModel } from '../../models/v1';
import { InboxDismissalModel } from '../../models/v1/IntelligenceModels';

export function createV1InboxRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  // GET /api/v1/inbox?workspaceId=...
  router.get('/', async (req: AuthenticatedRequest, res: Response) => {
    const workspaceId = String(req.query.workspaceId || '').trim();
    const ws = await WorkspaceModel.findOne({ _id: workspaceId, ownerId: req.userId });
    if (!ws) return sendError(req, res, 404, 'NOT_FOUND', 'Workspace not found');

    const [txs, dismissals] = await Promise.all([
      LedgerTransactionModel.find({
        workspaceId: ws._id,
        ownerId: req.userId,
        deletedAt: null,
        kind: { $in: ['expense', 'split'] },
      })
        .sort({ occurredOn: -1 })
        .limit(200),
      InboxDismissalModel.find({ workspaceId: ws._id, ownerId: req.userId }),
    ]);

    const dismissedSet = new Set(dismissals.map((d) => `${d.evidenceKey}:${d.evidenceSignature}`));
    const items: Array<{
      evidenceKey: string;
      evidenceSignature: string;
      kind: 'anomaly' | 'uncategorized' | 'duplicate';
      title: string;
      reason: string;
      occurredOn: string;
      amountMinor: string;
    }> = [];

    // 1. Anomalies via Median + 3 MAD
    const anomalies = detectAnomaliesMAD(
      txs.map((t) => ({
        id: String(t._id),
        amountMinor: BigInt(t.amountMinor),
        merchant: t.merchant,
        occurredOn: t.occurredOn,
      }))
    );
    for (const a of anomalies) {
      const key = `anomaly:${a.id}`;
      const sig = a.amountMinor.toString();
      if (!dismissedSet.has(`${key}:${sig}`)) {
        items.push({
          evidenceKey: key,
          evidenceSignature: sig,
          kind: 'anomaly',
          title: `Unusual spend at ${a.merchant}`,
          reason: a.reason,
          occurredOn: a.occurredOn,
          amountMinor: a.amountMinor.toString(),
        });
      }
    }

    // 2. Uncategorized entries
    for (const t of txs.filter((x) => x.categoryId === 'general')) {
      const key = `uncat:${t._id}`;
      const sig = String(t.revision);
      if (!dismissedSet.has(`${key}:${sig}`)) {
        items.push({
          evidenceKey: key,
          evidenceSignature: sig,
          kind: 'uncategorized',
          title: `Categorize ${t.merchant}`,
          reason: 'Currently in general category',
          occurredOn: t.occurredOn,
          amountMinor: t.amountMinor,
        });
      }
    }

    return sendSuccess(req, res, { items, currency: ws.currency });
  });

  // POST /api/v1/inbox/resolve (dismiss or confirm; persists so recheck won't recreate)
  router.post('/resolve', async (req: AuthenticatedRequest, res: Response) => {
    const parsed = z
      .object({
        workspaceId: z.string().min(1),
        evidenceKey: z.string().min(1),
        evidenceSignature: z.string().min(1),
        status: z.enum(['dismissed', 'confirmed']),
      })
      .safeParse(req.body);
    if (!parsed.success) return sendError(req, res, 400, 'VALIDATION_ERROR', 'Invalid resolution payload');

    const ws = await WorkspaceModel.findOne({ _id: parsed.data.workspaceId, ownerId: req.userId });
    if (!ws) return sendError(req, res, 404, 'NOT_FOUND', 'Workspace not found');

    await InboxDismissalModel.findOneAndUpdate(
      { workspaceId: ws._id, evidenceKey: parsed.data.evidenceKey },
      {
        $set: {
          ownerId: req.userId,
          evidenceSignature: parsed.data.evidenceSignature,
          status: parsed.data.status,
        },
      },
      { upsert: true }
    );

    return sendSuccess(req, res, { resolved: true });
  });

  return router;
}
