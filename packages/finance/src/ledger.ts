export interface AllowanceInput {
  liquidMinor: bigint;
  dueMinor: bigint;
  reserveMinor: bigint;
  days: number;
}

export interface AllowanceResult {
  remainingMinor: bigint;
  allowanceMinor: bigint;
  shortageMinor: bigint;
}

export function computeAllowance(input: AllowanceInput): AllowanceResult {
  if (input.days < 1 || !Number.isInteger(input.days)) {
    throw new Error('Days until payday must be a positive integer');
  }
  const remainingMinor = input.liquidMinor - input.dueMinor - input.reserveMinor;
  if (remainingMinor >= 0n) {
    return {
      remainingMinor,
      allowanceMinor: remainingMinor / BigInt(input.days),
      shortageMinor: 0n,
    };
  }
  return {
    remainingMinor,
    allowanceMinor: 0n,
    shortageMinor: -remainingMinor,
  };
}

export interface SplitInput {
  amountMinor: bigint;
  participants: number;
  remainderTo?: 'payer' | 'first_participant';
}

export interface SplitResult {
  sharesMinor: bigint[];
  receivableMinor: bigint;
}

export function computeEqualSplit(input: SplitInput): SplitResult {
  if (input.amountMinor <= 0n) {
    throw new Error('Split amount must be positive');
  }
  if (!Number.isInteger(input.participants) || input.participants < 2) {
    throw new Error('Split requires at least 2 participants');
  }
  const count = BigInt(input.participants);
  const base = input.amountMinor / count;
  const remainder = input.amountMinor % count;
  const sharesMinor: bigint[] = [];

  for (let i = 0; i < input.participants; i++) {
    sharesMinor.push(i === 0 ? base + remainder : base);
  }

  const receivableMinor = input.amountMinor - sharesMinor[0];
  return { sharesMinor, receivableMinor };
}

export interface TransferInput {
  openingMinor: [bigint, bigint];
  transferMinor: bigint;
}

export interface TransferResult {
  closingMinor: [bigint, bigint];
  spendMinor: bigint;
}

export function applyOwnTransfer(input: TransferInput): TransferResult {
  if (input.transferMinor <= 0n) {
    throw new Error('Transfer amount must be positive');
  }
  return {
    closingMinor: [
      input.openingMinor[0] - input.transferMinor,
      input.openingMinor[1] + input.transferMinor,
    ],
    spendMinor: 0n,
  };
}

export interface CardCycleInput {
  purchaseMinor: bigint;
  paymentMinor: bigint;
}

export interface CardCycleResult {
  spendMinor: bigint;
  closingDebtMinor: bigint;
}

export function computeCardCycle(input: CardCycleInput): CardCycleResult {
  if (input.purchaseMinor < 0n || input.paymentMinor < 0n) {
    throw new Error('Card amounts cannot be negative');
  }
  return {
    spendMinor: input.purchaseMinor,
    closingDebtMinor: input.purchaseMinor - input.paymentMinor,
  };
}

export interface LoanInput {
  principalMinor: bigint;
  months: number;
  annualRatePercent: number;
}

export interface LoanResult {
  paymentMinor: bigint;
  finalPaymentMinor: bigint;
}

export function computeLoanIllustration(input: LoanInput): LoanResult {
  if (input.principalMinor <= 0n) {
    throw new Error('Loan principal must be positive');
  }
  if (!Number.isInteger(input.months) || input.months <= 0) {
    throw new Error('Loan term must be a positive integer of months');
  }
  if (input.annualRatePercent < 0) {
    throw new Error('Annual interest rate cannot be negative');
  }

  if (input.annualRatePercent === 0) {
    const n = BigInt(input.months);
    const base = input.principalMinor / n;
    const rem = input.principalMinor % n;
    return {
      paymentMinor: base,
      finalPaymentMinor: base + rem,
    };
  }

  const r = input.annualRatePercent / 100 / 12;
  const n = input.months;
  const p = Number(input.principalMinor);
  const emi = (p * r) / (1 - Math.pow(1 + r, -n));
  const rounded = BigInt(Math.round(emi));
  return {
    paymentMinor: rounded,
    finalPaymentMinor: rounded,
  };
}

export interface WhatIfInput {
  openingMinor: bigint;
  datedFlowsMinor: readonly bigint[];
  extraAfterIndex: number;
  purchaseMinor: bigint;
}

export interface WhatIfResult {
  baselineCloseMinor: bigint;
  scenarioCloseMinor: bigint;
  minimumMinor: bigint;
}

export function simulateWhatIf(input: WhatIfInput): WhatIfResult {
  let baseline = input.openingMinor;
  let scenario = input.openingMinor;
  let minimum = scenario;

  for (let i = 0; i < input.datedFlowsMinor.length; i++) {
    const flow = input.datedFlowsMinor[i];
    baseline += flow;
    scenario += flow;
    if (scenario < minimum) minimum = scenario;

    if (i === input.extraAfterIndex) {
      scenario -= input.purchaseMinor;
      if (scenario < minimum) minimum = scenario;
    }
  }

  return {
    baselineCloseMinor: baseline,
    scenarioCloseMinor: scenario,
    minimumMinor: minimum,
  };
}

export function applyIdempotentOperations(
  operationIds: readonly string[],
  amountEachMinor: bigint
): { expectedRows: number; expectedDebitMinor: bigint } {
  const seen = new Set<string>();
  for (const id of operationIds) {
    seen.add(id);
  }
  return {
    expectedRows: seen.size,
    expectedDebitMinor: BigInt(seen.size) * amountEachMinor,
  };
}
