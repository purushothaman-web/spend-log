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
import {
  recordSyncChange,
  serializeSyncAccount,
  serializeSyncTransaction,
} from '../../services/syncEvents';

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

function decryptBackupJson(
  envelope: {
    salt: string;
    iv: string;
    tag: string;
    ciphertext: string;
  },
  passphrase: string
): string {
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

interface BackupSnapshot {
  schemaVersion: number;
  workspace: { id?: string; name?: string; currency: string; timezone?: string };
  counts: { accounts: number; transactions: number };
  accounts?: Array<{
    id: string;
    type: string;
    label: string;
    openingBalanceMinor: string;
    openingDate: string;
  }>;
  transactions?: Array<{
    id: string;
    accountId: string;
    kind: string;
    amountMinor: string;
    currency: string;
    occurredOn: string;
    merchant: string;
    categoryId: string;
  }>;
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

    const snapshot: BackupSnapshot = {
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

  // POST /api/v1/backups/restore (validates, previews, and persists when confirm=true)
  router.post('/restore', async (req: AuthenticatedRequest, res: Response) => {
    const parsed = z
      .object({
        workspaceId: z.string().min(1).optional(),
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

    let decoded: BackupSnapshot;
    try {
      const jsonStr = decryptBackupJson(parsed.data.backup, parsed.data.passphrase);
      decoded = JSON.parse(jsonStr);
      if (decoded.schemaVersion !== 1 || !decoded.workspace?.currency) {
        throw new Error('Unsupported backup schema');
      }
    } catch {
      return sendError(req, res, 400, 'VALIDATION_ERROR', 'Invalid passphrase or corrupted backup');
    }

    if (!parsed.data.confirm) {
      return sendSuccess(req, res, {
        validated: true,
        applied: false,
        counts: decoded.counts,
        currency: decoded.workspace.currency,
      });
    }

    const ws = parsed.data.workspaceId
      ? await WorkspaceModel.findOne({ _id: parsed.data.workspaceId, ownerId: req.userId })
      : await WorkspaceModel.findOne({ ownerId: req.userId, isDemo: false });
    if (!ws) return sendError(req, res, 404, 'NOT_FOUND', 'Target workspace not found');

    if (ws.currency !== decoded.workspace.currency) {
      return sendError(
        req,
        res,
        422,
        'RULE_VIOLATION',
        `Backup currency (${decoded.workspace.currency}) does not match workspace currency (${ws.currency})`
      );
    }

    const backupHash = crypto
      .createHash('sha256')
      .update(parsed.data.backup.ciphertext)
      .digest('hex')
      .slice(0, 16);

    const accountMap = new Map<string, string>();
    let restoredAccounts = 0;
    for (const acc of decoded.accounts ?? []) {
      const mKey = `backup:${String(ws._id)}:${backupHash}:acc:${acc.id}`;
      let doc = await FinancialAccountModel.findOne({ migrationKey: mKey });
      if (!doc) {
        doc = await FinancialAccountModel.create({
          workspaceId: ws._id,
          ownerId: req.userId,
          type: acc.type,
          label: acc.label,
          currency: ws.currency,
          openingBalanceMinor: acc.openingBalanceMinor,
          openingDate: acc.openingDate,
          revision: 1,
          migrationKey: mKey,
        });
        await recordSyncChange({
          workspaceId: ws._id,
          ownerId: req.userId,
          entityType: 'account',
          entityId: String(doc._id),
          operation: 'upsert',
          revision: 1,
          payload: serializeSyncAccount(doc.toObject()),
        });
        restoredAccounts += 1;
      }
      accountMap.set(acc.id, String(doc._id));
    }

    let restoredTransactions = 0;
    for (const tx of decoded.transactions ?? []) {
      const targetAccountId = accountMap.get(tx.accountId);
      if (!targetAccountId) continue;
      const mKey = `backup:${String(ws._id)}:${backupHash}:tx:${tx.id}`;
      let doc = await LedgerTransactionModel.findOne({ migrationKey: mKey });
      if (!doc) {
        doc = await LedgerTransactionModel.create({
          workspaceId: ws._id,
          ownerId: req.userId,
          accountId: targetAccountId,
          kind: tx.kind,
          amountMinor: tx.amountMinor,
          currency: tx.currency,
          occurredOn: tx.occurredOn,
          merchant: tx.merchant,
          categoryId: tx.categoryId,
          method: 'other',
          revision: 1,
          migrationKey: mKey,
        });
        await recordSyncChange({
          workspaceId: ws._id,
          ownerId: req.userId,
          entityType: 'transaction',
          entityId: String(doc._id),
          operation: 'upsert',
          revision: 1,
          payload: serializeSyncTransaction(doc.toObject()),
        });
        restoredTransactions += 1;
      }
    }

    return sendSuccess(req, res, {
      validated: true,
      applied: true,
      counts: { accounts: restoredAccounts, transactions: restoredTransactions },
      currency: ws.currency,
    });
  });

  // POST /api/v1/backups/selective-delete (supports scoped date/account filters)
  router.post('/selective-delete', async (req: AuthenticatedRequest, res: Response) => {
    const parsed = z
      .object({
        workspaceId: z.string().min(1),
        from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        toExclusive: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        accountId: z.string().min(1).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) return sendError(req, res, 400, 'VALIDATION_ERROR', 'Valid workspaceId and scope required');

    const ws = await WorkspaceModel.findOne({ _id: parsed.data.workspaceId, ownerId: req.userId });
    if (!ws) return sendError(req, res, 404, 'NOT_FOUND', 'Workspace not found');

    const filter: Record<string, unknown> = { workspaceId: ws._id, ownerId: req.userId };
    if (parsed.data.accountId) filter.accountId = parsed.data.accountId;
    if (parsed.data.from || parsed.data.toExclusive) {
      const range: Record<string, string> = {};
      if (parsed.data.from) range.$gte = parsed.data.from;
      if (parsed.data.toExclusive) range.$lt = parsed.data.toExclusive;
      filter.occurredOn = range;
    }

    const targets = await LedgerTransactionModel.find(filter).select('_id revision');
    const del = await LedgerTransactionModel.deleteMany(filter);
    for (const t of targets) {
      await recordSyncChange({
        workspaceId: ws._id,
        ownerId: req.userId,
        entityType: 'transaction',
        entityId: String(t._id),
        operation: 'tombstone',
        revision: (t.revision ?? 1) + 1,
        payload: { id: String(t._id), revision: (t.revision ?? 1) + 1 },
      });
    }

    return sendSuccess(req, res, { deletedTransactions: del.deletedCount ?? 0 });
  });

  return router;
}
