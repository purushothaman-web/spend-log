import { Router, Response } from 'express';
import { z } from 'zod';
import { evaluateImportRows } from '@spendlog/finance';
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
import { ImportBatchModel, RevisionLogModel } from '../../models/v1/LedgerExtras';
import { recordSyncChange, serializeSyncTransaction } from '../../services/syncEvents';

export function createV1ImportsRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  // GET /api/v1/imports?workspaceId=...
  router.get('/', async (req: AuthenticatedRequest, res: Response) => {
    const workspaceId = String(req.query.workspaceId || '').trim();
    const ws = await WorkspaceModel.findOne({ _id: workspaceId, ownerId: req.userId });
    if (!ws) return sendError(req, res, 404, 'NOT_FOUND', 'Workspace not found');

    const batches = await ImportBatchModel.find({ workspaceId: ws._id, ownerId: req.userId })
      .sort({ createdAt: -1 })
      .limit(20);
    return sendSuccess(req, res, {
      batches: batches.map((b) => ({
        id: String(b._id),
        fileName: b.fileName,
        status: b.status,
        committedCount: b.committedTxIds.length,
        openingMinor: b.openingMinor,
        closingMinor: b.closingMinor,
      })),
    });
  });

  // POST /api/v1/imports/preview
  const previewSchema = z.object({
    workspaceId: z.string().min(1),
    accountId: z.string().min(1),
    fileFingerprint: z.string().min(1),
    fileName: z.string().min(1).max(120),
    openingMinor: z.string().regex(/^-?\d+$/).default('0'),
    closingMinor: z.string().regex(/^-?\d+$/).default('0'),
    rows: z.array(
      z.object({
        rowId: z.string().min(1),
        occurredOn: z.string(),
        merchant: z.string(),
        amountMinor: z.string(),
        kind: z.enum(['expense', 'income']),
        bankRef: z.string().optional(),
      })
    ).max(1000),
  });

  router.post('/preview', async (req: AuthenticatedRequest, res: Response) => {
    const parsed = previewSchema.safeParse(req.body);
    if (!parsed.success) return sendError(req, res, 400, 'VALIDATION_ERROR', 'Invalid import preview payload');

    const { workspaceId, accountId, fileFingerprint, fileName, openingMinor, closingMinor, rows } =
      parsed.data;
    const ws = await WorkspaceModel.findOne({ _id: workspaceId, ownerId: req.userId });
    if (!ws) return sendError(req, res, 404, 'NOT_FOUND', 'Workspace not found');
    const acc = await FinancialAccountModel.findOne({ _id: accountId, workspaceId: ws._id, ownerId: req.userId });
    if (!acc) return sendError(req, res, 404, 'NOT_FOUND', 'Account not found');

    const existingReplayBatch = await ImportBatchModel.findOne({
      workspaceId: ws._id,
      ownerId: req.userId,
      fileFingerprint,
      status: 'committed',
    });

    const existingTxs = await LedgerTransactionModel.find({
      workspaceId: ws._id,
      accountId: acc._id,
      ownerId: req.userId,
      deletedAt: null,
    }).select('occurredOn merchant amountMinor kind revision');

    const evaluated = evaluateImportRows(
      rows,
      existingTxs.map((t) => ({
        id: String(t._id),
        occurredOn: t.occurredOn,
        merchant: t.merchant,
        amountMinor: t.amountMinor,
        kind: t.kind === 'income' ? 'income' : 'expense',
        revision: t.revision,
      }))
    );

    const batch = await ImportBatchModel.create({
      workspaceId: ws._id,
      ownerId: req.userId,
      accountId: acc._id,
      fileFingerprint,
      fileName,
      openingMinor,
      closingMinor,
      status: 'preview',
    });

    return sendSuccess(req, res, {
      batchId: String(batch._id),
      isRepeatedFile: Boolean(existingReplayBatch),
      evaluatedRows: evaluated,
    });
  });

  // POST /api/v1/imports/commit
  const commitSchema = z.object({
    batchId: z.string().min(1),
    enforceReconciliation: z.boolean().default(false),
    acceptedRows: z.array(
      z.object({
        rowId: z.string().min(1),
        occurredOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        merchant: z.string().trim().min(1).max(120),
        amountMinor: z.string().regex(/^\d+$/).refine((v) => BigInt(v) > 0n),
        kind: z.enum(['expense', 'income']),
        categoryId: z.string().default('general'),
      })
    ),
  });

  router.post('/commit', async (req: AuthenticatedRequest, res: Response) => {
    const parsed = commitSchema.safeParse(req.body);
    if (!parsed.success) return sendError(req, res, 400, 'VALIDATION_ERROR', 'Invalid import commit rows');

    const batch = await ImportBatchModel.findOne({ _id: parsed.data.batchId, ownerId: req.userId });
    if (!batch) return sendError(req, res, 404, 'NOT_FOUND', 'Import batch not found');
    if (batch.status === 'committed') {
      return sendSuccess(req, res, { batchId: String(batch._id), committedCount: batch.committedTxIds.length, alreadyCommitted: true });
    }

    const ws = await WorkspaceModel.findById(batch.workspaceId);
    if (!ws) return sendError(req, res, 404, 'NOT_FOUND', 'Workspace not found');

    if (parsed.data.enforceReconciliation) {
      let net = 0n;
      for (const r of parsed.data.acceptedRows) {
        net += r.kind === 'income' ? BigInt(r.amountMinor) : -BigInt(r.amountMinor);
      }
      if (BigInt(batch.openingMinor) + net !== BigInt(batch.closingMinor)) {
        return sendError(
          req,
          res,
          422,
          'RULE_VIOLATION',
          'Statement opening + accepted net movements do not match closing balance'
        );
      }
    }

    const createdIds: string[] = [];
    for (const r of parsed.data.acceptedRows) {
      const tx = await LedgerTransactionModel.create({
        workspaceId: batch.workspaceId,
        ownerId: req.userId,
        accountId: batch.accountId,
        kind: r.kind,
        amountMinor: r.amountMinor,
        currency: ws.currency,
        occurredOn: r.occurredOn,
        merchant: r.merchant,
        categoryId: r.categoryId,
        method: 'bank_transfer',
        tags: ['imported'],
        notes: `Import batch ${batch._id}`,
        revision: 1,
      });
      await recordSyncChange({
        workspaceId: batch.workspaceId,
        ownerId: req.userId,
        entityType: 'transaction',
        entityId: String(tx._id),
        operation: 'upsert',
        revision: 1,
        payload: serializeSyncTransaction(tx.toObject()),
      });
      createdIds.push(String(tx._id));
    }

    batch.status = 'committed';
    batch.committedTxIds = createdIds;
    await batch.save();

    return sendSuccess(req, res, {
      batchId: String(batch._id),
      committedCount: createdIds.length,
      committedTxIds: createdIds,
    });
  });

  // POST /api/v1/imports/:batchId/rollback (untouched entries only; idempotent)
  router.post('/:batchId/rollback', async (req: AuthenticatedRequest, res: Response) => {
    const batch = await ImportBatchModel.findOne({ _id: req.params.batchId, ownerId: req.userId });
    if (!batch) return sendError(req, res, 404, 'NOT_FOUND', 'Import batch not found');
    if (batch.status === 'rolled_back') {
      return sendSuccess(req, res, { batchId: String(batch._id), rolledBackCount: 0, skippedEditedCount: 0 });
    }

    let rolledBackCount = 0;
    let skippedEditedCount = 0;

    for (const txId of batch.committedTxIds) {
      const tx = await LedgerTransactionModel.findOne({
        _id: txId,
        ownerId: req.userId,
        deletedAt: null,
      });
      if (!tx) continue;
      if (tx.revision > 1) {
        skippedEditedCount += 1;
        continue;
      }
      tx.deletedAt = new Date();
      tx.revision += 1;
      await tx.save();
      await recordSyncChange({
        workspaceId: batch.workspaceId,
        ownerId: req.userId,
        entityType: 'transaction',
        entityId: String(tx._id),
        operation: 'tombstone',
        revision: tx.revision,
        payload: { id: String(tx._id), deletedAt: tx.deletedAt.toISOString(), revision: tx.revision },
      });
      rolledBackCount += 1;
    }

    batch.status = 'rolled_back';
    await batch.save();

    await RevisionLogModel.create({
      workspaceId: batch.workspaceId,
      ownerId: req.userId,
      entityType: 'import',
      entityId: String(batch._id),
      action: 'rollback',
      revision: 1,
      afterSnapshot: { rolledBackCount, skippedEditedCount },
      source: 'import',
    });

    return sendSuccess(req, res, {
      batchId: String(batch._id),
      rolledBackCount,
      skippedEditedCount,
    });
  });

  return router;
}
