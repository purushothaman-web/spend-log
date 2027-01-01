import mongoose, { Schema, Document } from 'mongoose';

export type SyncEntityType = 'transaction' | 'account' | 'budget' | 'goal';

export interface ISyncChange extends Document {
  workspaceId: mongoose.Types.ObjectId;
  ownerId: mongoose.Types.ObjectId;
  seq: number;
  entityType: SyncEntityType;
  entityId: string;
  operation: 'upsert' | 'tombstone';
  revision: number;
  payload?: Record<string, unknown> | null;
}

const SyncChangeSchema = new Schema<ISyncChange>(
  {
    workspaceId: { type: Schema.Types.ObjectId, required: true },
    ownerId: { type: Schema.Types.ObjectId, required: true },
    seq: { type: Number, required: true },
    entityType: {
      type: String,
      enum: ['transaction', 'account', 'budget', 'goal'],
      required: true,
    },
    entityId: { type: String, required: true },
    operation: { type: String, enum: ['upsert', 'tombstone'], required: true },
    revision: { type: Number, required: true },
    payload: { type: Schema.Types.Mixed, default: null },
  },
  { timestamps: true }
);
SyncChangeSchema.index({ workspaceId: 1, seq: 1 }, { unique: true });

export interface ISyncOpReceipt extends Document {
  workspaceId: mongoose.Types.ObjectId;
  operationId: string;
  status: 'accepted' | 'rejected' | 'conflict';
  revision: number;
  entityId: string;
  payloadHash?: string | null;
}

const SyncOpReceiptSchema = new Schema<ISyncOpReceipt>(
  {
    workspaceId: { type: Schema.Types.ObjectId, required: true },
    operationId: { type: String, required: true },
    status: { type: String, enum: ['accepted', 'rejected', 'conflict'], required: true },
    revision: { type: Number, required: true },
    entityId: { type: String, required: true },
    payloadHash: { type: String, default: null },
  },
  { timestamps: true }
);
SyncOpReceiptSchema.index({ workspaceId: 1, operationId: 1 }, { unique: true });

export interface INotificationPreference extends Document {
  userId: mongoose.Types.ObjectId;
  inAppEnabled: boolean;
  browserEnabled: boolean;
  emailDigest: 'off' | 'daily' | 'weekly' | 'monthly';
  quietStartHour: number;
  quietEndHour: number;
}

const NotificationPreferenceSchema = new Schema<INotificationPreference>(
  {
    userId: { type: Schema.Types.ObjectId, required: true, unique: true },
    inAppEnabled: { type: Boolean, default: true },
    browserEnabled: { type: Boolean, default: false },
    emailDigest: { type: String, enum: ['off', 'daily', 'weekly', 'monthly'], default: 'weekly' },
    quietStartHour: { type: Number, default: 22 },
    quietEndHour: { type: Number, default: 7 },
  },
  { timestamps: true }
);

export const SyncChangeModel =
  mongoose.models.SyncChange || mongoose.model<ISyncChange>('SyncChange', SyncChangeSchema);

export const SyncOpReceiptModel =
  mongoose.models.SyncOpReceipt ||
  mongoose.model<ISyncOpReceipt>('SyncOpReceipt', SyncOpReceiptSchema);

export const NotificationPreferenceModel =
  mongoose.models.NotificationPreference ||
  mongoose.model<INotificationPreference>('NotificationPreference', NotificationPreferenceSchema);
