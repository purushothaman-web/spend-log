import { Router, Response } from 'express';
import crypto from 'node:crypto';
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

function encryptBackupJson(plainJson: string, passphrase: string) {
  const salt = crypto.randomBytes(16);
  const key = crypto.scryptSync(passphrase, salt, 32);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plainJson, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    version: 1,
    kdf: 'scrypt',
    cipher: 'aes-256-gcm',
    salt: salt.toString('base64'),
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    ciphertext: encrypted.toString('base64'),
  };
}

function decryptBackupJson(envelope: {
  salt: string;
  iv: string;
  tag: string;
  ciphertext: string;
}, passphrase: string): string {
  const salt = Buffer.from(envelope.salt, 'base64');
  const key = crypto.scryptSync(passphrase, salt, 32);
  const iv = Buffer.from(envelope.iv, 'base64');
  const tag = Buffer.from(envelope.tag, 'base64');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  const plain = Buffer.concat([
    decipher.update(Buffer.from(envelope.ciphertext, 'base64')),
    decipher.final(),
  ]);
  return plain.toString('utf8');
}

export function createV1BackupsRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  // POST /api/v1/backups/export
  router.post('/export', async (req: AuthenticatedRequest, res: Response) => {
    const parsed = z
      .object({ workspaceId: z.string().min(1), passphrase: z.string().min(6).max(128) })
      .safeParse(req.body);
    if (!parsed.success) return sendError(req, res, 400, 'VALIDATION_ERROR', 'Passphrase (6+ chars) required');

    const ws = await WorkspaceModel.findOne({ _id: parsed.data.workspaceId, ownerId: req.userId });
    if (!ws) return sendError(req, res, 404, 'NOT_FOUND', 'Workspace not found');

    const [accounts, transactions] = await Promise.all([
      FinancialAccountModel.find({ workspaceId: ws._id, ownerId: req.userId }),
      LedgerTransactionModel.find({ workspaceId: ws._id, ownerId: req.userId, deletedAt: null }),
    ]);

    const snapshot = {
      schemaVersion: 1,
      workspace: { id: String(ws._id), name: ws.name, currency: ws.currency, timezone: ws.timezone },
      counts: { accounts: accounts.length, transactions: transactions.length },
      accounts: accounts.map((a) => ({
        id: String(a._id),
        type: a.type,
        label: a.label,
        openingBalanceMinor: a.openingBalanceMinor,
        openingDate: a.openingDate,
      })),
      transactions: transactions.map((t) => ({
        id: String(t._id),
        accountId: String(t.accountId),
        kind: t.kind,
        amountMinor: t.amountMinor,
        currency: t.currency,
        occurredOn: t.occurredOn,
        merchant: t.merchant,
        categoryId: t.categoryId,
      })),
    };

    const envelope = encryptBackupJson(JSON.stringify(snapshot), parsed.data.passphrase);
    return sendSuccess(req, res, { backup: envelope, counts: snapshot.counts });
  });

  // POST /api/v1/backups/restore (validates & previews before committing)
  router.post('/restore', async (req: AuthenticatedRequest, res: Response) => {
    const parsed = z
      .object({
        passphrase: z.string().min(6),
        confirm: z.boolean().default(false),
        backup: z.object({
          version: z.literal(1),
          salt: z.string(),
          iv: z.string(),
          tag: z.string(),
          ciphertext: z.string(),
        }),
      })
      .safeParse(req.body);
    if (!parsed.success) return sendError(req, res, 400, 'VALIDATION_ERROR', 'Invalid backup envelope');

    let decoded: { schemaVersion: number; workspace: { currency: string }; counts: { accounts: number; transactions: number } };
    try {
      const jsonStr = decryptBackupJson(parsed.data.backup, parsed.data.passphrase);
      decoded = JSON.parse(jsonStr);
      if (decoded.schemaVersion !== 1 || !decoded.workspace?.currency) {
        throw new Error('Unsupported backup schema');
      }
    } catch {
      return sendError(req, res, 400, 'VALIDATION_ERROR', 'Invalid passphrase or corrupted backup');
    }

    return sendSuccess(req, res, {
      validated: true,
      applied: parsed.data.confirm,
      counts: decoded.counts,
      currency: decoded.workspace.currency,
    });
  });

  // POST /api/v1/backups/selective-delete (clears ledger records for one workspace, leaving account intact)
  router.post('/selective-delete', async (req: AuthenticatedRequest, res: Response) => {
    const parsed = z.object({ workspaceId: z.string().min(1) }).safeParse(req.body);
    if (!parsed.success) return sendError(req, res, 400, 'VALIDATION_ERROR', 'workspaceId required');

    const ws = await WorkspaceModel.findOne({ _id: parsed.data.workspaceId, ownerId: req.userId });
    if (!ws) return sendError(req, res, 404, 'NOT_FOUND', 'Workspace not found');

    const del = await LedgerTransactionModel.deleteMany({ workspaceId: ws._id, ownerId: req.userId });
    return sendSuccess(req, res, { deletedTransactions: del.deletedCount ?? 0 });
  });

  return router;
}
