import { Router, Response } from 'express';
import { z } from 'zod';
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
import { ContactModel } from '../../models/v1/LedgerExtras';

export function createV1ContactsRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  // GET /api/v1/contacts?workspaceId=...
  router.get('/', async (req: AuthenticatedRequest, res: Response) => {
    const workspaceId = String(req.query.workspaceId || '').trim();
    const ws = await WorkspaceModel.findOne({ _id: workspaceId, ownerId: req.userId });
    if (!ws) return sendError(req, res, 404, 'NOT_FOUND', 'Workspace not found');

    const contacts = await ContactModel.find({ workspaceId: ws._id, ownerId: req.userId }).sort({ name: 1 });
    return sendSuccess(req, res, {
      contacts: contacts.map((c) => ({
        id: String(c._id),
        name: c.name,
        note: c.note,
        netBalanceMinor: c.netBalanceMinor,
        revision: c.revision,
      })),
      currency: ws.currency,
    });
  });

  // POST /api/v1/contacts
  router.post('/', async (req: AuthenticatedRequest, res: Response) => {
    const parsed = z
      .object({
        workspaceId: z.string().min(1),
        name: z.string().trim().min(1).max(80),
        note: z.string().max(200).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) return sendError(req, res, 400, 'VALIDATION_ERROR', 'Contact name is required');
    const ws = await WorkspaceModel.findOne({ _id: parsed.data.workspaceId, ownerId: req.userId });
    if (!ws) return sendError(req, res, 404, 'NOT_FOUND', 'Workspace not found');

    const contact = await ContactModel.create({
      workspaceId: ws._id,
      ownerId: req.userId,
      name: parsed.data.name,
      note: parsed.data.note ?? '',
      netBalanceMinor: '0',
      revision: 1,
    });

    return sendSuccess(
      req,
      res,
      {
        contact: {
          id: String(contact._id),
          name: contact.name,
          note: contact.note,
          netBalanceMinor: contact.netBalanceMinor,
          revision: contact.revision,
        },
      },
      201
    );
  });

  // POST /api/v1/contacts/:id/settle (partial or full settlement; rejects over-settlement)
  const settleSchema = z.object({
    accountId: z.string().min(1),
    amountMinor: z.string().regex(/^\d+$/).refine((v) => BigInt(v) > 0n),
    occurredOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    expectedRevision: z.number().int().positive(),
  });

  router.post('/:id/settle', async (req: AuthenticatedRequest, res: Response) => {
    const parsed = settleSchema.safeParse(req.body);
    if (!parsed.success) return sendError(req, res, 400, 'VALIDATION_ERROR', 'Invalid settlement payload');

    const contact = await ContactModel.findOne({ _id: req.params.id, ownerId: req.userId });
    if (!contact) return sendError(req, res, 404, 'NOT_FOUND', 'Contact not found');
    if (contact.revision !== parsed.data.expectedRevision) {
      return sendError(req, res, 409, 'REVISION_CONFLICT', 'Contact balance changed', {
        currentRevision: contact.revision,
      });
    }

    const outstanding = BigInt(contact.netBalanceMinor);
    const settleAmt = BigInt(parsed.data.amountMinor);
    const absOutstanding = outstanding < 0n ? -outstanding : outstanding;

    if (absOutstanding === 0n || settleAmt > absOutstanding) {
      return sendError(
        req,
        res,
        422,
        'RULE_VIOLATION',
        'Settlement amount cannot exceed outstanding balance'
      );
    }

    const acc = await FinancialAccountModel.findOne({
      _id: parsed.data.accountId,
      workspaceId: contact.workspaceId,
      ownerId: req.userId,
    });
    if (!acc || acc.archivedAt) {
      return sendError(req, res, 422, 'RULE_VIOLATION', 'Account missing or archived');
    }

    // If outstanding > 0 (they owe owner), settlement is reimbursement (cash in, reduces receivable)
    // If outstanding < 0 (owner owes them), settlement is repayment (cash out, reduces payable)
    const txKind = outstanding > 0n ? 'reimbursement' : 'lend';
    const nextBalance = outstanding > 0n ? outstanding - settleAmt : outstanding + settleAmt;

    await LedgerTransactionModel.create({
      workspaceId: contact.workspaceId,
      ownerId: req.userId,
      accountId: acc._id,
      kind: txKind,
      amountMinor: settleAmt.toString(),
      currency: acc.currency,
      occurredOn: parsed.data.occurredOn,
      merchant: `Settlement · ${contact.name}`,
      categoryId: 'settlement',
      method: 'upi',
      revision: 1,
    });

    contact.netBalanceMinor = nextBalance.toString();
    contact.revision += 1;
    await contact.save();

    return sendSuccess(req, res, {
      contact: {
        id: String(contact._id),
        name: contact.name,
        netBalanceMinor: contact.netBalanceMinor,
        revision: contact.revision,
      },
    });
  });

  return router;
}
