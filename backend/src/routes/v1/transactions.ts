import { Router, Response } from 'express';
import crypto from 'node:crypto';
import { z } from 'zod';
import { PAYMENT_METHODS, TRANSACTION_KINDS } from '@spendlog/contracts';
import { computeEqualSplit } from '@spendlog/finance';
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
import {
  CommandReceiptModel,
  RevisionLogModel,
  ContactModel,
  SplitShareModel,
} from '../../models/v1/LedgerExtras';
import { CycleCloseModel } from '../../models/v1/PlanningModels';
import { recordSyncChange, serializeSyncTransaction } from '../../services/syncEvents';

export async function isDayInClosedCycle(workspaceId: unknown, occurredOn: string): Promise<boolean> {
  const closed = await CycleCloseModel.findOne({
    workspaceId,
    status: 'closed',
    from: { $lte: occurredOn },
    toExclusive: { $gt: occurredOn },
  });
  return Boolean(closed);
}

const positiveMinorStr = z
  .string()
  .regex(/^\d+$/, 'Amount must be positive integer minor units')
  .refine((v) => BigInt(v) > 0n, 'Amount must be positive');

function fingerprintPayload(body: unknown): string {
  return crypto.createHash('sha256').update(JSON.stringify(body)).digest('hex');
}

function serializeTx(tx: Record<string, unknown>) {
  return {
    id: String(tx._id),
    workspaceId: String(tx.workspaceId),
    accountId: String(tx.accountId),
    targetAccountId: tx.targetAccountId ? String(tx.targetAccountId) : null,
    kind: tx.kind,
    amountMinor: tx.amountMinor,
    currency: tx.currency,
    occurredOn: tx.occurredOn,
    merchant: tx.merchant,
    categoryId: tx.categoryId,
    method: tx.method,
    tags: Array.isArray(tx.tags) ? tx.tags : [],
    notes: String(tx.notes || ''),
    revision: Number(tx.revision || 1),
    deletedAt: tx.deletedAt ? new Date(String(tx.deletedAt)).toISOString() : null,
    createdAt: tx.createdAt ? new Date(String(tx.createdAt)).toISOString() : new Date().toISOString(),
    updatedAt: tx.updatedAt ? new Date(String(tx.updatedAt)).toISOString() : new Date().toISOString(),
  };
}

