import { parseDecimalToMinor } from './money.js';
import { formatIsoDate, parseIsoDate } from './calendar.js';
import type { PaymentMethod, TransactionKind } from '@spendlog/contracts';

export interface SmartEntryProposal {
  id: string;
  selected: boolean;
  kind: TransactionKind;
  merchant: string;
  amountMinor: string;
  occurredOn: string;
  categoryId: string;
  method: PaymentMethod;
  accountHint?: string;
  ambiguousAccount: boolean;
  confidence: 'high' | 'medium' | 'low';
  warnings: string[];
}

const RELATIVE_DAY_OFFSETS: Array<{ pattern: RegExp; offsetDays: number }> = [
  { pattern: /\b(today|indru|innaiku|intha naal)\b/i, offsetDays: 0 },
  { pattern: /\b(yesterday|nethu|netru|நேற்று)\b/i, offsetDays: -1 },
  { pattern: /\b(munnaal|day before yesterday)\b/i, offsetDays: -2 },
];

const CATEGORY_KEYWORDS: Array<{ keywords: RegExp; categoryId: string }> = [
  { keywords: /\b(petrol|diesel|fuel|metro|bus|auto|cab|uber|ola|train|ticket)\b/i, categoryId: 'transport' },
  { keywords: /\b(coffee|tea|chai|lunch|dinner|breakfast|tiffen|tiffin|food|a2b|hotel|biryani|snacks)\b/i, categoryId: 'food' },
  { keywords: /\b(grocery|groceries|mart|milk|veg|vegetables|fruits|supermarket)\b/i, categoryId: 'groceries' },
  { keywords: /\b(rent|eb|electricity|water|internet|wifi|broadband|recharge|bill)\b/i, categoryId: 'utilities' },
  { keywords: /\b(salary|payout|freelance|stipend|refund|cashback)\b/i, categoryId: 'income' },
  { keywords: /\b(movie|netflix|spotify|game)\b/i, categoryId: 'entertainment' },
  { keywords: /\b(pharmacy|medicine|doctor|hospital|clinic)\b/i, categoryId: 'health' },
];

const METHOD_KEYWORDS: Array<{ pattern: RegExp; method: PaymentMethod }> = [
  { pattern: /\b(upi|gpay|phonepe|paytm|bhim)\b/i, method: 'upi' },
  { pattern: /\b(card|credit|debit|visa|mastercard|rupay)\b/i, method: 'card' },
  { pattern: /\b(cash|kaasu)\b/i, method: 'cash' },
  { pattern: /\b(neft|imps|rtgs|bank)\b/i, method: 'bank_transfer' },
];

const ACCOUNT_HINTS = /\b(sbi|hdfc|icici|axis|kotak|cub|iob|wallet|metro wallet)\b/i;

