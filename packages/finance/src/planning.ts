export interface BudgetEvaluationInput {
  limitMinor: bigint;
  rolloverMinor?: bigint;
  spentMinor: bigint;
  elapsedDays: number;
  totalDays: number;
}

export interface BudgetEvaluationResult {
  effectiveLimitMinor: bigint;
  remainingMinor: bigint;
  overrunMinor: bigint;
  dailyPaceMinor: bigint;
  projectedTotalMinor: bigint;
  predictedOverrun: boolean;
  exhaustionDayOffset: number | null;
  percentUsed: number;
}

export function evaluateBudgetPace(input: BudgetEvaluationInput): BudgetEvaluationResult {
  const effectiveLimitMinor = input.limitMinor + (input.rolloverMinor ?? 0n);
  const remainingMinor = effectiveLimitMinor - input.spentMinor;
  const overrunMinor = remainingMinor < 0n ? -remainingMinor : 0n;

  const elapsed = Math.max(1, input.elapsedDays);
  const total = Math.max(elapsed, input.totalDays);
  const dailyPaceMinor = input.spentMinor / BigInt(elapsed);
  const projectedTotalMinor = dailyPaceMinor * BigInt(total);
  const predictedOverrun = projectedTotalMinor > effectiveLimitMinor;

  let exhaustionDayOffset: number | null = null;
  if (dailyPaceMinor > 0n && remainingMinor > 0n) {
    exhaustionDayOffset = Number(remainingMinor / dailyPaceMinor);
  }

  const percentUsed =
    effectiveLimitMinor > 0n
      ? Number((input.spentMinor * 100n) / effectiveLimitMinor)
      : input.spentMinor > 0n
        ? 100
        : 0;

  return {
    effectiveLimitMinor,
    remainingMinor,
    overrunMinor,
    dailyPaceMinor,
    projectedTotalMinor,
    predictedOverrun,
    exhaustionDayOffset,
    percentUsed,
  };
}

export function allocateByPercentages(
  totalMinor: bigint,
  percentages: readonly number[]
): bigint[] {
  const sumPct = percentages.reduce((a, b) => a + b, 0);
  if (Math.abs(sumPct - 100) > 0.001) {
    throw new Error('Allocation percentages must sum to 100');
  }
  const shares = percentages.map((pct) => (totalMinor * BigInt(Math.round(pct * 100))) / 10000n);
  const allocated = shares.reduce((a, b) => a + b, 0n);
  const residual = totalMinor - allocated;
  if (shares.length > 0 && residual !== 0n) {
    shares[0] += residual;
  }
  return shares;
}

export function requiredGoalContributionPerCycle(
  targetMinor: bigint,
  currentMinor: bigint,
  remainingCycles: number
): bigint {
  if (currentMinor >= targetMinor) return 0n;
  const rem = targetMinor - currentMinor;
  const cycles = BigInt(Math.max(1, remainingCycles));
  return (rem + cycles - 1n) / cycles;
}

export function emergencyCoverageMonths(
  emergencyReserveMinor: bigint,
  essentialMonthlyMinor: bigint
): number | null {
  if (essentialMonthlyMinor <= 0n) return null;
  return Number((emergencyReserveMinor * 10n) / essentialMonthlyMinor) / 10;
}

export interface AmortizationRow {
  month: number;
  paymentMinor: bigint;
  principalMinor: bigint;
  interestMinor: bigint;
  endingBalanceMinor: bigint;
}

export function buildLoanAmortizationSchedule(
  principalMinor: bigint,
  months: number,
  annualRatePercent: number,
  extraMonthlyMinor = 0n
): AmortizationRow[] {
  if (principalMinor <= 0n || months <= 0) return [];
  const monthlyRate = annualRatePercent / 100 / 12;
  let basePayment =
    monthlyRate === 0
      ? principalMinor / BigInt(months)
      : BigInt(
          Math.round(
            (Number(principalMinor) * monthlyRate) / (1 - Math.pow(1 + monthlyRate, -months))
          )
        );
  if (basePayment <= 0n) basePayment = 1n;

  const rows: AmortizationRow[] = [];
  let balance = principalMinor;

  for (let m = 1; m <= months && balance > 0n; m++) {
    const interest =
      monthlyRate === 0 ? 0n : BigInt(Math.round(Number(balance) * monthlyRate));
    let planned = basePayment + extraMonthlyMinor;
    if (m === months && monthlyRate === 0 && extraMonthlyMinor === 0n) {
      planned = balance;
    }
    const maxPayable = balance + interest;
    const actualPayment = planned > maxPayable ? maxPayable : planned;
    const principalPaid = actualPayment - interest;
    balance = balance - principalPaid;
    rows.push({
      month: m,
      paymentMinor: actualPayment,
      principalMinor: principalPaid,
      interestMinor: interest,
      endingBalanceMinor: balance,
    });
  }

  return rows;
}
