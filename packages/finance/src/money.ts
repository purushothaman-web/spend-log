export interface ParseDecimalOptions {
  scale?: number;
  allowZero?: boolean;
  allowNegative?: boolean;
}

/**
 * Parses a decimal string (e.g. "0.10", "1500.50") into exact integer minor units.
 * Rejects exponent notation, excess fractional digits, and non-numeric input.
 */
export function parseDecimalToMinor(
  raw: string,
  options: ParseDecimalOptions = {}
): bigint {
  const scale = options.scale ?? 2;
  const trimmed = raw.trim();
  if (!trimmed || /[eE]/.test(trimmed)) {
    throw new Error(`Invalid decimal money string: "${raw}"`);
  }

  const match = /^(-)?(\d+)(?:\.(\d+))?$/.exec(trimmed);
  if (!match) {
    throw new Error(`Malformed decimal money string: "${raw}"`);
  }

  const isNegative = Boolean(match[1]);
  if (isNegative && !options.allowNegative) {
    throw new Error(`Negative amount is not allowed: "${raw}"`);
  }

  const intPart = match[2];
  const fracPart = match[3] ?? '';
  if (fracPart.length > scale) {
    throw new Error(
      `Amount "${raw}" exceeds currency scale of ${scale} decimal places`
    );
  }

  const paddedFrac = fracPart.padEnd(scale, '0');
  const combined = BigInt(intPart + paddedFrac);
  const signed = isNegative ? -combined : combined;

  if (!options.allowZero && signed === 0n) {
    throw new Error('Amount must be non-zero');
  }
  if (!options.allowNegative && signed < 0n) {
    throw new Error('Amount must be positive');
  }
  return signed;
}

/** Formats integer minor units as an exact decimal string (e.g. 30n -> "0.30"). */
export function formatMinorToDecimal(minor: bigint, scale = 2): string {
  const isNeg = minor < 0n;
  const abs = isNeg ? -minor : minor;
  if (scale === 0) {
    return `${isNeg ? '-' : ''}${abs.toString()}`;
  }
  const str = abs.toString().padStart(scale + 1, '0');
  const intPart = str.slice(0, -scale);
  const fracPart = str.slice(-scale);
  return `${isNeg ? '-' : ''}${intPart}.${fracPart}`;
}

/**
 * Formats integer minor units for display with Indian digit grouping for INR
 * and international grouping for other currencies.
 */
export function formatMoneyDisplay(
  minor: bigint,
  currency = 'INR',
  scale = 2,
  omitZeroDecimals = false
): string {
  const isNeg = minor < 0n;
  const abs = isNeg ? -minor : minor;
  const decimalStr = formatMinorToDecimal(abs, scale);
  const [intPart, fracPart] = decimalStr.split('.');

  const groupedInt =
    currency === 'INR' ? groupIndianDigits(intPart) : groupWesternDigits(intPart);
  const symbol = currency === 'INR' ? '₹' : `${currency} `;
  const showFrac =
    scale > 0 && !(omitZeroDecimals && fracPart && /^0+$/.test(fracPart));
  const numberPart = showFrac ? `${groupedInt}.${fracPart}` : groupedInt;

  return `${isNeg ? '-' : ''}${symbol}${numberPart}`;
}

function groupIndianDigits(digits: string): string {
  if (digits.length <= 3) return digits;
  const lastThree = digits.slice(-3);
  const rest = digits.slice(0, -3);
  const groupedRest = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `${groupedRest},${lastThree}`;
}

function groupWesternDigits(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

export function sumMinor(values: readonly bigint[]): bigint {
  let acc = 0n;
  for (const v of values) {
    acc += v;
  }
  return acc;
}
