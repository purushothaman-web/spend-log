import { Router, Response } from 'express';
import { z } from 'zod';
import { ACCOUNT_TYPES } from '@spendlog/contracts';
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
import { RevisionLogModel } from '../../models/v1/LedgerExtras';
import {
  recordSyncChange,
  serializeSyncAccount,
  serializeSyncTransaction,
} from '../../services/syncEvents';

const minorStr = z.string().regex(/^-?\d+$/, 'Must be integer minor units string');
const positiveMinorStr = z.string().regex(/^\d+$/).refine((v) => BigInt(v) > 0n, 'Must be positive');

export async function computeAccountBalanceMinor(accountId: string, openingMinor: string): Promise<bigint> {
  const txs = await LedgerTransactionModel.find({
    $or: [{ accountId }, { targetAccountId: accountId }],
    deletedAt: null,
  }).select('accountId targetAccountId kind amountMinor');

  let balance = BigInt(openingMinor);
  for (const tx of txs) {
    const amt = BigInt(tx.amountMinor);
    const isSource = String(tx.accountId) === accountId;
    const isTarget = tx.targetAccountId && String(tx.targetAccountId) === accountId;

    if (tx.kind === 'transfer' || tx.kind === 'repayment') {
      if (isSource) balance -= amt;
      if (isTarget) balance += amt;
    } else if (tx.kind === 'income' || tx.kind === 'refund' || tx.kind === 'reimbursement' || tx.kind === 'borrow') {
      if (isSource) balance += amt;
    } else if (tx.kind === 'adjustment') {
      if (isSource) balance += amt;
    } else {
      // expense, split, lend
      if (isSource) balance -= amt;
    }
  }
  return balance;
}

