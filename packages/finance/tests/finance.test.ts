import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  parseDecimalToMinor,
  formatMinorToDecimal,
  formatMoneyDisplay,
  sumMinor,
  monthlyOccurrenceFromAnchor,
  getHalfOpenCycleRange,
  computeAllowance,
  computeEqualSplit,
  applyOwnTransfer,
  computeCardCycle,
  computeLoanIllustration,
  simulateWhatIf,
  applyIdempotentOperations,
} from '../src/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const fixturePath = path.resolve(
  __dirname,
  '../../../docs/fixtures/finance.json'
);
const fixture = JSON.parse(fs.readFileSync(fixturePath, 'utf8'));
const casesById = Object.fromEntries(
  fixture.cases.map((c: Record<string, unknown>) => [c.id, c])
);

test('decimal fixture: 0.10 + 0.20 equals 30 minor units', () => {
  const c = casesById.decimal;
  const sum = sumMinor((c.input as string[]).map((v) => parseDecimalToMinor(v)));
  assert.equal(sum, BigInt(c.sumMinor as string));
  assert.equal(formatMinorToDecimal(sum), '0.30');
});

test('allowance and shortfall fixtures', () => {
  const a = casesById.allowance;
  const resA = computeAllowance({
    liquidMinor: BigInt(a.liquidMinor as string),
    dueMinor: BigInt(a.dueMinor as string),
    reserveMinor: BigInt(a.reserveMinor as string),
    days: a.days as number,
  });
  assert.equal(resA.allowanceMinor, BigInt(a.expectedMinor as string));
  assert.equal(resA.shortageMinor, 0n);

  const s = casesById.shortfall;
  const resS = computeAllowance({
    liquidMinor: BigInt(s.liquidMinor as string),
    dueMinor: BigInt(s.dueMinor as string),
    reserveMinor: BigInt(s.reserveMinor as string),
    days: s.days as number,
  });
  assert.equal(resS.allowanceMinor, BigInt(s.expectedMinor as string));
  assert.equal(resS.shortageMinor, BigInt(s.shortageMinor as string));
});

test('transfer, split, and card fixtures', () => {
  const t = casesById.transfer;
  const tr = applyOwnTransfer({
    openingMinor: [
      BigInt((t.openingMinor as string[])[0]),
      BigInt((t.openingMinor as string[])[1]),
    ],
    transferMinor: BigInt(t.transferMinor as string),
  });
  assert.deepEqual(
    tr.closingMinor,
    (t.closingMinor as string[]).map((x) => BigInt(x))
  );
  assert.equal(tr.spendMinor, BigInt(t.spendMinor as string));

  const sp = casesById.split;
  const splitRes = computeEqualSplit({
    amountMinor: BigInt(sp.amountMinor as string),
    participants: sp.participants as number,
  });
  assert.deepEqual(
    splitRes.sharesMinor,
    (sp.sharesMinor as string[]).map((x) => BigInt(x))
  );
  assert.equal(splitRes.receivableMinor, BigInt(sp.receivableMinor as string));

  const card = casesById.card;
  const cardRes = computeCardCycle({
    purchaseMinor: BigInt(card.purchaseMinor as string),
    paymentMinor: BigInt(card.paymentMinor as string),
  });
  assert.equal(cardRes.spendMinor, BigInt(card.spendMinor as string));
  assert.equal(cardRes.closingDebtMinor, BigInt(card.closingDebtMinor as string));
});

test('schedule and leap year clamping fixtures', () => {
  const sch = casesById.schedule;
  assert.equal(
    monthlyOccurrenceFromAnchor(sch.anchor as string, 1),
    (sch.expected as string[])[0]
  );
  assert.equal(
    monthlyOccurrenceFromAnchor(sch.anchor as string, 2),
    (sch.expected as string[])[1]
  );

  const leap = casesById.leap;
  assert.equal(
    monthlyOccurrenceFromAnchor(leap.anchor as string, 1),
    (leap.expected as string[])[0]
  );
  assert.equal(
    monthlyOccurrenceFromAnchor(leap.anchor as string, 2),
    (leap.expected as string[])[1]
  );
});

test('loan, what-if, and retry fixtures', () => {
  const loan = casesById.loan;
  const loanRes = computeLoanIllustration({
    principalMinor: BigInt(loan.principalMinor as string),
    months: loan.months as number,
    annualRatePercent: loan.annualRate as number,
  });
  assert.equal(loanRes.paymentMinor, BigInt(loan.paymentMinor as string));

  const wf = casesById['what-if'];
  const wfRes = simulateWhatIf({
    openingMinor: BigInt(wf.openingMinor as string),
    datedFlowsMinor: (wf.datedFlowsMinor as string[]).map((x) => BigInt(x)),
    extraAfterIndex: wf.extraAfterIndex as number,
    purchaseMinor: BigInt(wf.purchaseMinor as string),
  });
  assert.equal(wfRes.baselineCloseMinor, BigInt(wf.baselineCloseMinor as string));
  assert.equal(wfRes.scenarioCloseMinor, BigInt(wf.scenarioCloseMinor as string));
  assert.equal(wfRes.minimumMinor, BigInt(wf.minimumMinor as string));

  const rt = casesById.retry;
  const rtRes = applyIdempotentOperations(
    rt.operations as string[],
    BigInt(rt.amountEachMinor as string)
  );
  assert.equal(rtRes.expectedRows, rt.expectedRows as number);
  assert.equal(rtRes.expectedDebitMinor, BigInt(rt.expectedDebitMinor as string));
});

test('edge cases: large BigInt > MAX_SAFE_INTEGER, Indian grouping, half-open cycle', () => {
  const huge = parseDecimalToMinor('999999999999999.99');
  assert.equal(huge, 99999999999999999n);
  assert.equal(formatMoneyDisplay(4850000n, 'INR', 2, true), '₹48,500');
  assert.equal(formatMoneyDisplay(123456700n, 'INR', 2, true), '₹12,34,567');
  assert.deepEqual(getHalfOpenCycleRange(25, 2027, 1), {
    from: '2027-01-25',
    toExclusive: '2027-02-25',
  });
  assert.throws(() => parseDecimalToMinor('1e5'));
  assert.throws(() => parseDecimalToMinor('-10.00'));
  assert.throws(() => parseDecimalToMinor('10.123'));
});
