import mongoose, { Schema, Document } from 'mongoose';

export interface IBudget extends Document {
  workspaceId: mongoose.Types.ObjectId;
  ownerId: mongoose.Types.ObjectId;
  cycleKey: string;
  cycleType: 'weekly' | 'monthly' | 'category' | 'custom';
  categoryId: string;
  limitMinor: string;
  rolloverEnabled: boolean;
  rolloverMinor: string;
  revision: number;
}

const BudgetSchema = new Schema<IBudget>(
  {
    workspaceId: { type: Schema.Types.ObjectId, required: true },
    ownerId: { type: Schema.Types.ObjectId, required: true },
    cycleKey: { type: String, required: true },
    cycleType: { type: String, enum: ['weekly', 'monthly', 'category', 'custom'], default: 'monthly' },
    categoryId: { type: String, required: true },
    limitMinor: { type: String, required: true },
    rolloverEnabled: { type: Boolean, default: false },
    rolloverMinor: { type: String, default: '0' },
    revision: { type: Number, default: 1 },
  },
  { timestamps: true }
);
BudgetSchema.index({ workspaceId: 1, cycleKey: 1, categoryId: 1 }, { unique: true });

export interface IAllocationTemplate extends Document {
  workspaceId: mongoose.Types.ObjectId;
  ownerId: mongoose.Types.ObjectId;
  name: string;
  buckets: Array<{ label: string; categoryId: string; percentage: number }>;
}

const AllocationTemplateSchema = new Schema<IAllocationTemplate>(
  {
    workspaceId: { type: Schema.Types.ObjectId, required: true, index: true },
    ownerId: { type: Schema.Types.ObjectId, required: true },
    name: { type: String, required: true },
    buckets: [
      {
        label: { type: String, required: true },
        categoryId: { type: String, required: true },
        percentage: { type: Number, required: true },
      },
    ],
  },
  { timestamps: true }
);

export interface IGoal extends Document {
  workspaceId: mongoose.Types.ObjectId;
  ownerId: mongoose.Types.ObjectId;
  name: string;
  priority: number;
  targetMinor: string;
  currentMinor: string;
  deadlineOn: string;
  isEmergencyFund: boolean;
  essentialMonthlyMinor: string;
  protectedReserve: boolean;
  revision: number;
  contributions: Array<{ amountMinor: string; occurredOn: string; note?: string }>;
}

const GoalSchema = new Schema<IGoal>(
  {
    workspaceId: { type: Schema.Types.ObjectId, required: true, index: true },
    ownerId: { type: Schema.Types.ObjectId, required: true },
    name: { type: String, required: true, trim: true },
    priority: { type: Number, default: 1 },
    targetMinor: { type: String, required: true },
    currentMinor: { type: String, default: '0' },
    deadlineOn: { type: String, required: true },
    isEmergencyFund: { type: Boolean, default: false },
    essentialMonthlyMinor: { type: String, default: '0' },
    protectedReserve: { type: Boolean, default: true },
    revision: { type: Number, default: 1 },
    contributions: [
      {
        amountMinor: { type: String, required: true },
        occurredOn: { type: String, required: true },
        note: { type: String, default: '' },
      },
    ],
  },
  { timestamps: true }
);

export interface ISchedule extends Document {
  workspaceId: mongoose.Types.ObjectId;
  ownerId: mongoose.Types.ObjectId;
  accountId: mongoose.Types.ObjectId;
  kind: 'expense' | 'income';
  title: string;
  categoryId: string;
  amountMinor: string;
  anchorDate: string;
  cadence: 'daily' | 'weekly' | 'monthly' | 'yearly';
  isSubscription: boolean;
  status: 'active' | 'paused' | 'canceled';
  confirmed: boolean;
  autoPostEnabled: boolean;
  priorAmountMinor?: string | null;
}

const ScheduleSchema = new Schema<ISchedule>(
  {
    workspaceId: { type: Schema.Types.ObjectId, required: true, index: true },
    ownerId: { type: Schema.Types.ObjectId, required: true },
    accountId: { type: Schema.Types.ObjectId, required: true },
    kind: { type: String, enum: ['expense', 'income'], default: 'expense' },
    title: { type: String, required: true, trim: true },
    categoryId: { type: String, required: true },
    amountMinor: { type: String, required: true },
    anchorDate: { type: String, required: true },
    cadence: { type: String, enum: ['daily', 'weekly', 'monthly', 'yearly'], default: 'monthly' },
    isSubscription: { type: Boolean, default: false },
    status: { type: String, enum: ['active', 'paused', 'canceled'], default: 'active' },
    confirmed: { type: Boolean, default: true },
    autoPostEnabled: { type: Boolean, default: false },
    priorAmountMinor: { type: String, default: null },
  },
  { timestamps: true }
);

