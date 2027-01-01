import { Router, Response } from 'express';
import { z } from 'zod';
import { evaluateBudgetPace, allocateByPercentages } from '@spendlog/finance';
import {
  AuthenticatedRequest,
  requireAuth,
  sendError,
  sendSuccess,
} from '../../middleware/v1Auth';
import { WorkspaceModel, LedgerTransactionModel } from '../../models/v1';
import {
  BudgetModel,
  AllocationTemplateModel,
  ChallengeModel,
} from '../../models/v1/PlanningModels';
import { recordSyncChange, serializeSyncBudget } from '../../services/syncEvents';

export function createV1BudgetsRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  // GET /api/v1/budgets?workspaceId=...&cycleKey=2027-01
  router.get('/', async (req: AuthenticatedRequest, res: Response) => {
    const workspaceId = String(req.query.workspaceId || '').trim();
    const cycleKey = String(req.query.cycleKey || new Date().toISOString().slice(0, 7));
    const ws = await WorkspaceModel.findOne({ _id: workspaceId, ownerId: req.userId });
    if (!ws) return sendError(req, res, 404, 'NOT_FOUND', 'Workspace not found');

    const budgets = await BudgetModel.find({
      workspaceId: ws._id,
      ownerId: req.userId,
      cycleKey,
    });

    const txs = await LedgerTransactionModel.find({
      workspaceId: ws._id,
      ownerId: req.userId,
      deletedAt: null,
      occurredOn: { $gte: `${cycleKey}-01`, $lte: `${cycleKey}-31` },
      kind: { $in: ['expense', 'split', 'refund'] },
    }).select('categoryId kind amountMinor');

    const spentByCategory = new Map<string, bigint>();
    let totalSpent = 0n;
    for (const tx of txs) {
      const amt = BigInt(tx.amountMinor);
      const signed = tx.kind === 'refund' ? -amt : amt;
      totalSpent += signed;
      spentByCategory.set(tx.categoryId, (spentByCategory.get(tx.categoryId) ?? 0n) + signed);
    }

    const enriched = budgets.map((b) => {
      const spentMinor = b.categoryId === 'all' ? totalSpent : spentByCategory.get(b.categoryId) ?? 0n;
      const evalRes = evaluateBudgetPace({
        limitMinor: BigInt(b.limitMinor),
        rolloverMinor: BigInt(b.rolloverMinor),
        spentMinor: spentMinor < 0n ? 0n : spentMinor,
        elapsedDays: 10,
        totalDays: 30,
      });
      return {
        id: String(b._id),
        cycleKey: b.cycleKey,
        cycleType: b.cycleType,
        categoryId: b.categoryId,
        limitMinor: b.limitMinor,
        rolloverEnabled: b.rolloverEnabled,
        rolloverMinor: b.rolloverMinor,
        spentMinor: (spentMinor < 0n ? 0n : spentMinor).toString(),
        effectiveLimitMinor: evalRes.effectiveLimitMinor.toString(),
        remainingMinor: evalRes.remainingMinor.toString(),
        overrunMinor: evalRes.overrunMinor.toString(),
        dailyPaceMinor: evalRes.dailyPaceMinor.toString(),
        predictedOverrun: evalRes.predictedOverrun,
        exhaustionDayOffset: evalRes.exhaustionDayOffset,
        percentUsed: evalRes.percentUsed,
      };
    });

    return sendSuccess(req, res, { budgets: enriched, currency: ws.currency, cycleKey });
  });

  // POST /api/v1/budgets (upsert per workspace + cycleKey + categoryId)
  router.post('/', async (req: AuthenticatedRequest, res: Response) => {
    const parsed = z
      .object({
        workspaceId: z.string().min(1),
        cycleKey: z.string().min(4).max(20),
        cycleType: z.enum(['weekly', 'monthly', 'category', 'custom']).default('monthly'),
        categoryId: z.string().trim().min(1).default('all'),
        limitMinor: z.string().regex(/^\d+$/).refine((v) => BigInt(v) > 0n),
        rolloverEnabled: z.boolean().default(false),
        rolloverMinor: z.string().regex(/^\d+$/).default('0'),
      })
      .safeParse(req.body);
    if (!parsed.success) return sendError(req, res, 400, 'VALIDATION_ERROR', 'Invalid budget payload');

    const ws = await WorkspaceModel.findOne({ _id: parsed.data.workspaceId, ownerId: req.userId });
    if (!ws) return sendError(req, res, 404, 'NOT_FOUND', 'Workspace not found');

    const budget = await BudgetModel.findOneAndUpdate(
      {
        workspaceId: ws._id,
        ownerId: req.userId,
        cycleKey: parsed.data.cycleKey,
        categoryId: parsed.data.categoryId,
      },
      {
        $set: {
          cycleType: parsed.data.cycleType,
          limitMinor: parsed.data.limitMinor,
          rolloverEnabled: parsed.data.rolloverEnabled,
          rolloverMinor: parsed.data.rolloverMinor,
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

    return sendSuccess(req, res, { id: String(budget._id), limitMinor: budget.limitMinor }, 201);
  });

  // Allocation templates (must sum to 100%)
  router.get('/allocations', async (req: AuthenticatedRequest, res: Response) => {
    const workspaceId = String(req.query.workspaceId || '').trim();
    const ws = await WorkspaceModel.findOne({ _id: workspaceId, ownerId: req.userId });
    if (!ws) return sendError(req, res, 404, 'NOT_FOUND', 'Workspace not found');
    const templates = await AllocationTemplateModel.find({ workspaceId: ws._id, ownerId: req.userId });
    return sendSuccess(req, res, { templates });
  });

  router.post('/allocations', async (req: AuthenticatedRequest, res: Response) => {
    const parsed = z
      .object({
        workspaceId: z.string().min(1),
        name: z.string().trim().min(1).max(80),
        sampleIncomeMinor: z.string().regex(/^\d+$/).default('100000'),
        buckets: z
          .array(
            z.object({
              label: z.string().min(1),
              categoryId: z.string().min(1),
              percentage: z.number().min(0).max(100),
            })
          )
          .min(1),
      })
      .safeParse(req.body);
    if (!parsed.success) return sendError(req, res, 400, 'VALIDATION_ERROR', 'Invalid allocation template');
    const ws = await WorkspaceModel.findOne({ _id: parsed.data.workspaceId, ownerId: req.userId });
    if (!ws) return sendError(req, res, 404, 'NOT_FOUND', 'Workspace not found');

    try {
      const shares = allocateByPercentages(
        BigInt(parsed.data.sampleIncomeMinor),
        parsed.data.buckets.map((b) => b.percentage)
      );
      const tpl = await AllocationTemplateModel.create({
        workspaceId: ws._id,
        ownerId: req.userId,
        name: parsed.data.name,
        buckets: parsed.data.buckets,
      });
      return sendSuccess(
        req,
        res,
        { id: String(tpl._id), previewSharesMinor: shares.map((s) => s.toString()) },
        201
      );
    } catch (err) {
      return sendError(
        req,
        res,
        422,
        'RULE_VIOLATION',
        err instanceof Error ? err.message : 'Allocation percentages must sum to 100'
      );
    }
  });

  // Challenges (J4B)
  router.get('/challenges', async (req: AuthenticatedRequest, res: Response) => {
    const workspaceId = String(req.query.workspaceId || '').trim();
    const ws = await WorkspaceModel.findOne({ _id: workspaceId, ownerId: req.userId });
    if (!ws) return sendError(req, res, 404, 'NOT_FOUND', 'Workspace not found');
    const challenges = await ChallengeModel.find({ workspaceId: ws._id, ownerId: req.userId });
    return sendSuccess(req, res, { challenges });
  });

  router.post('/challenges', async (req: AuthenticatedRequest, res: Response) => {
    const parsed = z
      .object({
        workspaceId: z.string().min(1),
        title: z.string().trim().min(1).max(80),
        targetCategoryId: z.string().min(1),
        maxSpendMinor: z.string().regex(/^\d+$/),
        startOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        endOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      })
      .safeParse(req.body);
    if (!parsed.success) return sendError(req, res, 400, 'VALIDATION_ERROR', 'Invalid challenge');
    const ws = await WorkspaceModel.findOne({ _id: parsed.data.workspaceId, ownerId: req.userId });
    if (!ws) return sendError(req, res, 404, 'NOT_FOUND', 'Workspace not found');

    const ch = await ChallengeModel.create({
      ...parsed.data,
      workspaceId: ws._id,
      ownerId: req.userId,
    });
    return sendSuccess(req, res, { id: String(ch._id) }, 201);
  });

  return router;
}
