import { Router, Response } from 'express';
import { z } from 'zod';
import { monthlyOccurrenceFromAnchor } from '@spendlog/finance';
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
import { ScheduleModel, ScheduleOccurrenceModel } from '../../models/v1/PlanningModels';
import { isDayInClosedCycle } from './transactions';

export function createV1SchedulesRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  // GET /api/v1/schedules?workspaceId=...
  router.get('/', async (req: AuthenticatedRequest, res: Response) => {
    const workspaceId = String(req.query.workspaceId || '').trim();
    const ws = await WorkspaceModel.findOne({ _id: workspaceId, ownerId: req.userId });
    if (!ws) return sendError(req, res, 404, 'NOT_FOUND', 'Workspace not found');

    const [schedules, occurrences] = await Promise.all([
      ScheduleModel.find({ workspaceId: ws._id, ownerId: req.userId }).sort({ anchorDate: 1 }),
      ScheduleOccurrenceModel.find({ workspaceId: ws._id, ownerId: req.userId }),
    ]);

    const items = schedules.map((s) => {
      const nextDates =
        s.cadence === 'monthly'
          ? [0, 1, 2].map((i) => monthlyOccurrenceFromAnchor(s.anchorDate, i))
          : [s.anchorDate];
      const occForSchedule = occurrences.filter((o) => String(o.scheduleId) === String(s._id));
      const priceChanged =
        s.priorAmountMinor && BigInt(s.priorAmountMinor) !== BigInt(s.amountMinor);
      return {
        id: String(s._id),
        accountId: String(s.accountId),
        kind: s.kind,
        title: s.title,
        categoryId: s.categoryId,
        amountMinor: s.amountMinor,
        anchorDate: s.anchorDate,
        cadence: s.cadence,
        isSubscription: s.isSubscription,
        status: s.status,
        confirmed: s.confirmed,
        autoPostEnabled: s.autoPostEnabled,
        priceChanged: Boolean(priceChanged),
        nextDates,
        occurrences: occForSchedule.map((o) => ({
          occurrenceDay: o.occurrenceDay,
          status: o.status,
          transactionId: o.transactionId ? String(o.transactionId) : null,
        })),
      };
    });

    const monthlySubTotalMinor = items
      .filter((s) => s.isSubscription && s.status === 'active')
      .reduce((acc, s) => acc + BigInt(s.amountMinor), 0n);

    return sendSuccess(req, res, {
      schedules: items,
      monthlySubscriptionTotalMinor: monthlySubTotalMinor.toString(),
      currency: ws.currency,
    });
  });

  // POST /api/v1/schedules
  router.post('/', async (req: AuthenticatedRequest, res: Response) => {
    const parsed = z
      .object({
        workspaceId: z.string().min(1),
        accountId: z.string().min(1),
        kind: z.enum(['expense', 'income']).default('expense'),
        title: z.string().trim().min(1).max(100),
        categoryId: z.string().default('utilities'),
        amountMinor: z.string().regex(/^\d+$/).refine((v) => BigInt(v) > 0n),
        anchorDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        cadence: z.enum(['daily', 'weekly', 'monthly', 'yearly']).default('monthly'),
        isSubscription: z.boolean().default(false),
        confirmed: z.boolean().default(true),
        autoPostEnabled: z.boolean().default(false),
      })
      .safeParse(req.body);
    if (!parsed.success) return sendError(req, res, 400, 'VALIDATION_ERROR', 'Invalid schedule payload');

    const ws = await WorkspaceModel.findOne({ _id: parsed.data.workspaceId, ownerId: req.userId });
    if (!ws) return sendError(req, res, 404, 'NOT_FOUND', 'Workspace not found');
    const acc = await FinancialAccountModel.findOne({
      _id: parsed.data.accountId,
      workspaceId: ws._id,
      ownerId: req.userId,
    });
    if (!acc) return sendError(req, res, 404, 'NOT_FOUND', 'Account not found');

    const schedule = await ScheduleModel.create({
      ...parsed.data,
      workspaceId: ws._id,
      ownerId: req.userId,
      status: 'active',
    });

    return sendSuccess(req, res, { id: String(schedule._id) }, 201);
  });

  // POST /api/v1/schedules/:id/occurrences (atomic confirm or skip; idempotent per occurrenceDay)
  router.post('/:id/occurrences', async (req: AuthenticatedRequest, res: Response) => {
    const parsed = z
      .object({
        occurrenceDay: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        action: z.enum(['confirm', 'skip']),
      })
      .safeParse(req.body);
    if (!parsed.success) return sendError(req, res, 400, 'VALIDATION_ERROR', 'Invalid occurrence action');

    const schedule = await ScheduleModel.findOne({ _id: req.params.id, ownerId: req.userId });
    if (!schedule) return sendError(req, res, 404, 'NOT_FOUND', 'Schedule not found');

    if (schedule.status !== 'active' || !schedule.confirmed) {
      return sendError(
        req,
        res,
        422,
        'RULE_VIOLATION',
        'Paused, canceled, or unconfirmed schedules cannot post transactions'
      );
    }

    if (await isDayInClosedCycle(schedule.workspaceId, parsed.data.occurrenceDay)) {
      return sendError(req, res, 409, 'CYCLE_CLOSED', 'Cannot post occurrence into a closed cycle');
    }

    const existing = await ScheduleOccurrenceModel.findOne({
      workspaceId: schedule.workspaceId,
      scheduleId: schedule._id,
      occurrenceDay: parsed.data.occurrenceDay,
    });
    if (existing) {
      return sendSuccess(req, res, {
        occurrenceDay: existing.occurrenceDay,
        status: existing.status,
        transactionId: existing.transactionId ? String(existing.transactionId) : null,
        alreadyProcessed: true,
      });
    }

    if (parsed.data.action === 'skip') {
      try {
        await ScheduleOccurrenceModel.create({
          workspaceId: schedule.workspaceId,
          ownerId: req.userId,
          scheduleId: schedule._id,
          occurrenceDay: parsed.data.occurrenceDay,
          status: 'skipped',
        });
      } catch {
        // Concurrent skip
      }
      return sendSuccess(req, res, { occurrenceDay: parsed.data.occurrenceDay, status: 'skipped', transactionId: null });
    }

    const ws = await WorkspaceModel.findById(schedule.workspaceId);
    let occ;
    try {
      occ = await ScheduleOccurrenceModel.create({
        workspaceId: schedule.workspaceId,
        ownerId: req.userId,
        scheduleId: schedule._id,
        occurrenceDay: parsed.data.occurrenceDay,
        status: 'confirmed',
      });
    } catch {
      const winner = await ScheduleOccurrenceModel.findOne({
        workspaceId: schedule.workspaceId,
        scheduleId: schedule._id,
        occurrenceDay: parsed.data.occurrenceDay,
      });
      return sendSuccess(req, res, {
        occurrenceDay: parsed.data.occurrenceDay,
        status: winner?.status ?? 'confirmed',
        transactionId: winner?.transactionId ? String(winner.transactionId) : null,
        alreadyProcessed: true,
      });
    }

    const tx = await LedgerTransactionModel.create({
      workspaceId: schedule.workspaceId,
      ownerId: req.userId,
      accountId: schedule.accountId,
      kind: schedule.kind,
      amountMinor: schedule.amountMinor,
      currency: ws?.currency ?? 'INR',
      occurredOn: parsed.data.occurrenceDay,
      merchant: schedule.title,
      categoryId: schedule.categoryId,
      method: 'bank_transfer',
      tags: ['scheduled'],
      revision: 1,
    });
    occ.transactionId = tx._id;
    await occ.save();

    return sendSuccess(req, res, {
      occurrenceDay: parsed.data.occurrenceDay,
      status: 'confirmed',
      transactionId: String(tx._id),
    }, 201);
  });

  // PATCH /api/v1/schedules/:id (pause, resume, cancel, reschedule)
  router.patch('/:id', async (req: AuthenticatedRequest, res: Response) => {
    const parsed = z
      .object({
        status: z.enum(['active', 'paused', 'canceled']).optional(),
        anchorDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        amountMinor: z.string().regex(/^\d+$/).optional(),
        autoPostEnabled: z.boolean().optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) return sendError(req, res, 400, 'VALIDATION_ERROR', 'Invalid schedule update');

    const schedule = await ScheduleModel.findOne({ _id: req.params.id, ownerId: req.userId });
    if (!schedule) return sendError(req, res, 404, 'NOT_FOUND', 'Schedule not found');

    if (parsed.data.amountMinor && parsed.data.amountMinor !== schedule.amountMinor) {
      schedule.priorAmountMinor = schedule.amountMinor;
      schedule.amountMinor = parsed.data.amountMinor;
    }
    if (parsed.data.status !== undefined) schedule.status = parsed.data.status;
    if (parsed.data.anchorDate !== undefined) schedule.anchorDate = parsed.data.anchorDate;
    if (parsed.data.autoPostEnabled !== undefined) schedule.autoPostEnabled = parsed.data.autoPostEnabled;
    await schedule.save();

    return sendSuccess(req, res, { id: String(schedule._id), status: schedule.status });
  });

  return router;
}