export interface IScheduleOccurrence extends Document {
  workspaceId: mongoose.Types.ObjectId;
  ownerId: mongoose.Types.ObjectId;
  scheduleId: mongoose.Types.ObjectId;
  occurrenceDay: string;
  status: 'confirmed' | 'skipped';
  transactionId?: mongoose.Types.ObjectId | null;
}

const ScheduleOccurrenceSchema = new Schema<IScheduleOccurrence>(
  {
    workspaceId: { type: Schema.Types.ObjectId, required: true },
    ownerId: { type: Schema.Types.ObjectId, required: true },
    scheduleId: { type: Schema.Types.ObjectId, required: true },
    occurrenceDay: { type: String, required: true },
    status: { type: String, enum: ['confirmed', 'skipped'], required: true },
    transactionId: { type: Schema.Types.ObjectId, default: null },
  },
  { timestamps: true }
);
ScheduleOccurrenceSchema.index({ workspaceId: 1, scheduleId: 1, occurrenceDay: 1 }, { unique: true });

export interface IChallenge extends Document {
  workspaceId: mongoose.Types.ObjectId;
  ownerId: mongoose.Types.ObjectId;
  title: string;
  targetCategoryId: string;
  maxSpendMinor: string;
  startOn: string;
  endOn: string;
  status: 'active' | 'completed' | 'archived';
}

const ChallengeSchema = new Schema<IChallenge>(
  {
    workspaceId: { type: Schema.Types.ObjectId, required: true, index: true },
    ownerId: { type: Schema.Types.ObjectId, required: true },
    title: { type: String, required: true, trim: true },
    targetCategoryId: { type: String, required: true },
    maxSpendMinor: { type: String, required: true },
    startOn: { type: String, required: true },
    endOn: { type: String, required: true },
    status: { type: String, enum: ['active', 'completed', 'archived'], default: 'active' },
  },
  { timestamps: true }
);

export interface ICycleClose extends Document {
  workspaceId: mongoose.Types.ObjectId;
  ownerId: mongoose.Types.ObjectId;
  cycleKey: string;
  from: string;
  toExclusive: string;
  version: number;
  status: 'closed' | 'reopened';
  ledgerWatermark: number;
  incomeMinor: string;
  expenseMinor: string;
  closingBalanceMinor: string;
  reopenReason?: string;
  deltaFromPriorMinor: string;
}

const CycleCloseSchema = new Schema<ICycleClose>(
  {
    workspaceId: { type: Schema.Types.ObjectId, required: true },
    ownerId: { type: Schema.Types.ObjectId, required: true },
    cycleKey: { type: String, required: true },
    from: { type: String, required: true },
    toExclusive: { type: String, required: true },
    version: { type: Number, required: true },
    status: { type: String, enum: ['closed', 'reopened'], default: 'closed' },
    ledgerWatermark: { type: Number, required: true },
    incomeMinor: { type: String, required: true },
    expenseMinor: { type: String, required: true },
    closingBalanceMinor: { type: String, required: true },
    reopenReason: { type: String, default: '' },
    deltaFromPriorMinor: { type: String, default: '0' },
  },
  { timestamps: true }
);
CycleCloseSchema.index({ workspaceId: 1, cycleKey: 1, version: 1 }, { unique: true });

export const BudgetModel =
  mongoose.models.Budget || mongoose.model<IBudget>('Budget', BudgetSchema);

export const AllocationTemplateModel =
  mongoose.models.AllocationTemplate ||
  mongoose.model<IAllocationTemplate>('AllocationTemplate', AllocationTemplateSchema);

export const GoalModel =
  mongoose.models.Goal || mongoose.model<IGoal>('Goal', GoalSchema);

export const ScheduleModel =
  mongoose.models.Schedule || mongoose.model<ISchedule>('Schedule', ScheduleSchema);

export const ScheduleOccurrenceModel =
  mongoose.models.ScheduleOccurrence ||
  mongoose.model<IScheduleOccurrence>('ScheduleOccurrence', ScheduleOccurrenceSchema);

export const ChallengeModel =
  mongoose.models.Challenge || mongoose.model<IChallenge>('Challenge', ChallengeSchema);

export const CycleCloseModel =
  mongoose.models.CycleClose || mongoose.model<ICycleClose>('CycleClose', CycleCloseSchema);
