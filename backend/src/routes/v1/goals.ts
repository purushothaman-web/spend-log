import { Router, Response } from 'express';
import { z } from 'zod';
import {
  requiredGoalContributionPerCycle,
  emergencyCoverageMonths,
} from '@spendlog/finance';
import {
  AuthenticatedRequest,
  requireAuth,
  sendError,
  sendSuccess,
} from '../../middleware/v1Auth';
import { WorkspaceModel } from '../../models/v1';
import { GoalModel } from '../../models/v1/PlanningModels';
import { recordSyncChange, serializeSyncGoal } from '../../services/syncEvents';

export function createV1GoalsRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  // GET /api/v1/goals?workspaceId=...
  router.get('/', async (req: AuthenticatedRequest, res: Response) => {
    const workspaceId = String(req.query.workspaceId || '').trim();
    const ws = await WorkspaceModel.findOne({ _id: workspaceId, ownerId: req.userId });
    if (!ws) return sendError(req, res, 404, 'NOT_FOUND', 'Workspace not found');

    const goals = await GoalModel.find({ workspaceId: ws._id, ownerId: req.userId }).sort({
      priority: 1,
    });

    return sendSuccess(req, res, {
      goals: goals.map((g) => {
        const target = BigInt(g.targetMinor);
        const current = BigInt(g.currentMinor);
        const reqPerCycle = requiredGoalContributionPerCycle(target, current, 6);
        const coverage = g.isEmergencyFund
          ? emergencyCoverageMonths(current, BigInt(g.essentialMonthlyMinor))
          : null;
        return {
          id: String(g._id),
          name: g.name,
          priority: g.priority,
          targetMinor: g.targetMinor,
          currentMinor: g.currentMinor,
          deadlineOn: g.deadlineOn,
          isEmergencyFund: g.isEmergencyFund,
          essentialMonthlyMinor: g.essentialMonthlyMinor,
          protectedReserve: g.protectedReserve,
          requiredPerCycleMinor: reqPerCycle.toString(),
          emergencyCoverageMonths: coverage,
          contributions: g.contributions,
        };
      }),
      currency: ws.currency,
    });
  });

  // POST /api/v1/goals
  router.post('/', async (req: AuthenticatedRequest, res: Response) => {
    const parsed = z
      .object({
        workspaceId: z.string().min(1),
        name: z.string().trim().min(1).max(80),
        priority: z.number().int().min(1).max(10).default(1),
        targetMinor: z.string().regex(/^\d+$/).refine((v) => BigInt(v) > 0n),
        currentMinor: z.string().regex(/^\d+$/).default('0'),
        deadlineOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        isEmergencyFund: z.boolean().default(false),
        essentialMonthlyMinor: z.string().regex(/^\d+$/).default('0'),
        protectedReserve: z.boolean().default(true),
      })
      .safeParse(req.body);
    if (!parsed.success) return sendError(req, res, 400, 'VALIDATION_ERROR', 'Invalid goal payload');
    const ws = await WorkspaceModel.findOne({ _id: parsed.data.workspaceId, ownerId: req.userId });
    if (!ws) return sendError(req, res, 404, 'NOT_FOUND', 'Workspace not found');

    const goal = await GoalModel.create({
      ...parsed.data,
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
    return sendSuccess(req, res, { id: String(goal._id) }, 201);
  });

  // POST /api/v1/goals/:id/contribute (internal earmark; does NOT inflate expense spending)
  router.post('/:id/contribute', async (req: AuthenticatedRequest, res: Response) => {
    const parsed = z
      .object({
        amountMinor: z.string().regex(/^\d+$/).refine((v) => BigInt(v) > 0n),
        occurredOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        note: z.string().max(150).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) return sendError(req, res, 400, 'VALIDATION_ERROR', 'Invalid contribution');

    const goal = await GoalModel.findOne({ _id: req.params.id, ownerId: req.userId });
    if (!goal) return sendError(req, res, 404, 'NOT_FOUND', 'Goal not found');

    goal.currentMinor = (BigInt(goal.currentMinor) + BigInt(parsed.data.amountMinor)).toString();
    goal.contributions.push({
      amountMinor: parsed.data.amountMinor,
      occurredOn: parsed.data.occurredOn,
      note: parsed.data.note ?? '',
    });
    goal.revision = (goal.revision ?? 1) + 1;
    await goal.save();

    await recordSyncChange({
      workspaceId: goal.workspaceId,
      ownerId: req.userId,
      entityType: 'goal',
      entityId: String(goal._id),
      operation: 'upsert',
      revision: goal.revision,
      payload: serializeSyncGoal(goal.toObject()),
    });

    return sendSuccess(req, res, { id: String(goal._id), currentMinor: goal.currentMinor });
  });

  return router;
}
