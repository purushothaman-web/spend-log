import { Router, Response } from 'express';
import { z } from 'zod';
import { PERSONA_TYPES, type PersonaType } from '@spendlog/contracts';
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

const DEMO_SEEDS: Record<
  PersonaType,
  {
    workspaceName: string;
    cycleType: 'salary_cycle' | 'calendar_month' | 'custom';
    cycleAnchorDay: number;
    openingBalanceMinor: string;
    entries: Array<{
      kind: 'income' | 'expense';
      amountMinor: string;
      occurredOn: string;
      merchant: string;
      categoryId: string;
      method: 'upi' | 'card' | 'bank_transfer';
    }>;
  }
> = {
  salaried: {
    workspaceName: 'Demo · Salaried',
    cycleType: 'salary_cycle',
    cycleAnchorDay: 1,
    openingBalanceMinor: '4850000',
    entries: [
      { kind: 'income', amountMinor: '8500000', occurredOn: '2027-01-01', merchant: 'Acme Corp Salary', categoryId: 'salary', method: 'bank_transfer' },
      { kind: 'expense', amountMinor: '18000', occurredOn: '2027-01-10', merchant: 'A2B Coffee', categoryId: 'food', method: 'upi' },
      { kind: 'expense', amountMinor: '6000', occurredOn: '2027-01-10', merchant: 'Chennai Metro', categoryId: 'transport', method: 'upi' },
      { kind: 'expense', amountMinor: '124000', occurredOn: '2027-01-10', merchant: 'Fresh Mart', categoryId: 'groceries', method: 'upi' },
    ],
  },
  student: {
    workspaceName: 'Demo · Student',
    cycleType: 'calendar_month',
    cycleAnchorDay: 1,
    openingBalanceMinor: '1200000',
    entries: [
      { kind: 'income', amountMinor: '1500000', occurredOn: '2027-01-02', merchant: 'Monthly Allowance', categoryId: 'allowance', method: 'bank_transfer' },
      { kind: 'expense', amountMinor: '45000', occurredOn: '2027-01-08', merchant: 'Campus Canteen', categoryId: 'food', method: 'upi' },
      { kind: 'expense', amountMinor: '29900', occurredOn: '2027-01-09', merchant: 'Book Store', categoryId: 'education', method: 'card' },
    ],
  },
  freelance: {
    workspaceName: 'Demo · Freelance',
    cycleType: 'custom',
    cycleAnchorDay: 5,
    openingBalanceMinor: '7200000',
    entries: [
      { kind: 'income', amountMinor: '600000', occurredOn: '2027-01-10', merchant: 'Freelance payout', categoryId: 'income', method: 'bank_transfer' },
      { kind: 'expense', amountMinor: '199900', occurredOn: '2027-01-07', merchant: 'Cloud Hosting', categoryId: 'work', method: 'card' },
      { kind: 'expense', amountMinor: '85000', occurredOn: '2027-01-09', merchant: 'Co-working Pass', categoryId: 'work', method: 'upi' },
    ],
  },
};

export function createV1DemoRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  // POST /api/v1/demo/seed-or-reset
  router.post('/seed-or-reset', async (req: AuthenticatedRequest, res: Response) => {
    const parsed = z.object({ persona: z.enum(PERSONA_TYPES).default('salaried') }).safeParse(req.body);
    if (!parsed.success) {
      return sendError(req, res, 400, 'VALIDATION_ERROR', 'Invalid demo persona');
    }
    const persona = parsed.data.persona;
    const seed = DEMO_SEEDS[persona];

    // Remove only this owner's existing demo workspaces & records
    const existingDemo = await WorkspaceModel.find({ ownerId: req.userId, isDemo: true });
    const demoIds = existingDemo.map((w) => w._id);
    if (demoIds.length > 0) {
      await LedgerTransactionModel.deleteMany({ workspaceId: { $in: demoIds }, ownerId: req.userId });
      await FinancialAccountModel.deleteMany({ workspaceId: { $in: demoIds }, ownerId: req.userId });
      await WorkspaceModel.deleteMany({ _id: { $in: demoIds }, ownerId: req.userId });
    }

    const ws = await WorkspaceModel.create({
      ownerId: req.userId,
      name: seed.workspaceName,
      currency: 'INR',
      timezone: 'Asia/Kolkata',
      cycleType: seed.cycleType,
      cycleAnchorDay: seed.cycleAnchorDay,
      persona,
      isDemo: true,
      revision: 1,
    });

    const acc = await FinancialAccountModel.create({
      workspaceId: ws._id,
      ownerId: req.userId,
      type: 'bank',
      label: 'Demo HDFC Bank',
      currency: 'INR',
      openingBalanceMinor: seed.openingBalanceMinor,
      openingDate: '2027-01-01',
      revision: 1,
    });

    await LedgerTransactionModel.insertMany(
      seed.entries.map((e) => ({
        workspaceId: ws._id,
        ownerId: req.userId,
        accountId: acc._id,
        kind: e.kind,
        amountMinor: e.amountMinor,
        currency: 'INR',
        occurredOn: e.occurredOn,
        merchant: e.merchant,
        categoryId: e.categoryId,
        method: e.method,
        tags: ['demo'],
        notes: '',
        revision: 1,
      }))
    );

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
        isDemo: true,
        revision: ws.revision,
      },
    });
  });

  // DELETE /api/v1/demo (exit & purge demo data)
  router.delete('/', async (req: AuthenticatedRequest, res: Response) => {
    const existingDemo = await WorkspaceModel.find({ ownerId: req.userId, isDemo: true });
    const demoIds = existingDemo.map((w) => w._id);
    if (demoIds.length > 0) {
      await LedgerTransactionModel.deleteMany({ workspaceId: { $in: demoIds }, ownerId: req.userId });
      await FinancialAccountModel.deleteMany({ workspaceId: { $in: demoIds }, ownerId: req.userId });
      await WorkspaceModel.deleteMany({ _id: { $in: demoIds }, ownerId: req.userId });
    }
    return sendSuccess(req, res, { cleared: true });
  });

  return router;
}
