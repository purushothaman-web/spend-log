import { Router, Response } from 'express';
import { z } from 'zod';
import {
  AuthenticatedRequest,
  requireAuth,
  sendError,
  sendSuccess,
} from '../../middleware/v1Auth';
import { WorkspaceModel, LedgerTransactionModel } from '../../models/v1';
import { MerchantRuleModel } from '../../models/v1/LedgerExtras';

export function createV1RulesRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  // GET /api/v1/rules?workspaceId=...
  router.get('/', async (req: AuthenticatedRequest, res: Response) => {
    const workspaceId = String(req.query.workspaceId || '').trim();
    const ws = await WorkspaceModel.findOne({ _id: workspaceId, ownerId: req.userId });
    if (!ws) return sendError(req, res, 404, 'NOT_FOUND', 'Workspace not found');

    const rules = await MerchantRuleModel.find({ workspaceId: ws._id, ownerId: req.userId }).sort({
      priority: 1,
      _id: 1,
    });
    return sendSuccess(req, res, {
      rules: rules.map((r) => ({
        id: String(r._id),
        name: r.name,
        merchantPattern: r.merchantPattern,
        minAmountMinor: r.minAmountMinor,
        maxAmountMinor: r.maxAmountMinor,
        assignCategoryId: r.assignCategoryId,
        normalizeMerchantTo: r.normalizeMerchantTo,
        priority: r.priority,
        enabled: r.enabled,
      })),
    });
  });

  // POST /api/v1/rules
  const ruleSchema = z.object({
    workspaceId: z.string().min(1),
    name: z.string().trim().min(1).max(80),
    merchantPattern: z.string().trim().min(1).max(80),
    minAmountMinor: z.string().regex(/^\d+$/).nullable().optional(),
    maxAmountMinor: z.string().regex(/^\d+$/).nullable().optional(),
    assignCategoryId: z.string().trim().min(1).max(60),
    normalizeMerchantTo: z.string().trim().max(80).optional(),
    priority: z.number().int().min(1).max(1000).default(100),
    enabled: z.boolean().default(true),
  });

  router.post('/', async (req: AuthenticatedRequest, res: Response) => {
    const parsed = ruleSchema.safeParse(req.body);
    if (!parsed.success) return sendError(req, res, 400, 'VALIDATION_ERROR', 'Invalid rule payload');
    const ws = await WorkspaceModel.findOne({ _id: parsed.data.workspaceId, ownerId: req.userId });
    if (!ws) return sendError(req, res, 404, 'NOT_FOUND', 'Workspace not found');

    const rule = await MerchantRuleModel.create({
      ...parsed.data,
      workspaceId: ws._id,
      ownerId: req.userId,
    });

    return sendSuccess(req, res, { id: String(rule._id), rule: parsed.data }, 201);
  });

  // POST /api/v1/rules/preview
  router.post('/preview', async (req: AuthenticatedRequest, res: Response) => {
    const parsed = z
      .object({
        workspaceId: z.string().min(1),
        merchantPattern: z.string().min(1),
        assignCategoryId: z.string().min(1),
      })
      .safeParse(req.body);
    if (!parsed.success) return sendError(req, res, 400, 'VALIDATION_ERROR', 'Invalid preview input');
    const ws = await WorkspaceModel.findOne({ _id: parsed.data.workspaceId, ownerId: req.userId });
    if (!ws) return sendError(req, res, 404, 'NOT_FOUND', 'Workspace not found');

    const escaped = parsed.data.merchantPattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const matches = await LedgerTransactionModel.find({
      workspaceId: ws._id,
      ownerId: req.userId,
      deletedAt: null,
      merchant: { $regex: escaped, $options: 'i' },
    })
      .limit(50)
      .select('merchant categoryId amountMinor occurredOn');

    return sendSuccess(req, res, {
      matchedCount: matches.length,
      sample: matches.map((m) => ({
        id: String(m._id),
        merchant: m.merchant,
        currentCategoryId: m.categoryId,
        newCategoryId: parsed.data.assignCategoryId,
        amountMinor: m.amountMinor,
        occurredOn: m.occurredOn,
      })),
    });
  });

  // DELETE /api/v1/rules/:id
  router.delete('/:id', async (req: AuthenticatedRequest, res: Response) => {
    const deleted = await MerchantRuleModel.findOneAndDelete({
      _id: req.params.id,
      ownerId: req.userId,
    });
    if (!deleted) return sendError(req, res, 404, 'NOT_FOUND', 'Rule not found');
    return sendSuccess(req, res, { deleted: true });
  });

  return router;
}
