import { Router, Response } from 'express';
import { z } from 'zod';
import {
  projectCashFlowSeries,
  evaluateFrozenForecast,
  monthlyOccurrenceFromAnchor,
  type ForecastHorizon,
  type ScenarioEventKind,
} from '@spendlog/finance';
import {
  AuthenticatedRequest,
  requireAuth,
  sendError,
  sendSuccess,
} from '../../middleware/v1Auth';
import { WorkspaceModel, FinancialAccountModel } from '../../models/v1';
import { ScheduleModel } from '../../models/v1/PlanningModels';
import { ScenarioModel, ForecastSnapshotModel } from '../../models/v1/IntelligenceModels';
import { computeAccountBalanceMinor } from './accounts';

const HORIZONS = new Set([7, 30, 60, 90, 180, 365]);

export function createV1ForecastsRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  // POST /api/v1/forecasts/simulate (pure preview; never mutates ledger)
  const simSchema = z.object({
    workspaceId: z.string().min(1),
    startDay: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    horizonDays: z.number().int().refine((n) => HORIZONS.has(n)),
    dailyVariableSpendMinor: z.string().regex(/^\d+$/).default('35000'),
    events: z
      .array(
        z.object({
          id: z.string().min(1),
          kind: z.string().min(1),
          label: z.string().min(1),
          occurredOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
          deltaMinor: z.string().regex(/^-?\d+$/),
        })
      )
      .default([]),
  });

  router.post('/simulate', async (req: AuthenticatedRequest, res: Response) => {
    const parsed = simSchema.safeParse(req.body);
    if (!parsed.success) return sendError(req, res, 400, 'VALIDATION_ERROR', 'Invalid simulation payload');

    const ws = await WorkspaceModel.findOne({ _id: parsed.data.workspaceId, ownerId: req.userId });
    if (!ws) return sendError(req, res, 404, 'NOT_FOUND', 'Workspace not found');

    const [accounts, schedules] = await Promise.all([
      FinancialAccountModel.find({
        workspaceId: ws._id,
        ownerId: req.userId,
        archivedAt: null,
        type: { $in: ['bank', 'cash', 'wallet', 'savings'] },
      }),
      ScheduleModel.find({ workspaceId: ws._id, ownerId: req.userId, status: 'active' }),
    ]);

    let openingMinor = 0n;
    for (const acc of accounts) {
      openingMinor += await computeAccountBalanceMinor(String(acc._id), acc.openingBalanceMinor);
    }

    const scheduledFlowsByDay = new Map<string, bigint>();
    for (const s of schedules) {
      const signed = s.kind === 'income' ? BigInt(s.amountMinor) : -BigInt(s.amountMinor);
      const monthsCount = Math.ceil(parsed.data.horizonDays / 28) + 1;
      for (let m = 0; m < monthsCount; m++) {
        const occ = s.cadence === 'monthly' ? monthlyOccurrenceFromAnchor(s.anchorDate, m) : s.anchorDate;
        scheduledFlowsByDay.set(occ, (scheduledFlowsByDay.get(occ) ?? 0n) + signed);
        if (s.cadence !== 'monthly') break;
      }
    }

    const result = projectCashFlowSeries({
      startDay: parsed.data.startDay,
      openingMinor,
      horizonDays: parsed.data.horizonDays as ForecastHorizon,
      dailyVariableSpendMinor: BigInt(parsed.data.dailyVariableSpendMinor),
      scheduledFlowsByDay,
      events: parsed.data.events.map((e) => ({
        id: e.id,
        kind: e.kind as ScenarioEventKind,
        label: e.label,
        occurredOn: e.occurredOn,
        deltaMinor: BigInt(e.deltaMinor),
      })),
    });

    return sendSuccess(req, res, {
      openingMinor: openingMinor.toString(),
      horizonDays: result.horizonDays,
      baselineCloseMinor: result.baselineCloseMinor.toString(),
      scenarioCloseMinor: result.scenarioCloseMinor.toString(),
      lowestScenarioMinor: result.lowestScenarioMinor.toString(),
      lowestScenarioDay: result.lowestScenarioDay,
      firstShortfallDay: result.firstShortfallDay,
      differenceMinor: result.differenceMinor.toString(),
      currency: ws.currency,
      days: result.days.map((d) => ({
        day: d.day,
        baselineMinor: d.baselineMinor.toString(),
        scenarioMinor: d.scenarioMinor.toString(),
        scheduledNetMinor: d.scheduledNetMinor.toString(),
        estimatedVariableMinor: d.estimatedVariableMinor.toString(),
        lowerBandMinor: d.lowerBandMinor.toString(),
        upperBandMinor: d.upperBandMinor.toString(),
      })),
    });
  });

  // Scenarios CRUD & duplicate
  router.get('/scenarios', async (req: AuthenticatedRequest, res: Response) => {
    const workspaceId = String(req.query.workspaceId || '').trim();
    const ws = await WorkspaceModel.findOne({ _id: workspaceId, ownerId: req.userId });
    if (!ws) return sendError(req, res, 404, 'NOT_FOUND', 'Workspace not found');

    const scenarios = await ScenarioModel.find({ workspaceId: ws._id, ownerId: req.userId }).sort({
      createdAt: -1,
    });
    return sendSuccess(req, res, {
      scenarios: scenarios.map((s) => ({
        id: String(s._id),
        name: s.name,
        horizonDays: s.horizonDays,
        baselineCloseMinor: s.baselineCloseMinor,
        scenarioCloseMinor: s.scenarioCloseMinor,
        lowestScenarioMinor: s.lowestScenarioMinor,
        events: s.events,
        sourceWatermark: s.sourceWatermark,
      })),
    });
  });

  router.post('/scenarios', async (req: AuthenticatedRequest, res: Response) => {
    const parsed = z
      .object({
        workspaceId: z.string().min(1),
        name: z.string().trim().min(1).max(80),
        horizonDays: z.number().int(),
        dailyVariableSpendMinor: z.string().default('35000'),
        baselineCloseMinor: z.string(),
        scenarioCloseMinor: z.string(),
        lowestScenarioMinor: z.string(),
        events: z.array(z.any()).default([]),
      })
      .safeParse(req.body);
    if (!parsed.success) return sendError(req, res, 400, 'VALIDATION_ERROR', 'Invalid scenario payload');
    const ws = await WorkspaceModel.findOne({ _id: parsed.data.workspaceId, ownerId: req.userId });
    if (!ws) return sendError(req, res, 404, 'NOT_FOUND', 'Workspace not found');

    const sc = await ScenarioModel.create({
      ...parsed.data,
      workspaceId: ws._id,
      ownerId: req.userId,
      sourceWatermark: ws.revision,
    });
    return sendSuccess(req, res, { id: String(sc._id) }, 201);
  });

  router.post('/scenarios/:id/duplicate', async (req: AuthenticatedRequest, res: Response) => {
    const orig = await ScenarioModel.findOne({ _id: req.params.id, ownerId: req.userId });
    if (!orig) return sendError(req, res, 404, 'NOT_FOUND', 'Scenario not found');

    const copy = await ScenarioModel.create({
      workspaceId: orig.workspaceId,
      ownerId: orig.ownerId,
      name: `${orig.name} (Copy)`,
      horizonDays: orig.horizonDays,
      dailyVariableSpendMinor: orig.dailyVariableSpendMinor,
      baselineCloseMinor: orig.baselineCloseMinor,
      scenarioCloseMinor: orig.scenarioCloseMinor,
      lowestScenarioMinor: orig.lowestScenarioMinor,
      events: orig.events,
      sourceWatermark: orig.sourceWatermark,
    });
    return sendSuccess(req, res, { id: String(copy._id) }, 201);
  });

  router.delete('/scenarios/:id', async (req: AuthenticatedRequest, res: Response) => {
    const del = await ScenarioModel.findOneAndDelete({ _id: req.params.id, ownerId: req.userId });
    if (!del) return sendError(req, res, 404, 'NOT_FOUND', 'Scenario not found');
    return sendSuccess(req, res, { deleted: true });
  });

  // Frozen forecast snapshots & accuracy evaluation (E6C)
  router.get('/snapshots', async (req: AuthenticatedRequest, res: Response) => {
    const workspaceId = String(req.query.workspaceId || '').trim();
    const ws = await WorkspaceModel.findOne({ _id: workspaceId, ownerId: req.userId });
    if (!ws) return sendError(req, res, 404, 'NOT_FOUND', 'Workspace not found');

    const [snaps, accounts] = await Promise.all([
      ForecastSnapshotModel.find({ workspaceId: ws._id, ownerId: req.userId }).sort({ createdAt: -1 }),
      FinancialAccountModel.find({
        workspaceId: ws._id,
        ownerId: req.userId,
        archivedAt: null,
        type: { $in: ['bank', 'cash', 'wallet', 'savings'] },
      }),
    ]);

    let currentLiquid = 0n;
    for (const acc of accounts) {
      currentLiquid += await computeAccountBalanceMinor(String(acc._id), acc.openingBalanceMinor);
    }

    const today = new Date().toISOString().slice(0, 10);
    return sendSuccess(req, res, {
      snapshots: snaps.map((s) => {
        const matured = today >= s.targetEndDay;
        const evalRes = matured
          ? evaluateFrozenForecast(BigInt(s.predictedCloseMinor), currentLiquid)
          : null;
        return {
          id: String(s._id),
          name: s.name,
          startDay: s.startDay,
          targetEndDay: s.targetEndDay,
          horizonDays: s.horizonDays,
          predictedCloseMinor: s.predictedCloseMinor,
          matured,
          actualMinor: matured ? currentLiquid.toString() : null,
          signedErrorMinor: evalRes ? evalRes.signedErrorMinor.toString() : null,
          absoluteErrorMinor: evalRes ? evalRes.absoluteErrorMinor.toString() : null,
          percentageError: evalRes ? evalRes.percentageError : null,
          currency: s.currency,
          engineVersion: s.engineVersion,
        };
      }),
    });
  });

  router.post('/snapshots', async (req: AuthenticatedRequest, res: Response) => {
    const parsed = z
      .object({
        workspaceId: z.string().min(1),
        name: z.string().trim().min(1).max(80),
        startDay: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        targetEndDay: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        horizonDays: z.number().int(),
        predictedCloseMinor: z.string(),
      })
      .safeParse(req.body);
    if (!parsed.success) return sendError(req, res, 400, 'VALIDATION_ERROR', 'Invalid snapshot payload');
    const ws = await WorkspaceModel.findOne({ _id: parsed.data.workspaceId, ownerId: req.userId });
    if (!ws) return sendError(req, res, 404, 'NOT_FOUND', 'Workspace not found');

    const snap = await ForecastSnapshotModel.create({
      ...parsed.data,
      workspaceId: ws._id,
      ownerId: req.userId,
      currency: ws.currency,
      sourceWatermark: ws.revision,
    });
    return sendSuccess(req, res, { id: String(snap._id) }, 201);
  });

  return router;
}