export function createV1TransactionsRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  // GET /api/v1/transactions
  router.get('/', async (req: AuthenticatedRequest, res: Response) => {
    const workspaceId = String(req.query.workspaceId || '').trim();
    if (!workspaceId) {
      return sendError(req, res, 400, 'VALIDATION_ERROR', 'workspaceId is required');
    }
    const ws = await WorkspaceModel.findOne({ _id: workspaceId, ownerId: req.userId });
    if (!ws) {
      return sendError(req, res, 404, 'NOT_FOUND', 'Workspace not found');
    }

    const from = req.query.from ? String(req.query.from) : undefined;
    const toExclusive = req.query.toExclusive ? String(req.query.toExclusive) : undefined;
    const accountId = req.query.accountId ? String(req.query.accountId) : undefined;
    const category = req.query.category ? String(req.query.category) : undefined;
    const kind = req.query.kind ? String(req.query.kind) : undefined;
    const queryText = req.query.query ? String(req.query.query).trim() : undefined;
    const includeDeleted = req.query.includeDeleted === 'true';
    const limit = Math.min(Math.max(Number(req.query.limit || 50), 1), 100);
    const cursor = req.query.cursor ? Number(req.query.cursor) : 0;

    const baseFilter: Record<string, unknown> = {
      workspaceId: ws._id,
      ownerId: req.userId,
      ...(includeDeleted ? { deletedAt: { $ne: null } } : { deletedAt: null }),
    };

    if (from || toExclusive) {
      const dateRange: Record<string, string> = {};
      if (from) dateRange.$gte = from;
      if (toExclusive) dateRange.$lt = toExclusive;
      baseFilter.occurredOn = dateRange;
    }

    const fullPeriodCount = await LedgerTransactionModel.countDocuments(baseFilter);

    const filteredQuery: Record<string, unknown> = { ...baseFilter };
    if (accountId) {
      filteredQuery.$or = [{ accountId }, { targetAccountId: accountId }];
    }
    if (category) filteredQuery.categoryId = category;
    if (kind) filteredQuery.kind = kind;
    if (queryText) {
      filteredQuery.merchant = { $regex: queryText.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
    }

    const [filteredCount, allMatchingForTotals, pageDocs] = await Promise.all([
      LedgerTransactionModel.countDocuments(filteredQuery),
      LedgerTransactionModel.find(filteredQuery).select('kind amountMinor'),
      LedgerTransactionModel.find(filteredQuery)
        .sort({ occurredOn: -1, _id: -1 })
        .skip(cursor)
        .limit(limit),
    ]);

    let incomeMinor = 0n;
    let expenseMinor = 0n;
    for (const d of allMatchingForTotals) {
      const amt = BigInt(d.amountMinor);
      if (d.kind === 'income') incomeMinor += amt;
      else if (d.kind === 'expense' || d.kind === 'split') expenseMinor += amt;
    }

    const nextCursor = cursor + pageDocs.length < filteredCount ? String(cursor + pageDocs.length) : null;

    return sendSuccess(req, res, {
      rows: pageDocs.map((d) => serializeTx(d.toObject())),
      nextCursor,
      filteredCount,
      fullPeriodCount,
      incomeMinor: incomeMinor.toString(),
      expenseMinor: expenseMinor.toString(),
      signedAggregateMinor: (incomeMinor - expenseMinor).toString(),
      currency: ws.currency,
      watermark: String(ws.revision),
    });
  });

  // POST /api/v1/transactions (supports Idempotency-Key, transfers, splits)
  const createSchema = z.object({
    workspaceId: z.string().min(1),
    accountId: z.string().min(1),
    targetAccountId: z.string().optional(),
    kind: z.enum(TRANSACTION_KINDS),
    amountMinor: positiveMinorStr,
    currency: z.string().min(3).max(5),
    occurredOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    merchant: z.string().trim().min(1).max(120),
    categoryId: z.string().trim().min(1).max(60),
    method: z.enum(PAYMENT_METHODS).default('other'),
    tags: z.array(z.string().trim().max(30)).max(15).optional(),
    notes: z.string().max(500).optional(),
    splitContactIds: z.array(z.string().min(1)).optional(),
  });

  router.post('/', async (req: AuthenticatedRequest, res: Response) => {
    const parsed = createSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(req, res, 400, 'VALIDATION_ERROR', 'Invalid transaction payload', {
        fieldErrors: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      });
    }

    const input = parsed.data;
    const ws = await WorkspaceModel.findOne({ _id: input.workspaceId, ownerId: req.userId });
    if (!ws) {
      return sendError(req, res, 404, 'NOT_FOUND', 'Workspace not found');
    }
    if (input.currency !== ws.currency) {
      return sendError(req, res, 422, 'RULE_VIOLATION', `Workspace currency is ${ws.currency}; mixed-currency postings are rejected`);
    }
    if (await isDayInClosedCycle(ws._id, input.occurredOn)) {
      return sendError(req, res, 409, 'CYCLE_CLOSED', `Cycle containing ${input.occurredOn} is closed. Reopen the cycle to record changes.`);
    }

    const idempotencyKey = req.headers['idempotency-key']
      ? String(req.headers['idempotency-key']).trim()
      : undefined;
    const fp = fingerprintPayload(input);

    if (idempotencyKey) {
      const existingReceipt = await CommandReceiptModel.findOne({
        workspaceId: ws._id,
        commandId: idempotencyKey,
      });
      if (existingReceipt) {
        if (existingReceipt.fingerprint !== fp) {
          return sendError(req, res, 409, 'IDEMPOTENCY_CONFLICT', 'Idempotency-Key reused with different payload');
        }
        return res.status(existingReceipt.statusCode).json(JSON.parse(existingReceipt.responseBody));
      }
    }

    const sourceAcc = await FinancialAccountModel.findOne({
      _id: input.accountId,
      workspaceId: ws._id,
      ownerId: req.userId,
    });
    if (!sourceAcc) {
      return sendError(req, res, 404, 'NOT_FOUND', 'Account not found');
    }
    if (sourceAcc.archivedAt) {
      return sendError(req, res, 422, 'RULE_VIOLATION', 'Cannot post to an archived account');
    }

    if (input.kind === 'transfer' || input.kind === 'repayment') {
      if (!input.targetAccountId || input.targetAccountId === input.accountId) {
        return sendError(req, res, 422, 'RULE_VIOLATION', 'Transfer requires a distinct active target account');
      }
      const targetAcc = await FinancialAccountModel.findOne({
        _id: input.targetAccountId,
        workspaceId: ws._id,
        ownerId: req.userId,
      });
      if (!targetAcc || targetAcc.archivedAt) {
        return sendError(req, res, 422, 'RULE_VIOLATION', 'Target account is missing or archived');
      }
    }

    let postedAmountMinor = input.amountMinor;
    const splitContactIds = input.splitContactIds ?? [];
    let splitResult: { sharesMinor: bigint[]; receivableMinor: bigint } | null = null;

    if (input.kind === 'split' && splitContactIds.length > 0) {
      const contacts = await ContactModel.find({
        _id: { $in: splitContactIds },
        workspaceId: ws._id,
        ownerId: req.userId,
      });
      if (contacts.length !== splitContactIds.length) {
        return sendError(req, res, 404, 'NOT_FOUND', 'One or more split contacts not found');
      }
      splitResult = computeEqualSplit({
        amountMinor: BigInt(input.amountMinor),
        participants: splitContactIds.length + 1,
      });
      // User's own share is sharesMinor[0] (including remainder)
      postedAmountMinor = splitResult.sharesMinor[0].toString();
    }

    const tx = await LedgerTransactionModel.create({
      workspaceId: ws._id,
      ownerId: req.userId,
      accountId: sourceAcc._id,
      targetAccountId: input.targetAccountId ?? null,
      kind: input.kind,
      amountMinor: postedAmountMinor,
      currency: ws.currency,
      occurredOn: input.occurredOn,
      merchant: input.merchant,
      categoryId: input.categoryId,
      method: input.method,
      tags: input.tags ?? [],
      notes: input.notes ?? '',
      revision: 1,
      commandId: idempotencyKey,
    });

    if (splitResult && splitContactIds.length > 0) {
      for (let i = 0; i < splitContactIds.length; i++) {
        const shareMinor = splitResult.sharesMinor[i + 1];
        await SplitShareModel.create({
          workspaceId: ws._id,
          ownerId: req.userId,
          transactionId: tx._id,
          contactId: splitContactIds[i],
          shareMinor: shareMinor.toString(),
          settledMinor: '0',
        });
        const contact = await ContactModel.findById(splitContactIds[i]);
        if (contact) {
          contact.netBalanceMinor = (BigInt(contact.netBalanceMinor) + shareMinor).toString();
          contact.revision += 1;
          await contact.save();
        }
      }
    }

    await RevisionLogModel.create({
      workspaceId: ws._id,
      ownerId: req.userId,
      entityType: 'transaction',
      entityId: String(tx._id),
      action: 'create',
      revision: 1,
      afterSnapshot: serializeTx(tx.toObject()),
      source: 'web',
    });

    await recordSyncChange({
      workspaceId: ws._id,
      ownerId: req.userId,
      entityType: 'transaction',
      entityId: String(tx._id),
      operation: 'upsert',
      revision: 1,
      payload: serializeSyncTransaction(tx.toObject()),
    });

    const payload = {
      data: serializeTx(tx.toObject()),
      meta: { requestId: req.requestId ?? 'req-tx', watermark: String(ws.revision) },
    };

    if (idempotencyKey) {
      await CommandReceiptModel.create({
        workspaceId: ws._id,
        ownerId: req.userId,
        commandId: idempotencyKey,
        fingerprint: fp,
        statusCode: 201,
        responseBody: JSON.stringify(payload),
      });
    }

    return res.status(201).json(payload);
  });

  // PATCH /api/v1/transactions/:id (optimistic revision check + whitelist)
  const updateSchema = z.object({
    merchant: z.string().trim().min(1).max(120).optional(),
    categoryId: z.string().trim().min(1).max(60).optional(),
    amountMinor: positiveMinorStr.optional(),
    occurredOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    method: z.enum(PAYMENT_METHODS).optional(),
    tags: z.array(z.string().trim().max(30)).max(15).optional(),
    notes: z.string().max(500).optional(),
    expectedRevision: z.number().int().positive(),
  });

  router.patch('/:id', async (req: AuthenticatedRequest, res: Response) => {
    const parsed = updateSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(req, res, 400, 'VALIDATION_ERROR', 'Invalid transaction update');
    }

    const tx = await LedgerTransactionModel.findOne({
      _id: req.params.id,
      ownerId: req.userId,
      deletedAt: null,
    });
    if (!tx) {
      return sendError(req, res, 404, 'NOT_FOUND', 'Transaction not found');
    }
    if (tx.revision !== parsed.data.expectedRevision) {
      return sendError(req, res, 409, 'REVISION_CONFLICT', 'This entry changed on another device.', {
        currentRevision: tx.revision,
      });
    }
    if (
      (await isDayInClosedCycle(tx.workspaceId, tx.occurredOn)) ||
      (parsed.data.occurredOn && (await isDayInClosedCycle(tx.workspaceId, parsed.data.occurredOn)))
    ) {
      return sendError(req, res, 409, 'CYCLE_CLOSED', 'Cannot edit transactions in a closed cycle.');
    }

    const before = serializeTx(tx.toObject());
    if (parsed.data.merchant !== undefined) tx.merchant = parsed.data.merchant;
    if (parsed.data.categoryId !== undefined) tx.categoryId = parsed.data.categoryId;
    if (parsed.data.amountMinor !== undefined) tx.amountMinor = parsed.data.amountMinor;
    if (parsed.data.occurredOn !== undefined) tx.occurredOn = parsed.data.occurredOn;
    if (parsed.data.method !== undefined) tx.method = parsed.data.method;
    if (parsed.data.tags !== undefined) tx.tags = parsed.data.tags;
    if (parsed.data.notes !== undefined) tx.notes = parsed.data.notes;
    tx.revision += 1;
    await tx.save();

    await RevisionLogModel.create({
      workspaceId: tx.workspaceId,
      ownerId: req.userId,
      entityType: 'transaction',
      entityId: String(tx._id),
      action: 'update',
      revision: tx.revision,
      beforeSnapshot: before,
      afterSnapshot: serializeTx(tx.toObject()),
      source: 'web',
    });

    await recordSyncChange({
      workspaceId: tx.workspaceId,
      ownerId: req.userId,
      entityType: 'transaction',
      entityId: String(tx._id),
      operation: 'upsert',
      revision: tx.revision,
      payload: serializeSyncTransaction(tx.toObject()),
    });

    return sendSuccess(req, res, serializeTx(tx.toObject()));
  });

  // DELETE /api/v1/transactions/:id (soft delete + split balance reconciliation)
  router.delete('/:id', async (req: AuthenticatedRequest, res: Response) => {
    const expectedRevision = req.query.expectedRevision ? Number(req.query.expectedRevision) : undefined;
    const tx = await LedgerTransactionModel.findOne({
      _id: req.params.id,
      ownerId: req.userId,
      deletedAt: null,
    });
    if (!tx) {
      return sendError(req, res, 404, 'NOT_FOUND', 'Transaction not found');
    }
    if (expectedRevision !== undefined && tx.revision !== expectedRevision) {
      return sendError(req, res, 409, 'REVISION_CONFLICT', 'This entry changed on another device.', {
        currentRevision: tx.revision,
      });
    }

    // Reconcile linked split receivables when deleting a split
    if (tx.kind === 'split') {
      const shares = await SplitShareModel.find({ transactionId: tx._id, ownerId: req.userId });
      for (const s of shares) {
        const uncollected = BigInt(s.shareMinor) - BigInt(s.settledMinor);
        if (uncollected > 0n) {
          const contact = await ContactModel.findById(s.contactId);
          if (contact) {
            contact.netBalanceMinor = (BigInt(contact.netBalanceMinor) - uncollected).toString();
            contact.revision += 1;
            await contact.save();
          }
        }
      }
    }

    tx.deletedAt = new Date();
    tx.revision += 1;
    await tx.save();

    await RevisionLogModel.create({
      workspaceId: tx.workspaceId,
      ownerId: req.userId,
      entityType: 'transaction',
      entityId: String(tx._id),
      action: 'delete',
      revision: tx.revision,
      source: 'web',
    });

    await recordSyncChange({
      workspaceId: tx.workspaceId,
      ownerId: req.userId,
      entityType: 'transaction',
      entityId: String(tx._id),
      operation: 'tombstone',
      revision: tx.revision,
      payload: { id: String(tx._id), deletedAt: tx.deletedAt?.toISOString(), revision: tx.revision },
    });

    return sendSuccess(req, res, { id: String(tx._id), deleted: true, revision: tx.revision });
  });

  // POST /api/v1/transactions/:id/restore (undo soft delete)
  router.post('/:id/restore', async (req: AuthenticatedRequest, res: Response) => {
    const tx = await LedgerTransactionModel.findOne({
      _id: req.params.id,
      ownerId: req.userId,
      deletedAt: { $ne: null },
    });
    if (!tx) {
      return sendError(req, res, 404, 'NOT_FOUND', 'Deleted transaction not found');
    }

    if (tx.kind === 'split') {
      const shares = await SplitShareModel.find({ transactionId: tx._id, ownerId: req.userId });
      for (const s of shares) {
        const uncollected = BigInt(s.shareMinor) - BigInt(s.settledMinor);
        if (uncollected > 0n) {
          const contact = await ContactModel.findById(s.contactId);
          if (contact) {
            contact.netBalanceMinor = (BigInt(contact.netBalanceMinor) + uncollected).toString();
            contact.revision += 1;
            await contact.save();
          }
        }
      }
    }

    tx.deletedAt = null;
    tx.revision += 1;
    await tx.save();

    await RevisionLogModel.create({
      workspaceId: tx.workspaceId,
      ownerId: req.userId,
      entityType: 'transaction',
      entityId: String(tx._id),
      action: 'restore',
      revision: tx.revision,
      source: 'web',
    });

    await recordSyncChange({
      workspaceId: tx.workspaceId,
      ownerId: req.userId,
      entityType: 'transaction',
      entityId: String(tx._id),
      operation: 'upsert',
      revision: tx.revision,
      payload: serializeSyncTransaction(tx.toObject()),
    });

    return sendSuccess(req, res, serializeTx(tx.toObject()));
  });

  // GET /api/v1/transactions/history/revisions?workspaceId=...
  router.get('/history/revisions', async (req: AuthenticatedRequest, res: Response) => {
    const workspaceId = String(req.query.workspaceId || '').trim();
    const ws = await WorkspaceModel.findOne({ _id: workspaceId, ownerId: req.userId });
    if (!ws) return sendError(req, res, 404, 'NOT_FOUND', 'Workspace not found');

    const logs = await RevisionLogModel.find({ workspaceId: ws._id, ownerId: req.userId })
      .sort({ createdAt: -1 })
      .limit(100);
    return sendSuccess(req, res, {
      revisions: logs.map((l) => ({
        id: String(l._id),
        entityType: l.entityType,
        entityId: l.entityId,
        action: l.action,
        revision: l.revision,
        source: l.source,
        reason: l.reason,
        createdAt: l.createdAt,
      })),
    });
  });

  return router;
}
