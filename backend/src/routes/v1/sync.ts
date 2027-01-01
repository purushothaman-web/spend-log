import { Router, Response } from 'express';
import crypto from 'node:crypto';
import { z } from 'zod';
import { ACCOUNT_TYPES, PAYMENT_METHODS, TRANSACTION_KINDS } from '@spendlog/contracts';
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
import { BudgetModel, GoalModel } from '../../models/v1/PlanningModels';
import { SyncChangeModel, SyncOpReceiptModel } from '../../models/v1/SyncModels';
import { isDayInClosedCycle } from './transactions';
import {
  recordSyncChange,
  serializeSyncAccount,
  serializeSyncBudget,
  serializeSyncGoal,
  serializeSyncTransaction,
} from '../../services/syncEvents';

const positiveMinorStr = z
  .string()
  .regex(/^\d+$/, 'Amount must be positive integer minor units')
  .refine((v) => BigInt(v) > 0n, 'Amount must be positive');

const signedMinorStr = z.string().regex(/^-?\d+$/, 'Opening balance must be integer minor units');
const isoDateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD');

const txCreatePayloadSchema = z.object({
  accountId: z.string().min(1),
  targetAccountId: z.string().min(1).nullable().optional(),
  kind: z.enum(TRANSACTION_KINDS),
  amountMinor: signedMinorStr,
  occurredOn: isoDateStr,
  merchant: z.string().trim().min(1).max(120),
  categoryId: z.string().trim().min(1).max(60),
  method: z.enum(PAYMENT_METHODS).default('other'),
  notes: z.string().max(500).optional(),
  tags: z.array(z.string().trim().max(30)).max(15).optional(),
}).refine(({ kind, amountMinor }) =>
  /^-?\d+$/.test(amountMinor) && (kind === 'adjustment' ? BigInt(amountMinor) !== 0n : BigInt(amountMinor) > 0n),
  { path: ['amountMinor'], message: 'Only adjustments may be negative. Zero is invalid.' }
);

const txUpdatePayloadSchema = z.object({
  merchant: z.string().trim().min(1).max(120).optional(),
  categoryId: z.string().trim().min(1).max(60).optional(),
  amountMinor: positiveMinorStr.optional(),
  occurredOn: isoDateStr.optional(),
  method: z.enum(PAYMENT_METHODS).optional(),
  notes: z.string().max(500).optional(),
  tags: z.array(z.string().trim().max(30)).max(15).optional(),
});

const accountCreatePayloadSchema = z.object({
  type: z.enum(ACCOUNT_TYPES).default('bank'),
  label: z.string().trim().min(1).max(60),
  openingBalanceMinor: signedMinorStr.default('0'),
  openingDate: isoDateStr,
});

const accountUpdatePayloadSchema = z.object({
  label: z.string().trim().min(1).max(60).optional(),
  openingBalanceMinor: signedMinorStr.optional(),
  archived: z.boolean().optional(),
});

const budgetCreatePayloadSchema = z.object({
  cycleKey: z.string().trim().min(1).max(40),
  cycleType: z.enum(['weekly', 'monthly', 'category', 'custom']).default('monthly'),
  categoryId: z.string().trim().min(1).max(60),
  limitMinor: positiveMinorStr,
  rolloverEnabled: z.boolean().default(false),
  rolloverMinor: signedMinorStr.default('0'),
});

const budgetUpdatePayloadSchema = z.object({
  limitMinor: positiveMinorStr.optional(),
  rolloverEnabled: z.boolean().optional(),
  rolloverMinor: signedMinorStr.optional(),
});

const goalCreatePayloadSchema = z.object({
  name: z.string().trim().min(1).max(80),
  priority: z.number().int().min(1).max(10).default(1),
  targetMinor: positiveMinorStr,
  deadlineOn: isoDateStr,
  isEmergencyFund: z.boolean().default(false),
  protectedReserve: z.boolean().default(true),
});

const goalUpdatePayloadSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  priority: z.number().int().min(1).max(10).optional(),
  targetMinor: positiveMinorStr.optional(),
  deadlineOn: isoDateStr.optional(),
  protectedReserve: z.boolean().optional(),
});

const goalContributePayloadSchema = z.object({
  amountMinor: positiveMinorStr,
  occurredOn: isoDateStr,
  note: z.string().max(150).optional(),
});

