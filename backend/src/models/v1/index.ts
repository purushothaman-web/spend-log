import mongoose, { Schema, Document } from 'mongoose';

export interface IWorkspace extends Document {
  ownerId: mongoose.Types.ObjectId;
  name: string;
  currency: string;
  timezone: string;
  cycleType: 'calendar_month' | 'salary_cycle' | 'weekly' | 'custom';
  cycleAnchorDay: number;
  persona: 'salaried' | 'student' | 'freelance';
  isDemo: boolean;
  revision: number;
  syncSeq: number;
  migrationKey?: string;
}

const WorkspaceSchema = new Schema<IWorkspace>(
  {
    ownerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    name: { type: String, required: true, trim: true },
    currency: { type: String, required: true, default: 'INR' },
    timezone: { type: String, required: true, default: 'Asia/Kolkata' },
    cycleType: {
      type: String,
      enum: ['calendar_month', 'salary_cycle', 'weekly', 'custom'],
      default: 'calendar_month',
    },
    cycleAnchorDay: { type: Number, default: 1, min: 1, max: 31 },
    persona: {
      type: String,
      enum: ['salaried', 'student', 'freelance'],
      default: 'salaried',
    },
    isDemo: { type: Boolean, default: false },
    revision: { type: Number, default: 1 },
    syncSeq: { type: Number, default: 0 },
    migrationKey: { type: String, unique: true, sparse: true },
  },
  { timestamps: true }
);

export interface IFinancialAccount extends Document {
  workspaceId: mongoose.Types.ObjectId;
  ownerId: mongoose.Types.ObjectId;
  type: 'bank' | 'cash' | 'wallet' | 'credit_card' | 'savings' | 'investment' | 'loan' | 'lending';
  label: string;
  currency: string;
  openingBalanceMinor: string;
  openingDate: string;
  archivedAt?: Date | null;
  revision: number;
  migrationKey?: string;
}

const FinancialAccountSchema = new Schema<IFinancialAccount>(
  {
    workspaceId: { type: Schema.Types.ObjectId, ref: 'Workspace', required: true, index: true },
    ownerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    type: {
      type: String,
      enum: ['bank', 'cash', 'wallet', 'credit_card', 'savings', 'investment', 'loan', 'lending'],
      default: 'bank',
    },
    label: { type: String, required: true, trim: true },
    currency: { type: String, required: true, default: 'INR' },
    openingBalanceMinor: { type: String, required: true, default: '0' },
    openingDate: { type: String, required: true },
    archivedAt: { type: Date, default: null },
    revision: { type: Number, default: 1 },
    migrationKey: { type: String, unique: true, sparse: true },
  },
  { timestamps: true }
);

export interface ILedgerTransaction extends Document {
  workspaceId: mongoose.Types.ObjectId;
  ownerId: mongoose.Types.ObjectId;
  accountId: mongoose.Types.ObjectId;
  targetAccountId?: mongoose.Types.ObjectId | null;
  kind:
    | 'expense'
    | 'income'
    | 'transfer'
    | 'refund'
    | 'reimbursement'
    | 'split'
    | 'adjustment'
    | 'lend'
    | 'borrow'
    | 'repayment';
  amountMinor: string;
  currency: string;
  occurredOn: string;
  merchant: string;
  categoryId: string;
  method: 'upi' | 'card' | 'cash' | 'bank_transfer' | 'net_banking' | 'other';
  tags: string[];
  notes: string;
  suggestedRecurrenceInterval?: string | null;
  revision: number;
  deletedAt?: Date | null;
  commandId?: string;
  migrationKey?: string;
  migrationBatchId?: string;
}

