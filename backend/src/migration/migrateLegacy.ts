import mongoose from 'mongoose';
import {
  WorkspaceModel,
  FinancialAccountModel,
  LedgerTransactionModel,
  MigrationCheckpointModel,
  MigrationQuarantineModel,
} from '../models/v1';

export type MigrationMode = 'dry-run' | 'apply' | 'rollback';

export interface OwnerTotals {
  ownerId: string;
  legacyExpenseMinor: string;
  legacyIncomeMinor: string;
  v1ExpenseMinor: string;
  v1IncomeMinor: string;
  migratedCount: number;
  quarantinedCount: number;
}

export interface QuarantinedRecord {
  migrationKey: string;
  sourceCollection: 'expenses' | 'incomes';
  legacyId: string;
  ownerId?: string;
  reason: string;
}

export interface MigrationReport {
  batchId: string;
  mode: MigrationMode;
  ownerTotals: Record<string, OwnerTotals>;
  quarantined: QuarantinedRecord[];
  migratedCount: number;
  skippedDuplicates: number;
  rolledBackCount: number;
}

export interface LegacyBudgetPreview {
  eligible: boolean;
  amountMinor?: string;
  reason?: string;
}

/**
 * Converts a legacy Number amount via decimal string without float arithmetic.
 * Returns null if non-positive, NaN, exponent notation, or > 2 fractional digits.
 */
export function parseLegacyAmountToMinor(raw: unknown, scale = 2): bigint | null {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return null;
  const str = raw.toString().trim();
  if (!str || /[eE]/.test(str)) return null;
  const match = /^(\d+)(?:\.(\d+))?$/.exec(str);
  if (!match) return null;
  const frac = match[2] ?? '';
  if (frac.length > scale) return null;
  const minor = BigInt(match[1] + frac.padEnd(scale, '0'));
  return minor > 0n ? minor : null;
}

/**
 * Formats a legacy Date into an ISO local day (YYYY-MM-DD) in the target timezone.
 * Returns null if the Date is invalid or out of reasonable bounds.
 */
export function formatLegacyDateToLocalDay(raw: unknown, timezone = 'Asia/Kolkata'): string | null {
  if (!raw) return null;
  const d = raw instanceof Date ? raw : new Date(String(raw));
  if (Number.isNaN(d.getTime())) return null;
  const year = d.getUTCFullYear();
  if (year < 1970 || year > 2100) return null;

  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(d);
  const y = parts.find((p) => p.type === 'year')?.value;
  const m = parts.find((p) => p.type === 'month')?.value;
  const day = parts.find((p) => p.type === 'day')?.value;
  if (!y || !m || !day) return null;
  return `${y}-${m}-${day}`;
}

/**
 * Never silently imports a stale browser localStorage budget into an owner's workspace.
 * Validates and returns a preview for explicit user adoption.
 */
export function previewLegacyBudgetAdoption(rawBudget: unknown): LegacyBudgetPreview {
  const num = typeof rawBudget === 'string' ? Number(rawBudget) : rawBudget;
  const minor = parseLegacyAmountToMinor(num);
  if (minor === null) {
    return { eligible: false, reason: 'Invalid or non-positive legacy budget' };
  }
  return { eligible: true, amountMinor: minor.toString() };
}

