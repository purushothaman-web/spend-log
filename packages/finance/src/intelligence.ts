import { formatIsoDate, parseIsoDate } from './calendar.js';

export type ForecastHorizon = 7 | 30 | 60 | 90 | 180 | 365;

export type ScenarioEventKind =
  | 'purchase'
  | 'salary_change'
  | 'rent'
  | 'relocation'
  | 'travel'
  | 'emi'
  | 'subscription_change'
  | 'career_break'
  | 'job_loss'
  | 'salary_delay'
  | 'emergency';

export interface ScenarioEvent {
  id: string;
  kind: ScenarioEventKind;
  label: string;
  occurredOn: string;
  /** Positive = inflow, Negative = outflow (in minor units) */
  deltaMinor: bigint;
}

export interface ForecastDayStep {
  day: string;
  baselineMinor: bigint;
  scenarioMinor: bigint;
  scheduledNetMinor: bigint;
  estimatedVariableMinor: bigint;
  lowerBandMinor: bigint;
  upperBandMinor: bigint;
}

export interface ForecastResult {
  horizonDays: ForecastHorizon;
  days: ForecastDayStep[];
  baselineCloseMinor: bigint;
  scenarioCloseMinor: bigint;
  lowestScenarioMinor: bigint;
  lowestScenarioDay: string;
  firstShortfallDay: string | null;
  differenceMinor: bigint;
}

