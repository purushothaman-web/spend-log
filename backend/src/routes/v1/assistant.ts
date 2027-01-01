import { explainTopic } from '../../services/gemini';
import { Router, Response } from 'express';
import { z } from 'zod';
import { classifyAssistantIntent, formatMoneyDisplay } from '@spendlog/finance';
import {
  AuthenticatedRequest,
  requireAuth,
  sendError,
  sendSuccess,
} from '../../middleware/v1Auth';
import { WorkspaceModel, LedgerTransactionModel } from '../../models/v1';

export function createV1AssistantRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  // POST /api/v1/assistant/query (ledger calculations remain deterministic)
  router.post('/query', async (req: AuthenticatedRequest, res: Response) => {
    const parsed = z
      .object({
        workspaceId: z.string().min(1),
        useGemini: z.boolean().optional(),
        question: z.string().trim().min(1).max(300),
      })
      .safeParse(req.body);
    if (!parsed.success) return sendError(req, res, 400, 'VALIDATION_ERROR', 'Question is required');

    const ws = await WorkspaceModel.findOne({ _id: parsed.data.workspaceId, ownerId: req.userId });
    if (!ws) return sendError(req, res, 404, 'NOT_FOUND', 'Workspace not found');

    const intent = classifyAssistantIntent(parsed.data.question);
    const filter = {
      workspaceId: ws._id,
      ownerId: req.userId,
      deletedAt: null,
    };
    const [txs, totalEntries] = await Promise.all([
      LedgerTransactionModel.find(filter).sort({ occurredOn: -1 }).limit(100),
      LedgerTransactionModel.countDocuments(filter),
    ]);

    let incomeMinor = 0n;
    let expenseMinor = 0n;
    for (const t of txs) {
      const a = BigInt(t.amountMinor);
      if (t.kind === 'income') incomeMinor += a;
      else if (t.kind === 'expense' || t.kind === 'split') expenseMinor += a;
    }

    const answer =
      intent === 'affordability'
        ? `Your recent net surplus is ${formatMoneyDisplay(incomeMinor - expenseMinor, ws.currency, 2, true)}. Open Forecast to simulate the exact purchase date.`
        : `Across ${txs.length} recent entries, total income is ${formatMoneyDisplay(incomeMinor, ws.currency, 2, true)} and total expenses are ${formatMoneyDisplay(expenseMinor, ws.currency, 2, true)}.`;

    return sendSuccess(req, res, {
      intent,
      answer,
      explanation: parsed.data.useGemini ? await explainTopic(intent) : null,
      citedTransactions: txs.slice(0, 5).map((t) => ({
        id: String(t._id),
        merchant: t.merchant,
        occurredOn: t.occurredOn,
        amountMinor: t.amountMinor,
        categoryId: t.categoryId,
      })),
      proposedAction: intent === 'draft' ? { type: 'open_composer' } : null,
      currency: ws.currency,
      sampleSize: txs.length,
      totalEntries,
      sampleLimited: totalEntries > txs.length,
    });
  });

  return router;
}
