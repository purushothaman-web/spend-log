import mongoose, { Schema, Document } from 'mongoose';

export interface ICommandReceipt extends Document {
  workspaceId: mongoose.Types.ObjectId;
  ownerId: mongoose.Types.ObjectId;
  commandId: string;
  fingerprint: string;
  statusCode: number;
  responseBody: string;
}

const CommandReceiptSchema = new Schema<ICommandReceipt>(
  {
    workspaceId: { type: Schema.Types.ObjectId, required: true },
    ownerId: { type: Schema.Types.ObjectId, required: true },
    commandId: { type: String, required: true },
    fingerprint: { type: String, required: true },
    statusCode: { type: Number, required: true },
    responseBody: { type: String, required: true },
  },
  { timestamps: true }
);
CommandReceiptSchema.index({ workspaceId: 1, commandId: 1 }, { unique: true });

export interface IRevisionLog extends Document {
  workspaceId: mongoose.Types.ObjectId;
  ownerId: mongoose.Types.ObjectId;
  entityType: 'transaction' | 'account' | 'import' | 'contact';
  entityId: string;
  action: 'create' | 'update' | 'delete' | 'restore' | 'adjust' | 'rollback';
  revision: number;
  beforeSnapshot?: Record<string, unknown> | null;
  afterSnapshot?: Record<string, unknown> | null;
  source: 'web' | 'import' | 'smart_entry' | 'api';
  reason?: string;
}

const RevisionLogSchema = new Schema<IRevisionLog>(
  {
    workspaceId: { type: Schema.Types.ObjectId, required: true, index: true },
    ownerId: { type: Schema.Types.ObjectId, required: true },
    entityType: { type: String, enum: ['transaction', 'account', 'import', 'contact'], required: true },
    entityId: { type: String, required: true, index: true },
    action: { type: String, enum: ['create', 'update', 'delete', 'restore', 'adjust', 'rollback'], required: true },
    revision: { type: Number, required: true },
    beforeSnapshot: { type: Schema.Types.Mixed, default: null },
    afterSnapshot: { type: Schema.Types.Mixed, default: null },
    source: { type: String, enum: ['web', 'import', 'smart_entry', 'api'], default: 'web' },
    reason: { type: String, default: '' },
  },
  { timestamps: true }
);

export interface IMerchantRule extends Document {
  workspaceId: mongoose.Types.ObjectId;
  ownerId: mongoose.Types.ObjectId;
  name: string;
  merchantPattern: string;
  minAmountMinor?: string | null;
  maxAmountMinor?: string | null;
  assignCategoryId: string;
  normalizeMerchantTo?: string;
  priority: number;
  enabled: boolean;
}

const MerchantRuleSchema = new Schema<IMerchantRule>(
  {
    workspaceId: { type: Schema.Types.ObjectId, required: true, index: true },
    ownerId: { type: Schema.Types.ObjectId, required: true },
    name: { type: String, required: true, trim: true },
    merchantPattern: { type: String, required: true, trim: true },
    minAmountMinor: { type: String, default: null },
    maxAmountMinor: { type: String, default: null },
    assignCategoryId: { type: String, required: true, trim: true },
    normalizeMerchantTo: { type: String, trim: true, default: '' },
    priority: { type: Number, default: 100 },
    enabled: { type: Boolean, default: true },
  },
  { timestamps: true }
);

export interface IContact extends Document {
  workspaceId: mongoose.Types.ObjectId;
  ownerId: mongoose.Types.ObjectId;
  name: string;
  note?: string;
  /** Positive = they owe owner (receivable), Negative = owner owes them (payable) */
  netBalanceMinor: string;
  revision: number;
}

const ContactSchema = new Schema<IContact>(
  {
    workspaceId: { type: Schema.Types.ObjectId, required: true, index: true },
    ownerId: { type: Schema.Types.ObjectId, required: true },
    name: { type: String, required: true, trim: true },
    note: { type: String, default: '' },
    netBalanceMinor: { type: String, default: '0' },
    revision: { type: Number, default: 1 },
  },
  { timestamps: true }
);

export interface ISplitShare extends Document {
  workspaceId: mongoose.Types.ObjectId;
  ownerId: mongoose.Types.ObjectId;
  transactionId: mongoose.Types.ObjectId;
  contactId: mongoose.Types.ObjectId;
  shareMinor: string;
  settledMinor: string;
}

