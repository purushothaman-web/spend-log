export const TRANSACTION_KINDS = [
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
] as const;
export type TransactionKind = (typeof TRANSACTION_KINDS)[number];

export const ACCOUNT_TYPES = [
  'bank',
  'cash',
  'wallet',
  'credit_card',
  'savings',
  'investment',
  'loan',
  'lending',
] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number];

export const PAYMENT_METHODS = [
  'upi',
  'card',
  'cash',
  'bank_transfer',
  'net_banking',
  'other',
] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const CYCLE_TYPES = [
  'calendar_month',
  'salary_cycle',
  'weekly',
  'custom',
] as const;
export type CycleType = (typeof CYCLE_TYPES)[number];

export const PERSONA_TYPES = ['salaried', 'student', 'freelance'] as const;
export type PersonaType = (typeof PERSONA_TYPES)[number];

export const RECURRENCE_CADENCES = ['daily', 'weekly', 'monthly', 'yearly'] as const;
export type RecurrenceCadence = (typeof RECURRENCE_CADENCES)[number];

export const ERROR_CODES = [
  'VALIDATION_ERROR',
  'UNAUTHORIZED',
  'FORBIDDEN',
  'NOT_FOUND',
  'REVISION_CONFLICT',
  'CYCLE_CLOSED',
  'IDEMPOTENCY_CONFLICT',
  'RULE_VIOLATION',
  'RATE_LIMITED',
  'INTERNAL_ERROR',
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

export const CURRENCY_SCALES: Record<string, number> = {
  INR: 2,
  USD: 2,
  EUR: 2,
  GBP: 2,
  SGD: 2,
  AED: 2,
  JPY: 0,
};

export const DEFAULT_CURRENCY = 'INR';
export const DEFAULT_TIMEZONE = 'Asia/Kolkata';