function hashOp(op: { entityId: string; kind: string; baseRevision: number; payload: unknown }): string {
  return crypto
    .createHash('sha256')
    .update(JSON.stringify({ entityId: op.entityId, kind: op.kind, baseRevision: op.baseRevision, payload: op.payload }))
    .digest('hex');
}

export function createV1SyncRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  // GET /api/v1/sync/bootstrap?workspaceId=...
  router.get('/bootstrap', async (req: AuthenticatedRequest, res: Response) => {
    const workspaceId = String(req.query.workspaceId || '').trim();
    const ws = await WorkspaceModel.findOne({ _id: workspaceId, ownerId: req.userId });
    if (!ws) return sendError(req, res, 404, 'NOT_FOUND', 'Workspace not found');

    const [accounts, transactions, budgets, goals, lastChange] = await Promise.all([
      FinancialAccountModel.find({ workspaceId: ws._id, ownerId: req.userId }),
      LedgerTransactionModel.find({ workspaceId: ws._id, ownerId: req.userId }),
      BudgetModel.find({ workspaceId: ws._id, ownerId: req.userId }),
      GoalModel.find({ workspaceId: ws._id, ownerId: req.userId }),
      SyncChangeModel.findOne({ workspaceId: ws._id }).sort({ seq: -1 }).select('seq'),
    ]);

    const watermarkSeq = Math.max(ws.syncSeq ?? 0, lastChange?.seq ?? 0);

    return sendSuccess(req, res, {
      workspace: {
        id: String(ws._id),
        name: ws.name,
        currency: ws.currency,
        timezone: ws.timezone,
        cycleType: ws.cycleType,
        cycleAnchorDay: ws.cycleAnchorDay,
        persona: ws.persona,
        revision: ws.revision,
      },
      accounts: accounts.map((a) => serializeSyncAccount(a.toObject())),
      transactions: transactions.map((t) => serializeSyncTransaction(t.toObject())),
      budgets: budgets.map((b) => serializeSyncBudget(b.toObject())),
      goals: goals.map((g) => serializeSyncGoal(g.toObject())),
      watermarkSeq,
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
          kind: z.enum([
            'transaction.create',
            'transaction.update',
            'transaction.delete',
            'account.create',
            'account.update',
            'account.archive',
            'budget.create',
            'budget.update',
            'budget.delete',
            'goal.create',
            'goal.update',
            'goal.contribute',
          ]),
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

    const recordReceiptAndResult = async (
      operationId: string,
      entityId: string,
      status: 'accepted' | 'rejected' | 'conflict',
      revision: number,
      payloadHash: string,
      reason?: string
    ) => {
      if (status === 'accepted') {
        await SyncOpReceiptModel.create({
          workspaceId: ws._id,
          operationId,
          status,
          revision,
          entityId,
          payloadHash,
        });
      }
      results.push(reason ? { operationId, entityId, status, revision, reason } : { operationId, entityId, status, revision });
    };

    for (const op of parsed.data.operations) {
      const opHash = hashOp(op);
      const existingReceipt = await SyncOpReceiptModel.findOne({
        workspaceId: ws._id,
        operationId: op.operationId,
      });
      if (existingReceipt) {
        if (existingReceipt.payloadHash && existingReceipt.payloadHash !== opHash) {
          results.push({
            operationId: op.operationId,
            entityId: op.entityId,
            status: 'rejected',
            revision: 0,
            reason: 'Operation ID reused with different payload',
          });
          continue;
        }
        results.push({
          operationId: op.operationId,
          entityId: existingReceipt.entityId,
          status: existingReceipt.status,
          revision: existingReceipt.revision,
        });
        continue;
      }

      if (op.kind === 'transaction.create') {
        const p = txCreatePayloadSchema.safeParse(op.payload);
        if (!p.success) {
          await recordReceiptAndResult(op.operationId, op.entityId, 'rejected', 0, opHash, 'Invalid transaction payload');
          continue;
        }
        if (await isDayInClosedCycle(ws._id, p.data.occurredOn)) {
          await recordReceiptAndResult(op.operationId, op.entityId, 'rejected', 0, opHash, 'Cycle is closed for this date');
          continue;
        }
        const acc = await FinancialAccountModel.findOne({
          _id: p.data.accountId,
          workspaceId: ws._id,
          ownerId: req.userId,
        });
        if (!acc) {
          await recordReceiptAndResult(op.operationId, op.entityId, 'rejected', 0, opHash, 'Invalid account');
          continue;
        }
        let targetAccountId: string | null = null;
        if (p.data.kind === 'transfer') {
          if (!p.data.targetAccountId || p.data.targetAccountId === p.data.accountId) {
            await recordReceiptAndResult(op.operationId, op.entityId, 'rejected', 0, opHash, 'Transfer requires distinct targetAccountId');
            continue;
          }
          const targetAcc = await FinancialAccountModel.findOne({
            _id: p.data.targetAccountId,
            workspaceId: ws._id,
            ownerId: req.userId,
          });
          if (!targetAcc) {
            await recordReceiptAndResult(op.operationId, op.entityId, 'rejected', 0, opHash, 'Target account not found');
            continue;
          }
          targetAccountId = String(targetAcc._id);
        }

        const tx = await LedgerTransactionModel.create({
          workspaceId: ws._id,
          ownerId: req.userId,
          accountId: acc._id,
          targetAccountId,
          kind: p.data.kind,
          amountMinor: p.data.amountMinor,
          currency: ws.currency,
          occurredOn: p.data.occurredOn,
          merchant: p.data.merchant,
          categoryId: p.data.categoryId,
          method: p.data.method,
          notes: p.data.notes ?? '',
          tags: p.data.tags ?? [],
          revision: 1,
          commandId: op.operationId,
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
        await recordReceiptAndResult(op.operationId, String(tx._id), 'accepted', 1, opHash);
      } else if (op.kind === 'transaction.update') {
        const p = txUpdatePayloadSchema.safeParse(op.payload);
        if (!p.success) {
          await recordReceiptAndResult(op.operationId, op.entityId, 'rejected', 0, opHash, 'Invalid transaction update');
          continue;
        }
        const tx = await LedgerTransactionModel.findOne({ _id: op.entityId, workspaceId: ws._id, ownerId: req.userId });
        if (!tx || tx.deletedAt) {
          await recordReceiptAndResult(op.operationId, op.entityId, 'conflict', tx?.revision ?? 0, opHash, 'Missing or deleted');
          continue;
        }
        if (tx.revision !== op.baseRevision) {
          await recordReceiptAndResult(op.operationId, op.entityId, 'conflict', tx.revision, opHash, 'Revision mismatch');
          continue;
        }
        const checkDate = p.data.occurredOn ?? tx.occurredOn;
        if ((await isDayInClosedCycle(ws._id, tx.occurredOn)) || (await isDayInClosedCycle(ws._id, checkDate))) {
          await recordReceiptAndResult(op.operationId, op.entityId, 'rejected', tx.revision, opHash, 'Cycle is closed');
          continue;
        }
        if (p.data.merchant !== undefined) tx.merchant = p.data.merchant;
        if (p.data.categoryId !== undefined) tx.categoryId = p.data.categoryId;
        if (p.data.amountMinor !== undefined) tx.amountMinor = p.data.amountMinor;
        if (p.data.occurredOn !== undefined) tx.occurredOn = p.data.occurredOn;
        if (p.data.method !== undefined) tx.method = p.data.method;
        if (p.data.notes !== undefined) tx.notes = p.data.notes;
        if (p.data.tags !== undefined) tx.tags = p.data.tags;
        tx.revision += 1;
        await tx.save();

        await recordSyncChange({
          workspaceId: ws._id,
          ownerId: req.userId,
          entityType: 'transaction',
          entityId: String(tx._id),
          operation: 'upsert',
          revision: tx.revision,
          payload: serializeSyncTransaction(tx.toObject()),
        });
        await recordReceiptAndResult(op.operationId, String(tx._id), 'accepted', tx.revision, opHash);
      } else if (op.kind === 'transaction.delete') {
        const tx = await LedgerTransactionModel.findOne({ _id: op.entityId, workspaceId: ws._id, ownerId: req.userId });
        if (!tx || tx.deletedAt) {
          await recordReceiptAndResult(op.operationId, op.entityId, 'conflict', tx?.revision ?? 0, opHash, 'Missing or already deleted');
          continue;
        }
        if (tx.revision !== op.baseRevision) {
          await recordReceiptAndResult(op.operationId, op.entityId, 'conflict', tx.revision, opHash, 'Revision mismatch');
          continue;
        }
        if (await isDayInClosedCycle(ws._id, tx.occurredOn)) {
          await recordReceiptAndResult(op.operationId, op.entityId, 'rejected', tx.revision, opHash, 'Cycle is closed');
          continue;
        }
        tx.deletedAt = new Date();
        tx.revision += 1;
        await tx.save();

        await recordSyncChange({
          workspaceId: ws._id,
          ownerId: req.userId,
          entityType: 'transaction',
          entityId: String(tx._id),
          operation: 'tombstone',
          revision: tx.revision,
          payload: { id: String(tx._id), deletedAt: tx.deletedAt.toISOString(), revision: tx.revision },
        });
        await recordReceiptAndResult(op.operationId, String(tx._id), 'accepted', tx.revision, opHash);
      } else if (op.kind === 'account.create') {
        const p = accountCreatePayloadSchema.safeParse(op.payload);
        if (!p.success) {
          await recordReceiptAndResult(op.operationId, op.entityId, 'rejected', 0, opHash, 'Invalid account payload');
          continue;
        }
        const acc = await FinancialAccountModel.create({
          workspaceId: ws._id,
          ownerId: req.userId,
          type: p.data.type,
          label: p.data.label,
          currency: ws.currency,
          openingBalanceMinor: p.data.openingBalanceMinor,
          openingDate: p.data.openingDate,
          revision: 1,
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
        await recordReceiptAndResult(op.operationId, String(acc._id), 'accepted', 1, opHash);
      } else if (op.kind === 'account.update' || op.kind === 'account.archive') {
        const p = accountUpdatePayloadSchema.safeParse(op.payload);
        if (!p.success) {
          await recordReceiptAndResult(op.operationId, op.entityId, 'rejected', 0, opHash, 'Invalid account update');
          continue;
        }
        const acc = await FinancialAccountModel.findOne({ _id: op.entityId, workspaceId: ws._id, ownerId: req.userId });
        if (!acc) {
          await recordReceiptAndResult(op.operationId, op.entityId, 'conflict', 0, opHash, 'Account not found');
          continue;
        }
        if (acc.revision !== op.baseRevision) {
          await recordReceiptAndResult(op.operationId, op.entityId, 'conflict', acc.revision, opHash, 'Revision mismatch');
          continue;
        }
        if (p.data.label !== undefined) acc.label = p.data.label;
        if (p.data.openingBalanceMinor !== undefined) acc.openingBalanceMinor = p.data.openingBalanceMinor;
        if (op.kind === 'account.archive') acc.archivedAt = new Date();
        else if (p.data.archived !== undefined) acc.archivedAt = p.data.archived ? new Date() : null;
        acc.revision += 1;
        await acc.save();

        await recordSyncChange({
          workspaceId: ws._id,
          ownerId: req.userId,
          entityType: 'account',
          entityId: String(acc._id),
          operation: 'upsert',
          revision: acc.revision,
          payload: serializeSyncAccount(acc.toObject()),
        });
        await recordReceiptAndResult(op.operationId, String(acc._id), 'accepted', acc.revision, opHash);
      } else if (op.kind === 'budget.create') {
        const p = budgetCreatePayloadSchema.safeParse(op.payload);
        if (!p.success) {
          await recordReceiptAndResult(op.operationId, op.entityId, 'rejected', 0, opHash, 'Invalid budget payload');
          continue;
        }
        const budget = await BudgetModel.findOneAndUpdate(
          {
            workspaceId: ws._id,
            ownerId: req.userId,
            cycleKey: p.data.cycleKey,
            categoryId: p.data.categoryId,
          },
          {
            $set: {
              cycleType: p.data.cycleType,
              limitMinor: p.data.limitMinor,
              rolloverEnabled: p.data.rolloverEnabled,
              rolloverMinor: p.data.rolloverMinor,
            },
            $inc: { revision: 1 },
          },
          { upsert: true, new: true }
        );
        await recordSyncChange({
          workspaceId: ws._id,
          ownerId: req.userId,
          entityType: 'budget',
          entityId: String(budget._id),
          operation: 'upsert',
          revision: budget.revision ?? 1,
          payload: serializeSyncBudget(budget.toObject()),
        });
        await recordReceiptAndResult(op.operationId, String(budget._id), 'accepted', budget.revision ?? 1, opHash);
      } else if (op.kind === 'budget.update') {
        const p = budgetUpdatePayloadSchema.safeParse(op.payload);
        if (!p.success) {
          await recordReceiptAndResult(op.operationId, op.entityId, 'rejected', 0, opHash, 'Invalid budget update');
          continue;
        }
        const budget = await BudgetModel.findOne({ _id: op.entityId, workspaceId: ws._id, ownerId: req.userId });
        if (!budget) {
          await recordReceiptAndResult(op.operationId, op.entityId, 'conflict', 0, opHash, 'Budget not found');
          continue;
        }
        if ((budget.revision ?? 1) !== op.baseRevision) {
          await recordReceiptAndResult(op.operationId, op.entityId, 'conflict', budget.revision ?? 1, opHash, 'Revision mismatch');
          continue;
        }
        if (p.data.limitMinor !== undefined) budget.limitMinor = p.data.limitMinor;
        if (p.data.rolloverEnabled !== undefined) budget.rolloverEnabled = p.data.rolloverEnabled;
        if (p.data.rolloverMinor !== undefined) budget.rolloverMinor = p.data.rolloverMinor;
        budget.revision = (budget.revision ?? 1) + 1;
        await budget.save();

        await recordSyncChange({
          workspaceId: ws._id,
          ownerId: req.userId,
          entityType: 'budget',
          entityId: String(budget._id),
          operation: 'upsert',
          revision: budget.revision,
          payload: serializeSyncBudget(budget.toObject()),
        });
        await recordReceiptAndResult(op.operationId, String(budget._id), 'accepted', budget.revision, opHash);
      } else if (op.kind === 'budget.delete') {
        const budget = await BudgetModel.findOne({ _id: op.entityId, workspaceId: ws._id, ownerId: req.userId });
        if (!budget) {
          await recordReceiptAndResult(op.operationId, op.entityId, 'conflict', 0, opHash, 'Budget not found');
          continue;
        }
        if ((budget.revision ?? 1) !== op.baseRevision) {
          await recordReceiptAndResult(op.operationId, op.entityId, 'conflict', budget.revision ?? 1, opHash, 'Revision mismatch');
          continue;
        }
        const nextRev = (budget.revision ?? 1) + 1;
        await BudgetModel.deleteOne({ _id: budget._id });
        await recordSyncChange({
          workspaceId: ws._id,
          ownerId: req.userId,
          entityType: 'budget',
          entityId: String(budget._id),
          operation: 'tombstone',
          revision: nextRev,
          payload: { id: String(budget._id), revision: nextRev },
        });
        await recordReceiptAndResult(op.operationId, String(budget._id), 'accepted', nextRev, opHash);
      } else if (op.kind === 'goal.create') {
        const p = goalCreatePayloadSchema.safeParse(op.payload);
        if (!p.success) {
          await recordReceiptAndResult(op.operationId, op.entityId, 'rejected', 0, opHash, 'Invalid goal payload');
          continue;
        }
        const goal = await GoalModel.create({
          ...p.data,
          workspaceId: ws._id,
          ownerId: req.userId,
          revision: 1,
        });
        await recordSyncChange({
          workspaceId: ws._id,
          ownerId: req.userId,
          entityType: 'goal',
          entityId: String(goal._id),
          operation: 'upsert',
          revision: 1,
          payload: serializeSyncGoal(goal.toObject()),
        });
        await recordReceiptAndResult(op.operationId, String(goal._id), 'accepted', 1, opHash);
      } else if (op.kind === 'goal.update') {
        const p = goalUpdatePayloadSchema.safeParse(op.payload);
        if (!p.success) {
          await recordReceiptAndResult(op.operationId, op.entityId, 'rejected', 0, opHash, 'Invalid goal update');
          continue;
        }
        const goal = await GoalModel.findOne({ _id: op.entityId, workspaceId: ws._id, ownerId: req.userId });
        if (!goal) {
          await recordReceiptAndResult(op.operationId, op.entityId, 'conflict', 0, opHash, 'Goal not found');
          continue;
        }
        if ((goal.revision ?? 1) !== op.baseRevision) {
          await recordReceiptAndResult(op.operationId, op.entityId, 'conflict', goal.revision ?? 1, opHash, 'Revision mismatch');
          continue;
        }
        if (p.data.name !== undefined) goal.name = p.data.name;
        if (p.data.priority !== undefined) goal.priority = p.data.priority;
        if (p.data.targetMinor !== undefined) goal.targetMinor = p.data.targetMinor;
        if (p.data.deadlineOn !== undefined) goal.deadlineOn = p.data.deadlineOn;
        if (p.data.protectedReserve !== undefined) goal.protectedReserve = p.data.protectedReserve;
        goal.revision = (goal.revision ?? 1) + 1;
        await goal.save();

        await recordSyncChange({
          workspaceId: ws._id,
          ownerId: req.userId,
          entityType: 'goal',
          entityId: String(goal._id),
          operation: 'upsert',
          revision: goal.revision,
          payload: serializeSyncGoal(goal.toObject()),
        });
        await recordReceiptAndResult(op.operationId, String(goal._id), 'accepted', goal.revision, opHash);
      } else if (op.kind === 'goal.contribute') {
        const p = goalContributePayloadSchema.safeParse(op.payload);
        if (!p.success) {
          await recordReceiptAndResult(op.operationId, op.entityId, 'rejected', 0, opHash, 'Invalid goal contribution');
          continue;
        }
        const goal = await GoalModel.findOne({ _id: op.entityId, workspaceId: ws._id, ownerId: req.userId });
        if (!goal) {
          await recordReceiptAndResult(op.operationId, op.entityId, 'conflict', 0, opHash, 'Goal not found');
          continue;
        }
        if ((goal.revision ?? 1) !== op.baseRevision) {
          await recordReceiptAndResult(op.operationId, op.entityId, 'conflict', goal.revision ?? 1, opHash, 'Revision mismatch');
          continue;
        }
        goal.currentMinor = (BigInt(goal.currentMinor) + BigInt(p.data.amountMinor)).toString();
        goal.contributions.push({
          amountMinor: p.data.amountMinor,
          occurredOn: p.data.occurredOn,
          note: p.data.note ?? '',
        });
        goal.revision = (goal.revision ?? 1) + 1;
        await goal.save();

        await recordSyncChange({
          workspaceId: ws._id,
          ownerId: req.userId,
          entityType: 'goal',
          entityId: String(goal._id),
          operation: 'upsert',
          revision: goal.revision,
          payload: serializeSyncGoal(goal.toObject()),
        });
        await recordReceiptAndResult(op.operationId, String(goal._id), 'accepted', goal.revision, opHash);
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

    const [oldestChange, newestChange] = await Promise.all([
      SyncChangeModel.findOne({ workspaceId: ws._id }).sort({ seq: 1 }).select('seq'),
      SyncChangeModel.findOne({ workspaceId: ws._id }).sort({ seq: -1 }).select('seq'),
    ]);
    const currentWatermark = Math.max(ws.syncSeq ?? 0, newestChange?.seq ?? 0);

    if (sinceSeq > currentWatermark) {
      return sendError(req, res, 410 as number, 'VALIDATION_ERROR', 'Expired or invalid sync cursor; run bootstrap');
    }
    if (sinceSeq > 0 && oldestChange && oldestChange.seq > sinceSeq + 1) {
      return sendError(req, res, 410 as number, 'VALIDATION_ERROR', 'Sync cursor older than retention window; run bootstrap');
    }

    const changes = await SyncChangeModel.find({
      workspaceId: ws._id,
      seq: { $gt: sinceSeq },
    })
      .sort({ seq: 1 })
      .limit(101);

    const hasMore = changes.length > 100;
    const page = hasMore ? changes.slice(0, 100) : changes;
    const nextSeqVal = page.length ? page[page.length - 1].seq : sinceSeq;

    return sendSuccess(req, res, {
      changes: page.map((c) => ({
        seq: c.seq,
        entityType: c.entityType,
        entityId: c.entityId,
        operation: c.operation,
        revision: c.revision,
        payload: c.payload,
      })),
      nextSeq: nextSeqVal,
      hasMore,
    });
  });

  return router;
}
