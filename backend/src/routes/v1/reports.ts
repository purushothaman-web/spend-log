import { Router, Response } from 'express';
import { computeHealthScore, escapeSpreadsheetCell } from '@spendlog/finance';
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
import { BudgetModel, GoalModel } from '../../models/v1/PlanningModels';
import { computeAccountBalanceMinor } from './accounts';

export function createV1ReportsRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  // GET /api/v1/reports?workspaceId=...&from=...&toExclusive=...&category=...
  router.get('/', async (req: AuthenticatedRequest, res: Response) => {
    const workspaceId = String(req.query.workspaceId || '').trim();
    const ws = await WorkspaceModel.findOne({ _id: workspaceId, ownerId: req.userId });
    if (!ws) return sendError(req, res, 404, 'NOT_FOUND', 'Workspace not found');

    const from = req.query.from ? String(req.query.from) : undefined;
    const toExclusive = req.query.toExclusive ? String(req.query.toExclusive) : undefined;
    const category = req.query.category ? String(req.query.category) : undefined;

    const baseFilter: Record<string, unknown> = {
      workspaceId: ws._id,
      ownerId: req.userId,
      deletedAt: null,
    };
    if (from || toExclusive) {
      const range: Record<string, string> = {};
      if (from) range.$gte = from;
      if (toExclusive) range.$lt = toExclusive;
      baseFilter.occurredOn = range;
    }

    const fullPeriodCount = await LedgerTransactionModel.countDocuments(baseFilter);
    const filteredQuery = category ? { ...baseFilter, categoryId: category } : baseFilter;
    const rows = await LedgerTransactionModel.find(filteredQuery).sort({ occurredOn: -1 });

    let incomeMinor = 0n;
    let expenseMinor = 0n;
    const byCategory = new Map<string, bigint>();
    const byMerchant = new Map<string, bigint>();

    for (const r of rows) {
      const amt = BigInt(r.amountMinor);
      if (r.kind === 'income') {
        incomeMinor += amt;
      } else if (r.kind === 'expense' || r.kind === 'split') {
        expenseMinor += amt;
        byCategory.set(r.categoryId, (byCategory.get(r.categoryId) ?? 0n) + amt);
        byMerchant.set(r.merchant, (byMerchant.get(r.merchant) ?? 0n) + amt);
      }
    }

    const topCategory = [...byCategory.entries()].sort((a, b) => (b[1] > a[1] ? 1 : -1))[0];
    const topMerchant = [...byMerchant.entries()].sort((a, b) => (b[1] > a[1] ? 1 : -1))[0];

    return sendSuccess(req, res, {
      filteredCount: rows.length,
      fullPeriodCount,
      incomeMinor: incomeMinor.toString(),
      expenseMinor: expenseMinor.toString(),
      netMinor: (incomeMinor - expenseMinor).toString(),
      currency: ws.currency,
      categoryBreakdown: [...byCategory.entries()].map(([cat, minor]) => ({
        categoryId: cat,
        amountMinor: minor.toString(),
      })),
      replay: {
        topCategory: topCategory ? { categoryId: topCategory[0], amountMinor: topCategory[1].toString() } : null,
        topMerchant: topMerchant ? { merchant: topMerchant[0], amountMinor: topMerchant[1].toString() } : null,
        transactionCount: rows.length,
      },
      exportRows: rows.map((r) => ({
        id: String(r._id),
        occurredOn: r.occurredOn,
        merchant: escapeSpreadsheetCell(r.merchant),
        categoryId: escapeSpreadsheetCell(r.categoryId),
        kind: r.kind,
        amountMinor: r.amountMinor,
        currency: r.currency,
      })),
    });
  });

  // GET /api/v1/reports/health?workspaceId=...
  router.get('/health', async (req: AuthenticatedRequest, res: Response) => {
    const workspaceId = String(req.query.workspaceId || '').trim();
    const ws = await WorkspaceModel.findOne({ _id: workspaceId, ownerId: req.userId });
    if (!ws) return sendError(req, res, 404, 'NOT_FOUND', 'Workspace not found');

    const [txs, budgets, goals, accounts] = await Promise.all([
      LedgerTransactionModel.find({ workspaceId: ws._id, ownerId: req.userId, deletedAt: null }).select(
        'kind amountMinor categoryId'
      ),
      BudgetModel.find({ workspaceId: ws._id, ownerId: req.userId }),
      GoalModel.find({ workspaceId: ws._id, ownerId: req.userId, isEmergencyFund: true }),
      FinancialAccountModel.find({
        workspaceId: ws._id,
        ownerId: req.userId,
        archivedAt: null,
        type: { $in: ['bank', 'cash', 'wallet', 'savings'] },
      }),
    ]);

    let income = 0n;
    let expense = 0n;
    const spentByCat = new Map<string, bigint>();
    for (const t of txs) {
      const a = BigInt(t.amountMinor);
      if (t.kind === 'income') income += a;
      else if (t.kind === 'expense' || t.kind === 'split') {
        expense += a;
        spentByCat.set(t.categoryId, (spentByCat.get(t.categoryId) ?? 0n) + a);
      }
    }

    let budgetsWithinLimit = 0;
    for (const b of budgets) {
      const spent = b.categoryId === 'all' ? expense : spentByCat.get(b.categoryId) ?? 0n;
      if (spent <= BigInt(b.limitMinor)) budgetsWithinLimit += 1;
    }

    let liquid = 0n;
    for (const acc of accounts) {
      liquid += await computeAccountBalanceMinor(String(acc._id), acc.openingBalanceMinor);
    }

    const ef = goals[0];
    const health = computeHealthScore({
      positiveIncomeMinor: income > 0n ? income : null,
      surplusMinor: income > 0n ? income - expense : null,
      budgetsTotal: budgets.length,
      budgetsWithinLimit,
      emergencyCurrentMinor: ef ? BigInt(ef.currentMinor) : null,
      emergencyTargetMinor: ef ? BigInt(ef.targetMinor) : null,
      liquidAfterCommitmentsMinor: liquid > 0n ? liquid : null,
      liquidTotalMinor: liquid > 0n ? liquid : null,
    });

    return sendSuccess(req, res, { ...health, currency: ws.currency });
  });

  return router;
}