function addDaysIso(iso: string, offset: number): string {
  const { year, month, day } = parseIsoDate(iso);
  const d = new Date(Date.UTC(year, month - 1, day + offset));
  return formatIsoDate(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

export function projectCashFlowSeries(params: {
  startDay: string;
  openingMinor: bigint;
  horizonDays: ForecastHorizon;
  dailyVariableSpendMinor: bigint;
  scheduledFlowsByDay: Map<string, bigint>;
  events: readonly ScenarioEvent[];
}): ForecastResult {
  const days: ForecastDayStep[] = [];
  let baseline = params.openingMinor;
  let scenario = params.openingMinor;
  let lowestScenarioMinor = scenario;
  let lowestScenarioDay = params.startDay;
  let firstShortfallDay: string | null = null;

  const eventsByDay = new Map<string, bigint>();
  for (const ev of params.events) {
    eventsByDay.set(ev.occurredOn, (eventsByDay.get(ev.occurredOn) ?? 0n) + ev.deltaMinor);
  }

  for (let i = 0; i < params.horizonDays; i++) {
    const day = addDaysIso(params.startDay, i);
    const sched = params.scheduledFlowsByDay.get(day) ?? 0n;
    const estVar = -params.dailyVariableSpendMinor;
    const evDelta = eventsByDay.get(day) ?? 0n;

    baseline = baseline + sched + estVar;
    scenario = scenario + sched + estVar + evDelta;

    const bandDelta = (params.dailyVariableSpendMinor * BigInt(i + 1)) / 5n;
    days.push({
      day,
      baselineMinor: baseline,
      scenarioMinor: scenario,
      scheduledNetMinor: sched,
      estimatedVariableMinor: estVar,
      lowerBandMinor: scenario - bandDelta,
      upperBandMinor: scenario + bandDelta,
    });

    if (scenario < lowestScenarioMinor) {
      lowestScenarioMinor = scenario;
      lowestScenarioDay = day;
    }
    if (scenario < 0n && !firstShortfallDay) {
      firstShortfallDay = day;
    }
  }

  const last = days[days.length - 1];
  const baselineCloseMinor = last ? last.baselineMinor : params.openingMinor;
  const scenarioCloseMinor = last ? last.scenarioMinor : params.openingMinor;

  return {
    horizonDays: params.horizonDays,
    days,
    baselineCloseMinor,
    scenarioCloseMinor,
    lowestScenarioMinor,
    lowestScenarioDay,
    firstShortfallDay,
    differenceMinor: scenarioCloseMinor - baselineCloseMinor,
  };
}

export function evaluateFrozenForecast(
  predictedMinor: bigint,
  actualMinor: bigint
): {
  signedErrorMinor: bigint;
  absoluteErrorMinor: bigint;
  percentageError: number | null;
} {
  const signedErrorMinor = predictedMinor - actualMinor;
  const absoluteErrorMinor = signedErrorMinor < 0n ? -signedErrorMinor : signedErrorMinor;
  const absActual = actualMinor < 0n ? -actualMinor : actualMinor;
  const percentageError =
    absActual < 1000n
      ? null
      : Math.round((Number(absoluteErrorMinor) / Number(absActual)) * 1000) / 10;
  return { signedErrorMinor, absoluteErrorMinor, percentageError };
}

export function detectAnomaliesMAD(
  samples: Array<{ id: string; amountMinor: bigint; merchant: string; occurredOn: string }>
): Array<{ id: string; merchant: string; occurredOn: string; amountMinor: bigint; medianMinor: bigint; reason: string }> {
  if (samples.length < 6) return [];
  const sorted = [...samples].sort((a, b) => (a.amountMinor < b.amountMinor ? -1 : 1));
  const mid = Math.floor(sorted.length / 2);
  const median = sorted[mid].amountMinor;

  const deviations = sorted
    .map((s) => (s.amountMinor > median ? s.amountMinor - median : median - s.amountMinor))
    .sort((a, b) => (a < b ? -1 : 1));
  const mad = deviations[Math.floor(deviations.length / 2)];
  if (mad === 0n) return [];

  const threshold = median + mad * 3n;
  return samples
    .filter((s) => s.amountMinor > threshold)
    .map((s) => ({
      id: s.id,
      merchant: s.merchant,
      occurredOn: s.occurredOn,
      amountMinor: s.amountMinor,
      medianMinor: median,
      reason: `Exceeds baseline median + 3 MAD (${threshold.toString()} minor units)`,
    }));
}

export interface HealthInputs {
  positiveIncomeMinor: bigint | null;
  surplusMinor: bigint | null;
  budgetsTotal: number;
  budgetsWithinLimit: number;
  emergencyCurrentMinor: bigint | null;
  emergencyTargetMinor: bigint | null;
  liquidAfterCommitmentsMinor: bigint | null;
  liquidTotalMinor: bigint | null;
}

export interface HealthReport {
  overallScore: number | null;
  factors: Array<{ name: string; score: number | null; available: boolean }>;
  availableCount: number;
}

export function computeHealthScore(input: HealthInputs): HealthReport {
  const clamp = (v: number) => Math.max(0, Math.min(100, Math.round(v)));

  const surplusScore =
    input.positiveIncomeMinor && input.positiveIncomeMinor > 0n && input.surplusMinor !== null
      ? clamp((Number(input.surplusMinor) / Number(input.positiveIncomeMinor)) * 100 * 2.5)
      : null;

  const budgetScore =
    input.budgetsTotal > 0
      ? clamp((input.budgetsWithinLimit / input.budgetsTotal) * 100)
      : null;

  const reserveScore =
    input.emergencyTargetMinor && input.emergencyTargetMinor > 0n && input.emergencyCurrentMinor !== null
      ? clamp((Number(input.emergencyCurrentMinor) / Number(input.emergencyTargetMinor)) * 100)
      : null;

  const liquidityScore =
    input.liquidTotalMinor && input.liquidTotalMinor > 0n && input.liquidAfterCommitmentsMinor !== null
      ? clamp((Number(input.liquidAfterCommitmentsMinor) / Number(input.liquidTotalMinor)) * 100)
      : null;

  const factors = [
    { name: 'Surplus rate', score: surplusScore, available: surplusScore !== null },
    { name: 'Budget adherence', score: budgetScore, available: budgetScore !== null },
    { name: 'Reserve coverage', score: reserveScore, available: reserveScore !== null },
    { name: 'Liquid cushion', score: liquidityScore, available: liquidityScore !== null },
  ];

  const available = factors.filter((f) => f.available && f.score !== null);
  const overallScore =
    available.length >= 3
      ? Math.round(available.reduce((acc, f) => acc + (f.score ?? 0), 0) / available.length)
      : null;

  return {
    overallScore,
    factors,
    availableCount: available.length,
  };
}

export type AssistantIntent =
  | 'totals'
  | 'breakdown'
  | 'compare'
  | 'upcoming'
  | 'search'
  | 'affordability'
  | 'draft';

export function classifyAssistantIntent(question: string): AssistantIntent {
  const q = question.toLowerCase();
  if (/\b(afford|buy|purchase|can i)\b/.test(q)) return 'affordability';
  if (/\b(upcoming|due|bill|rent|emi|schedule)\b/.test(q)) return 'upcoming';
  if (/\b(category|breakdown|top|where)\b/.test(q)) return 'breakdown';
  if (/\b(compare|last month|vs|versus)\b/.test(q)) return 'compare';
  if (/\b(add|log|spent|paid)\b/.test(q)) return 'draft';
  if (/\b(find|search|show|list)\b/.test(q)) return 'search';
  return 'totals';
}