const LedgerTransactionSchema = new Schema<ILedgerTransaction>(
  {
    workspaceId: { type: Schema.Types.ObjectId, ref: 'Workspace', required: true },
    ownerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    accountId: { type: Schema.Types.ObjectId, ref: 'FinancialAccount', required: true },
    targetAccountId: { type: Schema.Types.ObjectId, ref: 'FinancialAccount', default: null },
    kind: {
      type: String,
      enum: [
        'expense',
        'income',
        'transfer',
        'refund',
        'reimbursement',
        'split',
        'adjustment',
        'lend',
        'borrow',
        'repayment',
      ],
      required: true,
    },
    amountMinor: { type: String, required: true },
    currency: { type: String, required: true, default: 'INR' },
    occurredOn: { type: String, required: true },
    merchant: { type: String, required: true, trim: true },
    categoryId: { type: String, required: true, trim: true },
    method: {
      type: String,
      enum: ['upi', 'card', 'cash', 'bank_transfer', 'net_banking', 'other'],
      default: 'other',
    },
    tags: { type: [String], default: [] },
    notes: { type: String, default: '' },
    suggestedRecurrenceInterval: { type: String, default: null },
    revision: { type: Number, default: 1 },
    deletedAt: { type: Date, default: null },
    commandId: { type: String },
    migrationKey: { type: String, unique: true, sparse: true },
    migrationBatchId: { type: String, index: true },
  },
  { timestamps: true }
);

LedgerTransactionSchema.index({ workspaceId: 1, occurredOn: -1, _id: -1 });
LedgerTransactionSchema.index({ workspaceId: 1, accountId: 1, occurredOn: -1 });
LedgerTransactionSchema.index(
  { workspaceId: 1, commandId: 1 },
  { unique: true, partialFilterExpression: { commandId: { $type: 'string' } } }
);

export interface IMigrationCheckpoint extends Document {
  batchId: string;
  mode: 'dry-run' | 'apply' | 'rollback';
  status: 'completed' | 'rolled_back';
  processedCount: number;
  quarantinedCount: number;
  skippedCount: number;
}

const MigrationCheckpointSchema = new Schema<IMigrationCheckpoint>(
  {
    batchId: { type: String, required: true, unique: true },
    mode: { type: String, enum: ['dry-run', 'apply', 'rollback'], required: true },
    status: { type: String, enum: ['completed', 'rolled_back'], required: true },
    processedCount: { type: Number, default: 0 },
    quarantinedCount: { type: Number, default: 0 },
    skippedCount: { type: Number, default: 0 },
  },
  { timestamps: true }
);

export interface IMigrationQuarantine extends Document {
  migrationKey: string;
  migrationBatchId: string;
  sourceCollection: 'expenses' | 'incomes';
  legacyId: string;
  ownerId?: string;
  reason: string;
  rawAmount?: string;
  rawDate?: string;
}

const MigrationQuarantineSchema = new Schema<IMigrationQuarantine>(
  {
    migrationKey: { type: String, required: true, unique: true },
    migrationBatchId: { type: String, required: true, index: true },
    sourceCollection: { type: String, enum: ['expenses', 'incomes'], required: true },
    legacyId: { type: String, required: true },
    ownerId: { type: String },
    reason: { type: String, required: true },
    rawAmount: { type: String },
    rawDate: { type: String },
  },
  { timestamps: true }
);

export const WorkspaceModel =
  mongoose.models.Workspace || mongoose.model<IWorkspace>('Workspace', WorkspaceSchema);

export const FinancialAccountModel =
  mongoose.models.FinancialAccount ||
  mongoose.model<IFinancialAccount>('FinancialAccount', FinancialAccountSchema);

export const LedgerTransactionModel =
  mongoose.models.LedgerTransaction ||
  mongoose.model<ILedgerTransaction>('LedgerTransaction', LedgerTransactionSchema);

export const MigrationCheckpointModel =
  mongoose.models.MigrationCheckpoint ||
  mongoose.model<IMigrationCheckpoint>('MigrationCheckpoint', MigrationCheckpointSchema);

export const MigrationQuarantineModel =
  mongoose.models.MigrationQuarantine ||
  mongoose.model<IMigrationQuarantine>('MigrationQuarantine', MigrationQuarantineSchema);
