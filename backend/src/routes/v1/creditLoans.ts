import { Router, Response } from 'express';
import { z } from 'zod';
import { buildLoanAmortizationSchedule } from '@spendlog/finance';
import {
  AuthenticatedRequest,
  requireAuth,
  sendError,
  sendSuccess,
} from '../../middleware/v1Auth';
import { WorkspaceModel, FinancialAccountModel } from '../../models/v1';
import { computeAccountBalanceMinor } from './accounts';

export function createV1CreditLoansRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  // GET /api/v1/credit-loans?workspaceId=...
  router.get('/', async (req: AuthenticatedRequest, res: Response) => {
    const workspaceId = String(req.query.workspaceId || '').trim();
    const ws = await WorkspaceModel.findOne({ _id: workspaceId, ownerId: req.userId });
    if (!ws) return sendError(req, res, 404, 'NOT_FOUND', 'Workspace not found');

    const accounts = await FinancialAccountModel.find({
      workspaceId: ws._id,
      ownerId: req.userId,
      type: { $in: ['credit_card', 'loan'] },
    });

    const cards: Array<Record<string, unknown>> = [];
    const loans: Array<Record<string, unknown>> = [];

    for (const acc of accounts) {
      const bal = await computeAccountBalanceMinor(String(acc._id), acc.openingBalanceMinor);
      const outstandingMinor = bal < 0n ? -bal : bal;
      if (acc.type === 'credit_card') {
        cards.push({
          id: String(acc._id),
          label: acc.label,
          outstandingMinor: outstandingMinor.toString(),
          currency: acc.currency,
        });
      } else {
        loans.push({
          id: String(acc._id),
          label: acc.label,
          principalMinor: outstandingMinor.toString(),
          currency: acc.currency,
        });
      }
    }

    return sendSuccess(req, res, { cards, loans, currency: ws.currency });
  });

  // POST /api/v1/credit-loans/amortization (pure preview; never mutates loans)
  router.post('/amortization', (req: AuthenticatedRequest, res: Response) => {
    const parsed = z
      .object({
        principalMinor: z.string().regex(/^\d+$/).refine((v) => BigInt(v) > 0n),
        months: z.number().int().min(1).max(480),
        annualRatePercent: z.number().min(0).max(100),
        extraMonthlyMinor: z.string().regex(/^\d+$/).default('0'),
      })
      .safeParse(req.body);
    if (!parsed.success) return sendError(req, res, 400, 'VALIDATION_ERROR', 'Invalid loan simulation input');

    const schedule = buildLoanAmortizationSchedule(
      BigInt(parsed.data.principalMinor),
      parsed.data.months,
      parsed.data.annualRatePercent,
      BigInt(parsed.data.extraMonthlyMinor)
    );

    return sendSuccess(req, res, {
      monthsCount: schedule.length,
      schedule: schedule.map((r) => ({
        month: r.month,
        paymentMinor: r.paymentMinor.toString(),
        principalMinor: r.principalMinor.toString(),
        interestMinor: r.interestMinor.toString(),
        endingBalanceMinor: r.endingBalanceMinor.toString(),
      })),
    });
  });

  return router;
}
