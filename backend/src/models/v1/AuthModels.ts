import mongoose, { Schema, Document } from 'mongoose';

export interface ISession extends Document {
  userId: mongoose.Types.ObjectId;
  tokenHash: string;
  deviceLabel: string;
  userAgent: string;
  ipMasked: string;
  lastActiveAt: Date;
  expiresAt: Date;
  revokedAt?: Date | null;
}

const SessionSchema = new Schema<ISession>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    tokenHash: { type: String, required: true, unique: true },
    deviceLabel: { type: String, default: 'Web Browser' },
    userAgent: { type: String, default: '' },
    ipMasked: { type: String, default: '' },
    lastActiveAt: { type: Date, default: Date.now },
    expiresAt: { type: Date, required: true, index: true },
    revokedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

export interface IAuditEvent extends Document {
  userId: mongoose.Types.ObjectId;
  kind: string;
  detail: string;
  ipMasked: string;
}

const AuditEventSchema = new Schema<IAuditEvent>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    kind: { type: String, required: true },
    detail: { type: String, default: '' },
    ipMasked: { type: String, default: '' },
  },
  { timestamps: true }
);

export const SessionModel =
  mongoose.models.Session || mongoose.model<ISession>('Session', SessionSchema);

export const AuditEventModel =
  mongoose.models.AuditEvent || mongoose.model<IAuditEvent>('AuditEvent', AuditEventSchema);
