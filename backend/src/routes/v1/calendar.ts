import { Router, Response } from 'express';
import { monthlyOccurrenceFromAnchor } from '@spendlog/finance';
import {
  AuthenticatedRequest,
  requireAuth,
  sendError,
  sendSuccess,
} from '../../middleware/v1Auth';
import { WorkspaceModel, LedgerTransactionModel } from '../../models/v1';
import { ScheduleModel, ScheduleOccurrenceModel } from '../../models/v1/PlanningModels';

export function createV1CalendarRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  // GET /api/v1/calendar?workspaceId=...&month=2027-01
  router.get('/', async (req: AuthenticatedRequest, res: Response) => {
    const workspaceId = String(req.query.workspaceId || '').trim();
    const month = String(req.query.month || new Date().toISOString().slice(0, 7));
    const ws = await WorkspaceModel.findOne({ _id: workspaceId, ownerId: req.userId });
    if (!ws) return sendError(req, res, 404, 'NOT_FOUND', 'Workspace not found');

    const from = `${month}-01`;
    const to = `${month}-31`;

    const [txs, schedules, occurrences] = await Promise.all([
      LedgerTransactionModel.find({
        workspaceId: ws._id,
        ownerId: req.userId,
        deletedAt: null,
        occurredOn: { $gte: from, $lte: to },
      }).select('occurredOn merchant kind amountMinor categoryId'),
      ScheduleModel.find({ workspaceId: ws._id, ownerId: req.userId, status: 'active' }),
      ScheduleOccurrenceModel.find({ workspaceId: ws._id, ownerId: req.userId }),
    ]);

    const events: Array<{
      day: string;
      source: 'posted' | 'planned';
      title: string;
      kind: string;
      amountMinor: string;
    }> = txs.map((t) => ({
      day: t.occurredOn,
      source: 'posted',
      title: t.merchant,
      kind: t.kind,
      amountMinor: t.amountMinor,
    }));

    for (const s of schedules) {
      const occDay =
        s.cadence === 'monthly' ? monthlyOccurrenceFromAnchor(s.anchorDate, 0) : s.anchorDate;
      if (occDay >= from && occDay <= to) {
        const alreadyHandled = occurrences.some(
          (o) => String(o.scheduleId) === String(s._id) && o.occurrenceDay === occDay
        );
        if (!alreadyHandled) {
          events.push({
            day: occDay,
            source: 'planned',
            title: s.title,
            kind: s.kind,
            amountMinor: s.amountMinor,
          });
        }
      }
    }

    return sendSuccess(req, res, { month, events, currency: ws.currency });
  });

  return router;
}
