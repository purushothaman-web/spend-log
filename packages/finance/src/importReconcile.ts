export interface ImportCandidateRow {
  rowId: string;
  occurredOn: string;
  merchant: string;
  amountMinor: string;
  kind: 'expense' | 'income';
  bankRef?: string;
}

export interface ExistingLedgerRow {
  id: string;
  occurredOn: string;
  merchant: string;
  amountMinor: string;
  kind: 'expense' | 'income';
  bankRef?: string;
  revision: number;
}

export type MatchStatus = 'ready' | 'possible_match' | 'confirmed_replay' | 'invalid';

export interface EvaluatedImportRow extends ImportCandidateRow {
  status: MatchStatus;
  matchedTransactionIds: string[];
  warning?: string;
}

export function normalizeMerchantName(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Evaluates normalized import rows against existing ledger entries.
 * Two equal fares remain separate ('possible_match') until user confirms; never auto-drops.
 */
export function evaluateImportRows(
  candidates: ImportCandidateRow[],
  existing: ExistingLedgerRow[]
): EvaluatedImportRow[] {
  return candidates.map((row) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(row.occurredOn) || !/^\d+$/.test(row.amountMinor) || BigInt(row.amountMinor) <= 0n) {
      return {
        ...row,
        status: 'invalid',
        matchedTransactionIds: [],
        warning: 'Invalid date or non-positive amount',
      };
    }

    if (row.bankRef) {
      const refMatches = existing.filter((e) => e.bankRef && e.bankRef === row.bankRef);
      if (refMatches.length > 0) {
        return {
          ...row,
          status: 'confirmed_replay',
          matchedTransactionIds: refMatches.map((m) => m.id),
          warning: 'Bank reference already exists in ledger',
        };
      }
    }

    const normMerchant = normalizeMerchantName(row.merchant);
    const possible = existing.filter(
      (e) =>
        e.occurredOn === row.occurredOn &&
        e.amountMinor === row.amountMinor &&
        e.kind === row.kind &&
        (normalizeMerchantName(e.merchant) === normMerchant || normMerchant.length === 0)
    );

    if (possible.length > 0) {
      return {
        ...row,
        status: 'possible_match',
        matchedTransactionIds: possible.map((m) => m.id),
        warning: `${possible.length} matching entry found — link, keep both, or skip`,
      };
    }

    return {
      ...row,
      status: 'ready',
      matchedTransactionIds: [],
    };
  });
}

/** Escapes spreadsheet formula injection characters (=, +, -, @, tab, CR). */
export function escapeSpreadsheetCell(value: string): string {
  if (/^[=+\-@\t\r]/.test(value)) {
    return `'${value}`;
  }
  return value;
}