const SplitShareSchema = new Schema<ISplitShare>(
  {
    workspaceId: { type: Schema.Types.ObjectId, required: true, index: true },
    ownerId: { type: Schema.Types.ObjectId, required: true },
    transactionId: { type: Schema.Types.ObjectId, required: true, index: true },
    contactId: { type: Schema.Types.ObjectId, required: true, index: true },
    shareMinor: { type: String, required: true },
    settledMinor: { type: String, default: '0' },
  },
  { timestamps: true }
);

export interface IImportBatch extends Document {
  workspaceId: mongoose.Types.ObjectId;
  ownerId: mongoose.Types.ObjectId;
  accountId: mongoose.Types.ObjectId;
  fileFingerprint: string;
  fileName: string;
  openingMinor: string;
  closingMinor: string;
  status: 'preview' | 'committed' | 'rolled_back';
  committedTxIds: string[];
}

const ImportBatchSchema = new Schema<IImportBatch>(
  {
    workspaceId: { type: Schema.Types.ObjectId, required: true, index: true },
    ownerId: { type: Schema.Types.ObjectId, required: true },
    accountId: { type: Schema.Types.ObjectId, required: true },
    fileFingerprint: { type: String, required: true },
    fileName: { type: String, required: true },
    openingMinor: { type: String, default: '0' },
    closingMinor: { type: String, default: '0' },
    status: { type: String, enum: ['preview', 'committed', 'rolled_back'], default: 'preview' },
    committedTxIds: { type: [String], default: [] },
  },
  { timestamps: true }
);

export interface IValuationSnapshot extends Document {
  workspaceId: mongoose.Types.ObjectId;
  ownerId: mongoose.Types.ObjectId;
  accountId: mongoose.Types.ObjectId;
  asOf: string;
  valuationMinor: string;
  contributionDeltaMinor: string;
  note?: string;
}

const ValuationSnapshotSchema = new Schema<IValuationSnapshot>(
  {
    workspaceId: { type: Schema.Types.ObjectId, required: true, index: true },
    ownerId: { type: Schema.Types.ObjectId, required: true },
    accountId: { type: Schema.Types.ObjectId, required: true, index: true },
    asOf: { type: String, required: true },
    valuationMinor: { type: String, required: true },
    contributionDeltaMinor: { type: String, default: '0' },
    note: { type: String, default: '' },
  },
  { timestamps: true }
);

export interface IAttachment extends Document {
  workspaceId: mongoose.Types.ObjectId;
  ownerId: mongoose.Types.ObjectId;
  transactionId?: mongoose.Types.ObjectId | null;
  mimeType: string;
  sizeBytes: number;
  dataBase64: string;
}

const AttachmentSchema = new Schema<IAttachment>(
  {
    workspaceId: { type: Schema.Types.ObjectId, required: true, index: true },
    ownerId: { type: Schema.Types.ObjectId, required: true },
    transactionId: { type: Schema.Types.ObjectId, default: null },
    mimeType: { type: String, required: true },
    sizeBytes: { type: Number, required: true },
    dataBase64: { type: String, required: true },
  },
  { timestamps: true }
);

export const CommandReceiptModel =
  mongoose.models.CommandReceipt ||
  mongoose.model<ICommandReceipt>('CommandReceipt', CommandReceiptSchema);

export const RevisionLogModel =
  mongoose.models.RevisionLog ||
  mongoose.model<IRevisionLog>('RevisionLog', RevisionLogSchema);

export const MerchantRuleModel =
  mongoose.models.MerchantRule ||
  mongoose.model<IMerchantRule>('MerchantRule', MerchantRuleSchema);

export const ContactModel =
  mongoose.models.Contact || mongoose.model<IContact>('Contact', ContactSchema);

export const SplitShareModel =
  mongoose.models.SplitShare ||
  mongoose.model<ISplitShare>('SplitShare', SplitShareSchema);

export const ImportBatchModel =
  mongoose.models.ImportBatch ||
  mongoose.model<IImportBatch>('ImportBatch', ImportBatchSchema);

export const ValuationSnapshotModel =
  mongoose.models.ValuationSnapshot ||
  mongoose.model<IValuationSnapshot>('ValuationSnapshot', ValuationSnapshotSchema);

export const AttachmentModel =
  mongoose.models.Attachment ||
  mongoose.model<IAttachment>('Attachment', AttachmentSchema);