export function createV1AccountsRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  // GET /api/v1/accounts?workspaceId=...
  router.get('/', async (req: AuthenticatedRequest, res: Response) => {
    const workspaceId = String(req.query.workspaceId || '').trim();
    if (!workspaceId) {
      return sendError(req, res, 400, 'VALIDATION_ERROR', 'workspaceId query parameter is required');
    }
    const ws = await WorkspaceModel.findOne({ _id: workspaceId, ownerId: req.userId });
    if (!ws) {
      return sendError(req, res, 404, 'NOT_FOUND', 'Workspace not found');
    }

    const accounts = await FinancialAccountModel.find({ workspaceId: ws._id, ownerId: req.userId }).sort({
      archivedAt: 1,
      createdAt: 1,
    });

    const enriched = await Promise.all(
      accounts.map(async (acc) => {
        const current = await computeAccountBalanceMinor(String(acc._id), acc.openingBalanceMinor);
        return {
          id: String(acc._id),
          workspaceId: String(acc.workspaceId),
          type: acc.type,
          label: acc.label,
          currency: acc.currency,
          openingBalanceMinor: acc.openingBalanceMinor,
          openingDate: acc.openingDate,
          currentBalanceMinor: current.toString(),
          archivedAt: acc.archivedAt ? acc.archivedAt.toISOString() : null,
          revision: acc.revision,
        };
      })
    );

    return sendSuccess(req, res, { accounts: enriched, currency: ws.currency });
  });

  // POST /api/v1/accounts
  const createSchema = z.object({
    workspaceId: z.string().min(1),
    type: z.enum(ACCOUNT_TYPES),
    label: z.string().trim().min(1).max(60),
    openingBalanceMinor: minorStr.default('0'),
    openingDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  });

  router.post('/', async (req: AuthenticatedRequest, res: Response) => {
    const parsed = createSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(req, res, 400, 'VALIDATION_ERROR', 'Invalid account fields');
    }
    const ws = await WorkspaceModel.findOne({ _id: parsed.data.workspaceId, ownerId: req.userId });
    if (!ws) {
      return sendError(req, res, 404, 'NOT_FOUND', 'Workspace not found');
    }

    const acc = await FinancialAccountModel.create({
      workspaceId: ws._id,
      ownerId: req.userId,
      type: parsed.data.type,
      label: parsed.data.label,
      currency: ws.currency,
      openingBalanceMinor: parsed.data.openingBalanceMinor,
      openingDate: parsed.data.openingDate,
      revision: 1,
    });

    await RevisionLogModel.create({
      workspaceId: ws._id,
      ownerId: req.userId,
      entityType: 'account',
      entityId: String(acc._id),
      action: 'create',
      revision: 1,
      afterSnapshot: { label: acc.label, type: acc.type, openingBalanceMinor: acc.openingBalanceMinor },
      source: 'web',
    });

    await recordSyncChange({
      workspaceId: ws._id,
      ownerId: req.userId,
      entityType: 'account',
      entityId: String(acc._id),
      operation: 'upsert',
      revision: 1,
      payload: serializeSyncAccount(acc.toObject()),
    });

    return sendSuccess(
      req,
      res,
      {
        account: {
          id: String(acc._id),
          workspaceId: String(acc.workspaceId),
          type: acc.type,
          label: acc.label,
          currency: acc.currency,
          openingBalanceMinor: acc.openingBalanceMinor,
          openingDate: acc.openingDate,
          currentBalanceMinor: acc.openingBalanceMinor,
          archivedAt: null,
          revision: acc.revision,
        },
      },
      201
    );
  });

  // PATCH /api/v1/accounts/:id
  const updateSchema = z.object({
    label: z.string().trim().min(1).max(60).optional(),
    openingBalanceMinor: minorStr.optional(),
    archived: z.boolean().optional(),
    expectedRevision: z.number().int().positive(),
  });

  router.patch('/:id', async (req: AuthenticatedRequest, res: Response) => {
    const parsed = updateSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(req, res, 400, 'VALIDATION_ERROR', 'Invalid account update');
    }
    const acc = await FinancialAccountModel.findOne({ _id: req.params.id, ownerId: req.userId });
    if (!acc) {
      return sendError(req, res, 404, 'NOT_FOUND', 'Account not found');
    }
    if (acc.revision !== parsed.data.expectedRevision) {
      return sendError(req, res, 409, 'REVISION_CONFLICT', 'Account changed on another device', {
        currentRevision: acc.revision,
      });
    }

    if (parsed.data.label !== undefined) acc.label = parsed.data.label;
    if (parsed.data.openingBalanceMinor !== undefined) acc.openingBalanceMinor = parsed.data.openingBalanceMinor;
    if (parsed.data.archived !== undefined) {
      acc.archivedAt = parsed.data.archived ? new Date() : null;
    }
    acc.revision += 1;
    await acc.save();

    await recordSyncChange({
      workspaceId: acc.workspaceId,
      ownerId: req.userId,
      entityType: 'account',
      entityId: String(acc._id),
      operation: 'upsert',
      revision: acc.revision,
      payload: serializeSyncAccount(acc.toObject()),
    });

    const current = await computeAccountBalanceMinor(String(acc._id), acc.openingBalanceMinor);
    return sendSuccess(req, res, {
      account: {
        id: String(acc._id),
        workspaceId: String(acc.workspaceId),
        type: acc.type,
        label: acc.label,
        currency: acc.currency,
        openingBalanceMinor: acc.openingBalanceMinor,
        openingDate: acc.openingDate,
        currentBalanceMinor: current.toString(),
        archivedAt: acc.archivedAt ? acc.archivedAt.toISOString() : null,
        revision: acc.revision,
      },
    });
  });

  // POST /api/v1/accounts/:id/reconcile (preview or confirm explicit balance adjustment)
  const reconcileSchema = z.object({
    statementBalanceMinor: minorStr,
    occurredOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    reason: z.string().trim().min(1).max(200),
    confirm: z.boolean().default(false),
  });

  router.post('/:id/reconcile', async (req: AuthenticatedRequest, res: Response) => {
    const parsed = reconcileSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(req, res, 400, 'VALIDATION_ERROR', 'Valid statement balance, date, and reason required');
    }
    const acc = await FinancialAccountModel.findOne({ _id: req.params.id, ownerId: req.userId });
    if (!acc) {
      return sendError(req, res, 404, 'NOT_FOUND', 'Account not found');
    }
    if (acc.archivedAt) {
      return sendError(req, res, 422, 'RULE_VIOLATION', 'Cannot reconcile an archived account');
    }

    const current = await computeAccountBalanceMinor(String(acc._id), acc.openingBalanceMinor);
    const target = BigInt(parsed.data.statementBalanceMinor);
    const diffMinor = target - current;

    if (!parsed.data.confirm || diffMinor === 0n) {
      return sendSuccess(req, res, {
        currentBalanceMinor: current.toString(),
        statementBalanceMinor: target.toString(),
        differenceMinor: diffMinor.toString(),
        adjusted: false,
      });
    }

    // Record explicit adjustment transaction (never disguised as ordinary income)
    const tx = await LedgerTransactionModel.create({
      workspaceId: acc.workspaceId,
      ownerId: req.userId,
      accountId: acc._id,
      kind: 'adjustment',
      amountMinor: diffMinor.toString(),
      currency: acc.currency,
      occurredOn: parsed.data.occurredOn,
      merchant: 'Balance reconciliation',
      categoryId: 'adjustment',
      method: 'other',
      notes: parsed.data.reason,
      revision: 1,
    });

    await RevisionLogModel.create({
      workspaceId: acc.workspaceId,
      ownerId: req.userId,
      entityType: 'transaction',
      entityId: String(tx._id),
      action: 'adjust',
      revision: 1,
      afterSnapshot: { differenceMinor: diffMinor.toString(), reason: parsed.data.reason },
      source: 'web',
      reason: parsed.data.reason,
    });

    await recordSyncChange({
      workspaceId: acc.workspaceId,
      ownerId: req.userId,
      entityType: 'transaction',
      entityId: String(tx._id),
      operation: 'upsert',
      revision: 1,
      payload: serializeSyncTransaction(tx.toObject()),
    });

    return sendSuccess(req, res, {
      currentBalanceMinor: target.toString(),
      statementBalanceMinor: target.toString(),
      differenceMinor: diffMinor.toString(),
      adjusted: true,
      adjustmentTransactionId: String(tx._id),
    });
  });

  // Unused helper reference guard
  void positiveMinorStr;

  return router;
}
