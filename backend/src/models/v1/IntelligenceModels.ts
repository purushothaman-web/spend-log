import mongoose, { Schema, Document } from 'mongoose';

export interface IScenario extends Document {
  workspaceId: mongoose.Types.ObjectId;
  ownerId: mongoose.Types.ObjectId;
  name: string;
  horizonDays: number;
  dailyVariableSpendMinor: string;
  baselineCloseMinor: string;
  scenarioCloseMinor: string;
  lowestScenarioMinor: string;
  events: Array<{
    id: string;
    kind: string;
    label: string;
    occurredOn: string;
    deltaMinor: string;
  }>;
  sourceWatermark: number;
}

const ScenarioSchema = new Schema<IScenario>(
  {
    workspaceId: { type: Schema.Types.ObjectId, required: true, index: true },
    ownerId: { type: Schema.Types.ObjectId, required: true },
    name: { type: String, required: true, trim: true },
    horizonDays: { type: Number, required: true },
    dailyVariableSpendMinor: { type: String, default: '35000' },
    baselineCloseMinor: { type: String, required: true },
    scenarioCloseMinor: { type: String, required: true },
    lowestScenarioMinor: { type: String, required: true },
    events: [
      {
        id: { type: String, required: true },
        kind: { type: String, required: true },
        label: { type: String, required: true },
        occurredOn: { type: String, required: true },
        deltaMinor: { type: String, required: true },
      },
    ],
    sourceWatermark: { type: Number, default: 1 },
  },
  { timestamps: true }
);

export interface IForecastSnapshot extends Document {
  workspaceId: mongoose.Types.ObjectId;
  ownerId: mongoose.Types.ObjectId;
  name: string;
  startDay: string;
  targetEndDay: string;
  horizonDays: number;
  predictedCloseMinor: string;
  currency: string;
  engineVersion: string;
  sourceWatermark: number;
}

const ForecastSnapshotSchema = new Schema<IForecastSnapshot>(
  {
    workspaceId: { type: Schema.Types.ObjectId, required: true, index: true },
    ownerId: { type: Schema.Types.ObjectId, required: true },
    name: { type: String, required: true, trim: true },
    startDay: { type: String, required: true },
    targetEndDay: { type: String, required: true },
    horizonDays: { type: Number, required: true },
    predictedCloseMinor: { type: String, required: true },
    currency: { type: String, required: true },
    engineVersion: { type: String, default: 'v1.0' },
    sourceWatermark: { type: Number, default: 1 },
  },
  { timestamps: true }
);

export interface IInboxDismissal extends Document {
  workspaceId: mongoose.Types.ObjectId;
  ownerId: mongoose.Types.ObjectId;
  evidenceKey: string;
  evidenceSignature: string;
  status: 'dismissed' | 'confirmed';
}

const InboxDismissalSchema = new Schema<IInboxDismissal>(
  {
    workspaceId: { type: Schema.Types.ObjectId, required: true },
    ownerId: { type: Schema.Types.ObjectId, required: true },
    evidenceKey: { type: String, required: true },
    evidenceSignature: { type: String, required: true },
    status: { type: String, enum: ['dismissed', 'confirmed'], required: true },
  },
  { timestamps: true }
);
InboxDismissalSchema.index({ workspaceId: 1, evidenceKey: 1 }, { unique: true });

export const ScenarioModel =
  mongoose.models.Scenario || mongoose.model<IScenario>('Scenario', ScenarioSchema);

export const ForecastSnapshotModel =
  mongoose.models.ForecastSnapshot ||
  mongoose.model<IForecastSnapshot>('ForecastSnapshot', ForecastSnapshotSchema);

export const InboxDismissalModel =
  mongoose.models.InboxDismissal ||
  mongoose.model<IInboxDismissal>('InboxDismissal', InboxDismissalSchema);
