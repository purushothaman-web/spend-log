import type {
  AccountType,
  CycleType,
  ErrorCode,
  PaymentMethod,
  PersonaType,
  TransactionKind,
} from './enums.js';

/** Integer minor units serialized as a base-10 string to avoid JS Number precision loss. */
export type MinorUnitString = string;

/** ISO 8601 calendar day in workspace local time: YYYY-MM-DD */
export type IsoLocalDate = string;

export interface ApiMeta {
  requestId: string;
  watermark?: string;
}

export interface ApiSuccess<T> {
  data: T;
  meta: ApiMeta;
}

export interface ApiErrorBody {
  code: ErrorCode;
  message: string;
  retryable: boolean;
  currentRevision?: number;
  fieldErrors?: Array<{ path: string; message: string }>;
}

export interface ApiError {
  error: ApiErrorBody;
  meta: ApiMeta;
}

export interface PaginatedResult<T> {
  rows: T[];
  nextCursor: string | null;
  filteredCount: number;
  fullPeriodCount: number;
  signedAggregateMinor: MinorUnitString;
  currency: string;
  watermark: string;
}

export interface WorkspaceDTO {
  id: string;
  ownerId: string;
  name: string;
  currency: string;
  timezone: string;
  cycleType: CycleType;
  cycleAnchorDay: number;
  persona: PersonaType;
  isDemo: boolean;
  revision: number;
}

export interface AccountDTO {
  id: string;
  workspaceId: string;
  type: AccountType;
  label: string;
  currency: string;
  openingBalanceMinor: MinorUnitString;
  openingDate: IsoLocalDate;
  currentBalanceMinor: MinorUnitString;
  creditLimitMinor?: MinorUnitString;
  statementDay?: number;
  dueDay?: number;
  archivedAt?: string | null;
  revision: number;
}

export interface TransactionDTO {
  id: string;
  workspaceId: string;
  accountId: string;
  targetAccountId?: string | null;
  kind: TransactionKind;
  amountMinor: MinorUnitString;
  currency: string;
  occurredOn: IsoLocalDate;
  merchant: string;
  categoryId: string;
  method: PaymentMethod;
  tags: string[];
  notes: string;
  revision: number;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateTransactionCommand {
  workspaceId: string;
  id: string;
  accountId: string;
  targetAccountId?: string;
  kind: TransactionKind;
  amountMinor: MinorUnitString;
  currency: string;
  occurredOn: IsoLocalDate;
  merchant: string;
  categoryId: string;
  method: PaymentMethod;
  tags?: string[];
  notes?: string;
}

export interface FinanceFixtureFile {
  currency: string;
  scale: number;
  cases: Array<Record<string, unknown>>;
}
