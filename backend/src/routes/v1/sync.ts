import { Router, Response } from 'express';
import { z } from 'zod';
import {
  AuthenticatedRequest,
  requireAuth,
  sendError,
  sendSuccess,
} from '../../middleware/v1Auth';
import {
  WorkspaceModel,
  FinancialAccountModel,
  LedgerTransactionModel,
} from '../../models/v1';
import { SyncChangeModel, SyncOpReceiptModel } from '../../models/v1/SyncModels';

async function nextSeq(workspaceId: unknown): Promise<number> {
  const last = await SyncChangeModel.findOne({ workspaceId }).sort({ seq: -1 }).select('seq');
  return (last?.seq ?? 0) + 1;
}

export function createV1SyncRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  // GET /api/v1/sync/bootstrap?workspaceId=...
  router.get('/bootstrap', async (req: AuthenticatedRequest, res: Response) => {
    const workspaceId = String(req.query.workspaceId || '').trim();
    const ws = await WorkspaceModel.findOne({ _id: workspaceId, ownerId: req.userId });
    if (!ws) return sendError(req, res, 404, 'NOT_FOUND', 'Workspace not found');

    const [accounts, transactions, lastChange] = await Promise.all([
      FinancialAccountModel.find({ workspaceId: ws._id, ownerId: req.userId }),
      LedgerTransactionModel.find({ workspaceId: ws._id, ownerId: req.userId, deletedAt: null }),
      SyncChangeModel.findOne({ workspaceId: ws._id }).sort({ seq: -1 }).select('seq'),
    ]);

    return sendSuccess(req, res, {
      workspace: {
        id: String(ws._id),
        currency: ws.currency,
        timezone: ws.timezone,
        revision: ws.revision,
      },
      accounts: accounts.map((a) => ({
        id: String(a._id),
        label: a.label,
        type: a.type,
        openingBalanceMinor: a.openingBalanceMinor,
        revision: a.revision,
      })),
      transactions: transactions.map((t) => ({
        id: String(t._id),
        accountId: String(t.accountId),
        kind: t.kind,
        amountMinor: t.amountMinor,
        currency: t.currency,
        occurredOn: t.occurredOn,
        merchant: t.merchant,
        categoryId: t.categoryId,
        revision: t.revision,
      })),
      watermarkSeq: lastChange?.seq ?? 0,
    });
  });

  // POST /api/v1/sync/push
  const pushSchema = z.object({
    workspaceId: z.string().min(1),
    operations: z
      .array(
        z.object({
          operationId: z.string().min(1),
          entityId: z.string().min(1),
          kind: z.enum(['transaction.create', 'transaction.update', 'transaction.delete']),
          baseRevision: z.number().int().min(0),
          payload: z.record(z.string(), z.unknown()).default({}),
        })
      )
      .max(100),
  });

  router.post('/push', async (req: AuthenticatedRequest, res: Response) => {
    const parsed = pushSchema.safeParse(req.body);
    if (!parsed.success) return sendError(req, res, 400, 'VALIDATION_ERROR', 'Invalid sync push payload');

    const ws = await WorkspaceModel.findOne({ _id: parsed.data.workspaceId, ownerId: req.userId });
    if (!ws) return sendError(req, res, 404, 'NOT_FOUND', 'Workspace not found');

    const results: Array<{
      operationId: string;
      entityId: string;
      status: 'accepted' | 'rejected' | 'conflict';
      revision: number;
      reason?: string;
    }> = [];

    for (const op of parsed.data.operations) {
      const existingReceipt = await SyncOpReceiptModel.findOne({
        workspaceId: ws._id,
        operationId: op.operationId,
      });
      if (existingReceipt) {
        results.push({
          operationId: op.operationId,
          entityId: existingReceipt.entityId,
          status: existingReceipt.status,
          revision: existingReceipt.revision,
        });
        continue;
      }

      if (op.kind === 'transaction.create') {
        const p = op.payload;
        const acc = await FinancialAccountModel.findOne({
          _id: String(p.accountId || ''),
          workspaceId: ws._id,
          ownerId: req.userId,
        });
        if (!acc) {
          results.push({ operationId: op.operationId, entityId: op.entityId, status: 'rejected', revision: 0, reason: 'Invalid account' });
          continue;
        }
        const tx = await LedgerTransactionModel.create({
          workspaceId: ws._id,
          ownerId: req.userId,
          accountId: acc._id,
          kind: String(p.kind || 'expense'),
          amountMinor: String(p.amountMinor || '100'),
          currency: ws.currency,
          occurredOn: String(p.occurredOn || new Date().toISOString().slice(0, 10)),
          merchant: String(p.merchant || 'Offline entry'),
          categoryId: String(p.categoryId || 'general'),
          method: String(p.method || 'other'),
          revision: 1,
          commandId: op.operationId,
        });
        const seq = await nextSeq(ws._id);
        await SyncChangeModel.create({
          workspaceId: ws._id,
          ownerId: req.userId,
          seq,
          entityType: 'transaction',
          entityId: String(tx._id),
          operation: 'upsert',
          revision: 1,
          payload: { merchant: tx.merchant, amountMinor: tx.amountMinor, occurredOn: tx.occurredOn },
        });
        await SyncOpReceiptModel.create({
          workspaceId: ws._id,
          operationId: op.operationId,
          status: 'accepted',
          revision: 1,
          entityId: String(tx._id),
        });
        results.push({ operationId: op.operationId, entityId: String(tx._id), status: 'accepted', revision: 1 });
      } else if (op.kind === 'transaction.update') {
        const tx = await LedgerTransactionModel.findOne({ _id: op.entityId, workspaceId: ws._id, ownerId: req.userId });
        if (!tx || tx.deletedAt) {
          results.push({ operationId: op.operationId, entityId: op.entityId, status: 'conflict', revision: tx?.revision ?? 0, reason: 'Missing or deleted' });
          continue;
        }
        if (tx.revision !== op.baseRevision) {
          results.push({ operationId: op.operationId, entityId: op.entityId, status: 'conflict', revision: tx.revision, reason: 'Revision mismatch' });
          continue;
        }
        if (op.payload.merchant) tx.merchant = String(op.payload.merchant);
        if (op.payload.amountMinor) tx.amountMinor = String(op.payload.amountMinor);
        tx.revision += 1;
        await tx.save();

        const seq = await nextSeq(ws._id);
        await SyncChangeModel.create({
          workspaceId: ws._id,
          ownerId: req.userId,
          seq,
          entityType: 'transaction',
          entityId: String(tx._id),
          operation: 'upsert',
          revision: tx.revision,
          payload: { merchant: tx.merchant, amountMinor: tx.amountMinor, occurredOn: tx.occurredOn },
        });
        await SyncOpReceiptModel.create({
          workspaceId: ws._id,
          operationId: op.operationId,
          status: 'accepted',
          revision: tx.revision,
          entityId: String(tx._id),
        });
        results.push({ operationId: op.operationId, entityId: String(tx._id), status: 'accepted', revision: tx.revision });
      } else {
        const tx = await LedgerTransactionModel.findOne({ _id: op.entityId, workspaceId: ws._id, ownerId: req.userId });
        if (!tx) {
          results.push({ operationId: op.operationId, entityId: op.entityId, status: 'conflict', revision: 0 });
          continue;
        }
        tx.deletedAt = new Date();
        tx.revision += 1;
        await tx.save();
        const seq = await nextSeq(ws._id);
        await SyncChangeModel.create({
          workspaceId: ws._id,
          ownerId: req.userId,
          seq,
          entityType: 'transaction',
          entityId: String(tx._id),
          operation: 'tombstone',
          revision: tx.revision,
        });
        await SyncOpReceiptModel.create({
          workspaceId: ws._id,
          operationId: op.operationId,
          status: 'accepted',
          revision: tx.revision,
          entityId: String(tx._id),
        });
        results.push({ operationId: op.operationId, entityId: String(tx._id), status: 'accepted', revision: tx.revision });
      }
    }

    return sendSuccess(req, res, { results });
  });

  // GET /api/v1/sync/pull?workspaceId=...&sinceSeq=0
  router.get('/pull', async (req: AuthenticatedRequest, res: Response) => {
    const workspaceId = String(req.query.workspaceId || '').trim();
    const sinceSeq = Number(req.query.sinceSeq ?? 0);
    const ws = await WorkspaceModel.findOne({ _id: workspaceId, ownerId: req.userId });
    if (!ws) return sendError(req, res, 404, 'NOT_FOUND', 'Workspace not found');

    if (sinceSeq < 0 || !Number.isInteger(sinceSeq)) {
      return sendError(req, res, 410 as number, 'VALIDATION_ERROR', 'Expired or invalid sync cursor; run bootstrap');
    }

    const changes = await SyncChangeModel.find({
      workspaceId: ws._id,
      seq: { $gt: sinceSeq },
    })
      .sort({ seq: 1 })
      .limit(100);

    const nextSeqVal = changes.length ? changes[changes.length - 1].seq : sinceSeq;
    return sendSuccess(req, res, {
      changes: changes.map((c) => ({
        seq: c.seq,
        entityType: c.entityType,
        entityId: c.entityId,
        operation: c.operation,
        revision: c.revision,
        payload: c.payload,
      })),
      nextSeq: nextSeqVal,
    });
  });

  return router;
}
