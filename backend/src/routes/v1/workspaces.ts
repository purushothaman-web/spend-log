import { Router, Response } from 'express';
import { z } from 'zod';
import { CYCLE_TYPES, PERSONA_TYPES } from '@spendlog/contracts';
import {
  AuthenticatedRequest,
  requireAuth,
  sendError,
  sendSuccess,
} from '../../middleware/v1Auth';
import { WorkspaceModel, FinancialAccountModel } from '../../models/v1';

export function createV1WorkspacesRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  // GET /api/v1/workspaces
  router.get('/', async (req: AuthenticatedRequest, res: Response) => {
    const workspaces = await WorkspaceModel.find({ ownerId: req.userId }).sort({
      isDemo: 1,
      createdAt: 1,
    });
    return sendSuccess(req, res, {
      workspaces: workspaces.map((w) => ({
        id: String(w._id),
        ownerId: String(w.ownerId),
        name: w.name,
        currency: w.currency,
        timezone: w.timezone,
        cycleType: w.cycleType,
        cycleAnchorDay: w.cycleAnchorDay,
        persona: w.persona,
        isDemo: w.isDemo,
        revision: w.revision,
      })),
    });
  });

  // POST /api/v1/workspaces (create additional non-demo workspace, e.g. for new currency)
  const createSchema = z.object({
    name: z.string().trim().min(1).max(60),
    currency: z.string().trim().min(3).max(5).toUpperCase().default('INR'),
    timezone: z.string().trim().min(1).max(60).default('Asia/Kolkata'),
    cycleType: z.enum(CYCLE_TYPES).default('calendar_month'),
    cycleAnchorDay: z.number().int().min(1).max(31).default(1),
    persona: z.enum(PERSONA_TYPES).default('salaried'),
  });

  router.post('/', async (req: AuthenticatedRequest, res: Response) => {
    const parsed = createSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(req, res, 400, 'VALIDATION_ERROR', 'Invalid workspace configuration');
    }
    const ws = await WorkspaceModel.create({
      ownerId: req.userId,
      ...parsed.data,
      isDemo: false,
      revision: 1,
    });
    await FinancialAccountModel.create({
      workspaceId: ws._id,
      ownerId: req.userId,
      type: 'bank',
      label: 'Primary Bank',
      currency: ws.currency,
      openingBalanceMinor: '0',
      openingDate: new Date().toISOString().slice(0, 10),
      revision: 1,
    });
    return sendSuccess(
      req,
      res,
      {
        workspace: {
          id: String(ws._id),
          ownerId: String(ws.ownerId),
          name: ws.name,
          currency: ws.currency,
          timezone: ws.timezone,
          cycleType: ws.cycleType,
          cycleAnchorDay: ws.cycleAnchorDay,
          persona: ws.persona,
          isDemo: ws.isDemo,
          revision: ws.revision,
        },
      },
      201
    );
  });

  // PATCH /api/v1/workspaces/:id (never reinterprets existing amounts on currency/zone change)
  const updateSchema = z.object({
    name: z.string().trim().min(1).max(60).optional(),
    timezone: z.string().trim().min(1).max(60).optional(),
    cycleType: z.enum(CYCLE_TYPES).optional(),
    cycleAnchorDay: z.number().int().min(1).max(31).optional(),
    persona: z.enum(PERSONA_TYPES).optional(),
    expectedRevision: z.number().int().positive(),
  });

  router.patch('/:id', async (req: AuthenticatedRequest, res: Response) => {
    const parsed = updateSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(req, res, 400, 'VALIDATION_ERROR', 'Invalid workspace update payload');
    }
    const ws = await WorkspaceModel.findOne({ _id: req.params.id, ownerId: req.userId });
    if (!ws) {
      return sendError(req, res, 404, 'NOT_FOUND', 'Workspace not found');
    }
    if (ws.revision !== parsed.data.expectedRevision) {
      return sendError(req, res, 409, 'REVISION_CONFLICT', 'Workspace changed on another device', {
        currentRevision: ws.revision,
      });
    }
    if (parsed.data.name !== undefined) ws.name = parsed.data.name;
    if (parsed.data.timezone !== undefined) ws.timezone = parsed.data.timezone;
    if (parsed.data.cycleType !== undefined) ws.cycleType = parsed.data.cycleType;
    if (parsed.data.cycleAnchorDay !== undefined) ws.cycleAnchorDay = parsed.data.cycleAnchorDay;
    if (parsed.data.persona !== undefined) ws.persona = parsed.data.persona;
    ws.revision += 1;
    await ws.save();

    return sendSuccess(req, res, {
      workspace: {
        id: String(ws._id),
        ownerId: String(ws.ownerId),
        name: ws.name,
        currency: ws.currency,
        timezone: ws.timezone,
        cycleType: ws.cycleType,
        cycleAnchorDay: ws.cycleAnchorDay,
        persona: ws.persona,
        isDemo: ws.isDemo,
        revision: ws.revision,
      },
    });
  });

  return router;
}