function shiftIsoDate(baseIso: string, offsetDays: number): string {
  const { year, month, day } = parseIsoDate(baseIso);
  const d = new Date(Date.UTC(year, month - 1, day + offsetDays));
  return formatIsoDate(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

/**
 * Extracts a monetary amount in minor units from a phrase.
 * Supports decimals ("180.50"), "₹1.5k", "2k", and "1.5 lakh".
 * Preserves alphanumeric merchant names like "A2B Coffee" by only matching standalone numbers.
 */
function extractAmountMinor(segment: string): { amountMinor: bigint | null; cleanedText: string } {
  // Match lakh suffix: e.g. 1.5 lakh / 2 lakhs
  const lakhMatch = /(?:₹|rs\.?|inr)?\s*(\d+(?:\.\d+)?)\s*lakhs?\b/i.exec(segment);
  if (lakhMatch) {
    const num = Number(lakhMatch[1]) * 100000;
    const minor = parseDecimalToMinor(num.toFixed(2));
    return {
      amountMinor: minor,
      cleanedText: segment.replace(lakhMatch[0], ' ').trim(),
    };
  }

  // Match k suffix: e.g. ₹1.5k or 2k
  const kMatch = /(?:₹|rs\.?|inr)?\s*(\d+(?:\.\d+)?)\s*k\b/i.exec(segment);
  if (kMatch) {
    const num = Number(kMatch[1]) * 1000;
    const minor = parseDecimalToMinor(num.toFixed(2));
    return {
      amountMinor: minor,
      cleanedText: segment.replace(kMatch[0], ' ').trim(),
    };
  }

  // Match standalone number (not attached to letters like A2B)
  const numMatch = /(?:^|\s)(?:₹|rs\.?|inr)?\s*(\d+(?:\.\d{1,2})?)(?=\s|$)/i.exec(segment);
  if (numMatch) {
    const minor = parseDecimalToMinor(numMatch[1]);
    return {
      amountMinor: minor,
      cleanedText: segment.replace(numMatch[0], ' ').trim(),
    };
  }

  return { amountMinor: null, cleanedText: segment };
}

/**
 * Parses English, Tamil, and Tanglish multi-entry text into reviewable proposals.
 * Never writes directly to the ledger; requires explicit user confirmation.
 */
export function parseSmartEntries(
  rawText: string,
  todayIso: string,
  knownAccounts: Array<{ id: string; label: string }> = []
): SmartEntryProposal[] {
  const trimmed = rawText.trim();
  if (!trimmed) return [];

  // Detect shared date/method/account context across the whole utterance
  let globalOffset = 0;
  for (const rel of RELATIVE_DAY_OFFSETS) {
    if (rel.pattern.test(trimmed)) {
      globalOffset = rel.offsetDays;
      break;
    }
  }

  let globalMethod: PaymentMethod = 'other';
  for (const m of METHOD_KEYWORDS) {
    if (m.pattern.test(trimmed)) {
      globalMethod = m.method;
      break;
    }
  }

  const globalHintMatch = ACCOUNT_HINTS.exec(trimmed);
  const globalAccountHint = globalHintMatch ? globalHintMatch[1].toUpperCase() : undefined;

  const segments = trimmed
    .split(/[,;\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  return segments.map((seg, idx) => {
    let localOffset = globalOffset;
    let cleaned = seg;
    for (const rel of RELATIVE_DAY_OFFSETS) {
      if (rel.pattern.test(cleaned)) {
        localOffset = rel.offsetDays;
        cleaned = cleaned.replace(rel.pattern, ' ').trim();
        break;
      }
    }
    const occurredOn = shiftIsoDate(todayIso, localOffset);

    let method = globalMethod;
    for (const m of METHOD_KEYWORDS) {
      if (m.pattern.test(cleaned)) {
        method = m.method;
        cleaned = cleaned.replace(m.pattern, ' ').trim();
        break;
      }
    }

    const localHint = ACCOUNT_HINTS.exec(cleaned);
    const accountHint = localHint ? localHint[1].toUpperCase() : globalAccountHint;
    if (localHint) {
      cleaned = cleaned.replace(localHint[0], ' ').trim();
    }

    const { amountMinor, cleanedText } = extractAmountMinor(cleaned);
    const merchant = cleanedText.replace(/\s+/g, ' ').trim() || 'Entry';

    let categoryId = 'general';
    for (const c of CATEGORY_KEYWORDS) {
      if (c.keywords.test(seg) || c.keywords.test(merchant)) {
        categoryId = c.categoryId;
        break;
      }
    }

    const kind: TransactionKind =
      /\b(received|salary|payout|income|vanthuchu)\b/i.test(seg) ? 'income' : 'expense';

    const warnings: string[] = [];
    if (amountMinor === null) {
      warnings.push('Could not detect a valid amount');
    }

    let ambiguousAccount = false;
    if (accountHint && knownAccounts.length > 0) {
      const matches = knownAccounts.filter((a) =>
        a.label.toLowerCase().includes(accountHint.toLowerCase())
      );
      if (matches.length !== 1) {
        ambiguousAccount = true;
        warnings.push(`Confirm which account matches "${accountHint}"`);
      }
    } else if (accountHint) {
      ambiguousAccount = true;
      warnings.push(`Select account for "${accountHint}"`);
    }

    return {
      id: `draft-${idx + 1}`,
      selected: amountMinor !== null,
      kind,
      merchant,
      amountMinor: amountMinor !== null ? amountMinor.toString() : '0',
      occurredOn,
      categoryId,
      method,
      accountHint,
      ambiguousAccount,
      confidence: amountMinor !== null && !ambiguousAccount ? 'high' : 'medium',
      warnings,
    };
  });
}
