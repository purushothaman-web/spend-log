import { Router, Response } from 'express';
import { z } from 'zod';
import {
  AuthenticatedRequest,
  requireAuth,
  sendError,
  sendSuccess,
} from '../../middleware/v1Auth';
import { WorkspaceModel, LedgerTransactionModel } from '../../models/v1';
import { CycleCloseModel } from '../../models/v1/PlanningModels';

export function createV1CycleCloseRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  // GET /api/v1/cycle-closes?workspaceId=...
  router.get('/', async (req: AuthenticatedRequest, res: Response) => {
    const workspaceId = String(req.query.workspaceId || '').trim();
    const ws = await WorkspaceModel.findOne({ _id: workspaceId, ownerId: req.userId });
    if (!ws) return sendError(req, res, 404, 'NOT_FOUND', 'Workspace not found');

    const closes = await CycleCloseModel.find({ workspaceId: ws._id, ownerId: req.userId }).sort({
      cycleKey: -1,
      version: -1,
    });
    return sendSuccess(req, res, {
      closes: closes.map((c) => ({
        id: String(c._id),
        cycleKey: c.cycleKey,
        from: c.from,
        toExclusive: c.toExclusive,
        version: c.version,
        status: c.status,
        incomeMinor: c.incomeMinor,
        expenseMinor: c.expenseMinor,
        closingBalanceMinor: c.closingBalanceMinor,
        reopenReason: c.reopenReason,
        deltaFromPriorMinor: c.deltaFromPriorMinor,
      })),
    });
  });

  // POST /api/v1/cycle-closes (close a cycle against ledger watermark)
  router.post('/', async (req: AuthenticatedRequest, res: Response) => {
    const parsed = z
      .object({
        workspaceId: z.string().min(1),
        cycleKey: z.string().min(4).max(20),
        from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        toExclusive: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        expectedWatermark: z.number().int().optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) return sendError(req, res, 400, 'VALIDATION_ERROR', 'Invalid cycle close payload');

    const ws = await WorkspaceModel.findOne({ _id: parsed.data.workspaceId, ownerId: req.userId });
    if (!ws) return sendError(req, res, 404, 'NOT_FOUND', 'Workspace not found');

    if (parsed.data.expectedWatermark !== undefined && parsed.data.expectedWatermark !== ws.revision) {
      return sendError(req, res, 409, 'REVISION_CONFLICT', 'Ledger changed during close review', {
        currentRevision: ws.revision,
      });
    }

    const existing = await CycleCloseModel.find({
      workspaceId: ws._id,
      cycleKey: parsed.data.cycleKey,
    }).sort({ version: -1 });

    if (existing[0]?.status === 'closed') {
      return sendError(req, res, 409, 'CYCLE_CLOSED', 'Cycle is already closed');
    }

    const txs = await LedgerTransactionModel.find({
      workspaceId: ws._id,
      ownerId: req.userId,
      deletedAt: null,
      occurredOn: { $gte: parsed.data.from, $lt: parsed.data.toExclusive },
    }).select('kind amountMinor');

    let incomeMinor = 0n;
    let expenseMinor = 0n;
    for (const tx of txs) {
      const amt = BigInt(tx.amountMinor);
      if (tx.kind === 'income') incomeMinor += amt;
      else if (tx.kind === 'expense' || tx.kind === 'split') expenseMinor += amt;
    }

    const closingBalanceMinor = incomeMinor - expenseMinor;
    const priorClose = existing[0];
    const deltaFromPriorMinor = priorClose
      ? (closingBalanceMinor - BigInt(priorClose.closingBalanceMinor)).toString()
      : '0';
    const nextVersion = (priorClose?.version ?? 0) + 1;

    const created = await CycleCloseModel.create({
      workspaceId: ws._id,
      ownerId: req.userId,
      cycleKey: parsed.data.cycleKey,
      from: parsed.data.from,
      toExclusive: parsed.data.toExclusive,
      version: nextVersion,
      status: 'closed',
      ledgerWatermark: ws.revision,
      incomeMinor: incomeMinor.toString(),
      expenseMinor: expenseMinor.toString(),
      closingBalanceMinor: closingBalanceMinor.toString(),
      deltaFromPriorMinor,
    });

    return sendSuccess(
      req,
      res,
      {
        id: String(created._id),
        cycleKey: created.cycleKey,
        version: created.version,
        status: created.status,
        closingBalanceMinor: created.closingBalanceMinor,
        deltaFromPriorMinor: created.deltaFromPriorMinor,
      },
      201
    );
  });

  // POST /api/v1/cycle-closes/:id/reopen (retains prior statement version, requires reason)
  router.post('/:id/reopen', async (req: AuthenticatedRequest, res: Response) => {
    const parsed = z.object({ reason: z.string().trim().min(3).max(200) }).safeParse(req.body);
    if (!parsed.success) return sendError(req, res, 400, 'VALIDATION_ERROR', 'Reopen reason is required');

    const closeDoc = await CycleCloseModel.findOne({ _id: req.params.id, ownerId: req.userId });
    if (!closeDoc) return sendError(req, res, 404, 'NOT_FOUND', 'Cycle close not found');
    if (closeDoc.status === 'reopened') {
      return sendSuccess(req, res, { id: String(closeDoc._id), status: 'reopened' });
    }

    closeDoc.status = 'reopened';
    closeDoc.reopenReason = parsed.data.reason;
    await closeDoc.save();

    return sendSuccess(req, res, {
      id: String(closeDoc._id),
      cycleKey: closeDoc.cycleKey,
      version: closeDoc.version,
      status: closeDoc.status,
    });
  });

  return router;
}