export async function runLegacyMigration(options: {
  mode: MigrationMode;
  batchId?: string;
  timezone?: string;
  currency?: string;
}): Promise<MigrationReport> {
  const mode = options.mode;
  const batchId = options.batchId ?? `mig-${Date.now()}`;
  const timezone = options.timezone ?? 'Asia/Kolkata';
  const currency = options.currency ?? 'INR';

  const report: MigrationReport = {
    batchId,
    mode,
    ownerTotals: {},
    quarantined: [],
    migratedCount: 0,
    skippedDuplicates: 0,
    rolledBackCount: 0,
  };

  if (mode === 'rollback') {
    const filter = options.batchId ? { migrationBatchId: options.batchId } : { migrationKey: { $exists: true } };
    const txRes = await LedgerTransactionModel.deleteMany(filter);
    const qRes = await MigrationQuarantineModel.deleteMany(
      options.batchId ? { migrationBatchId: options.batchId } : {}
    );
    if (options.batchId) {
      await MigrationCheckpointModel.updateOne(
        { batchId: options.batchId },
        { $set: { status: 'rolled_back' } }
      );
    }
    report.rolledBackCount = (txRes.deletedCount ?? 0) + (qRes.deletedCount ?? 0);
    return report;
  }

  const db = mongoose.connection.db;
  if (!db) {
    throw new Error('MongoDB connection is not active');
  }

  const users = await db.collection('users').find({}).toArray();
  const validUserIds = new Set(users.map((u) => String(u._id)));

  const workspaceMap = new Map<string, mongoose.Types.ObjectId>();
  const accountMap = new Map<string, mongoose.Types.ObjectId>();

  const ensureOwnerScaffold = async (ownerId: string) => {
    if (workspaceMap.has(ownerId) && accountMap.has(ownerId)) {
      return {
        workspaceId: workspaceMap.get(ownerId)!,
        accountId: accountMap.get(ownerId)!,
      };
    }

    const wsKey = `${ownerId}:default-workspace`;
    let ws = await WorkspaceModel.findOne({ migrationKey: wsKey });
    if (!ws && mode === 'apply') {
      ws = await WorkspaceModel.create({
        ownerId: new mongoose.Types.ObjectId(ownerId),
        name: 'Personal',
        currency,
        timezone,
        cycleType: 'calendar_month',
        cycleAnchorDay: 1,
        persona: 'salaried',
        isDemo: false,
        migrationKey: wsKey,
      });
    }

    const accKey = `${ownerId}:default-account`;
    let acc = await FinancialAccountModel.findOne({ migrationKey: accKey });
    if (!acc && mode === 'apply' && ws) {
      acc = await FinancialAccountModel.create({
        workspaceId: ws._id,
        ownerId: new mongoose.Types.ObjectId(ownerId),
        type: 'bank',
        label: 'Primary Account',
        currency,
        openingBalanceMinor: '0',
        openingDate: '1970-01-01',
        migrationKey: accKey,
      });
    }

    const wsId = ws?._id ?? new mongoose.Types.ObjectId();
    const accId = acc?._id ?? new mongoose.Types.ObjectId();
    workspaceMap.set(ownerId, wsId);
    accountMap.set(ownerId, accId);
    return { workspaceId: wsId, accountId: accId };
  };

  const ensureTotals = (ownerId: string): OwnerTotals => {
    if (!report.ownerTotals[ownerId]) {
      report.ownerTotals[ownerId] = {
        ownerId,
        legacyExpenseMinor: '0',
        legacyIncomeMinor: '0',
        v1ExpenseMinor: '0',
        v1IncomeMinor: '0',
        migratedCount: 0,
        quarantinedCount: 0,
      };
    }
    return report.ownerTotals[ownerId];
  };

  const processCollection = async (
    sourceCollection: 'expenses' | 'incomes',
    kind: 'expense' | 'income'
  ) => {
    const docs = await db.collection(sourceCollection).find({}).toArray();
    for (const doc of docs) {
      const legacyId = String(doc._id);
      const ownerId = doc.user ? String(doc.user) : '';
      const migrationKey = `${ownerId || 'missing'}:${sourceCollection}:${legacyId}`;

      if (!ownerId || !validUserIds.has(ownerId)) {
        const q: QuarantinedRecord = {
          migrationKey,
          sourceCollection,
          legacyId,
          ownerId: ownerId || undefined,
          reason: 'Missing or unknown owner',
        };
        report.quarantined.push(q);
        if (mode === 'apply') {
          await MigrationQuarantineModel.updateOne(
            { migrationKey },
            {
              $setOnInsert: {
                ...q,
                migrationBatchId: batchId,
                rawAmount: String(doc.amount ?? ''),
                rawDate: String(doc.date ?? ''),
              },
            },
            { upsert: true }
          );
        }
        continue;
      }

      const totals = ensureTotals(ownerId);
      const amountMinor = parseLegacyAmountToMinor(doc.amount);
      const occurredOn = formatLegacyDateToLocalDay(doc.date, timezone);

      if (amountMinor === null || occurredOn === null) {
        const reason =
          amountMinor === null ? 'Unsupported or fractional amount' : 'Invalid legacy date';
        const q: QuarantinedRecord = {
          migrationKey,
          sourceCollection,
          legacyId,
          ownerId,
          reason,
        };
        report.quarantined.push(q);
        totals.quarantinedCount += 1;
        if (mode === 'apply') {
          await MigrationQuarantineModel.updateOne(
            { migrationKey },
            {
              $setOnInsert: {
                ...q,
                migrationBatchId: batchId,
                rawAmount: String(doc.amount ?? ''),
                rawDate: String(doc.date ?? ''),
              },
            },
            { upsert: true }
          );
        }
        continue;
      }

      if (kind === 'expense') {
        totals.legacyExpenseMinor = (BigInt(totals.legacyExpenseMinor) + amountMinor).toString();
      } else {
        totals.legacyIncomeMinor = (BigInt(totals.legacyIncomeMinor) + amountMinor).toString();
      }

      const existing = await LedgerTransactionModel.findOne({ migrationKey });
      if (existing) {
        report.skippedDuplicates += 1;
        if (kind === 'expense') {
          totals.v1ExpenseMinor = (
            BigInt(totals.v1ExpenseMinor) + BigInt(existing.amountMinor)
          ).toString();
        } else {
          totals.v1IncomeMinor = (
            BigInt(totals.v1IncomeMinor) + BigInt(existing.amountMinor)
          ).toString();
        }
        continue;
      }

      const { workspaceId, accountId } = await ensureOwnerScaffold(ownerId);
      if (mode === 'apply') {
        await LedgerTransactionModel.create({
          workspaceId,
          ownerId: new mongoose.Types.ObjectId(ownerId),
          accountId,
          kind,
          amountMinor: amountMinor.toString(),
          currency,
          occurredOn,
          merchant: String(doc.title || 'Legacy entry').trim(),
          categoryId: String(doc.category || 'general').trim(),
          method: 'other',
          tags: [],
          notes: '',
          suggestedRecurrenceInterval: doc.isRecurring ? String(doc.recurrenceInterval || 'monthly') : null,
          revision: 1,
          migrationKey,
          migrationBatchId: batchId,
        });
      }

      if (kind === 'expense') {
        totals.v1ExpenseMinor = (BigInt(totals.v1ExpenseMinor) + amountMinor).toString();
      } else {
        totals.v1IncomeMinor = (BigInt(totals.v1IncomeMinor) + amountMinor).toString();
      }
      totals.migratedCount += 1;
      report.migratedCount += 1;
    }
  };

  await processCollection('expenses', 'expense');
  await processCollection('incomes', 'income');

  if (mode === 'apply') {
    await MigrationCheckpointModel.updateOne(
      { batchId },
      {
        $set: {
          mode,
          status: 'completed',
          processedCount: report.migratedCount,
          quarantinedCount: report.quarantined.length,
          skippedCount: report.skippedDuplicates,
        },
      },
      { upsert: true }
    );
  }

  return report;
}
