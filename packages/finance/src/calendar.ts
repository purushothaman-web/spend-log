export interface ParsedIsoDate {
  year: number;
  month: number;
  day: number;
}

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function daysInMonth(year: number, month: number): number {
  if (month < 1 || month > 12) {
    throw new Error(`Invalid month: ${month}`);
  }
  switch (month) {
    case 2:
      return isLeapYear(year) ? 29 : 28;
    case 4:
    case 6:
    case 9:
    case 11:
      return 30;
    default:
      return 31;
  }
}

export function parseIsoDate(iso: string): ParsedIsoDate {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) {
    throw new Error(`Invalid ISO local date: "${iso}"`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const maxDay = daysInMonth(year, month);
  if (day < 1 || day > maxDay) {
    throw new Error(`Invalid calendar day in "${iso}"`);
  }
  return { year, month, day };
}

export function formatIsoDate(year: number, month: number, day: number): string {
  const y = String(year).padStart(4, '0');
  const m = String(month).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Computes the Nth monthly occurrence from an immutable anchor date,
 * clamping nonexistent days (e.g. Jan 31 -> Feb 28/29 -> Mar 31).
 */
export function monthlyOccurrenceFromAnchor(
  anchorIso: string,
  monthsOffset: number
): string {
  const anchor = parseIsoDate(anchorIso);
  const totalMonths = anchor.year * 12 + (anchor.month - 1) + monthsOffset;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = (totalMonths % 12) + 1;
  const clampedDay = Math.min(anchor.day, daysInMonth(targetYear, targetMonth));
  return formatIsoDate(targetYear, targetMonth, clampedDay);
}

/**
 * Returns half-open [from, toExclusive) bounds for a cycle anchored on `anchorDay`.
 */
export function getHalfOpenCycleRange(
  anchorDay: number,
  year: number,
  month: number
): { from: string; toExclusive: string } {
  const startDay = Math.min(anchorDay, daysInMonth(year, month));
  const from = formatIsoDate(year, month, startDay);
  const nextMonth = month === 12 ? 1 : month + 1;
  const nextYear = month === 12 ? year + 1 : year;
  const endDay = Math.min(anchorDay, daysInMonth(nextYear, nextMonth));
  const toExclusive = formatIsoDate(nextYear, nextMonth, endDay);
  return { from, toExclusive };
}

/** Exact calendar days between two ISO local dates (toExclusive - from). */
export function daysBetweenHalfOpen(fromIso: string, toExclusiveIso: string): number {
  const a = parseIsoDate(fromIso);
  const b = parseIsoDate(toExclusiveIso);
  const utcA = Date.UTC(a.year, a.month - 1, a.day);
  const utcB = Date.UTC(b.year, b.month - 1, b.day);
  return Math.round((utcB - utcA) / 86_400_000);
}
