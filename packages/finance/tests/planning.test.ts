import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateBudgetPace,
  allocateByPercentages,
  requiredGoalContributionPerCycle,
  emergencyCoverageMonths,
  buildLoanAmortizationSchedule,
} from '../src/index.js';

test('planning: budget pace, allocation 100%, goal ceiling, emergency coverage, loan schedule', () => {
  const b = evaluateBudgetPace({
    limitMinor: 100000n,
    rolloverMinor: 20000n,
    spentMinor: 60000n,
    elapsedDays: 10,
    totalDays: 30,
  });
  assert.equal(b.effectiveLimitMinor, 120000n);
  assert.equal(b.remainingMinor, 60000n);
  assert.equal(b.dailyPaceMinor, 6000n);
  assert.equal(b.predictedOverrun, true);
  assert.equal(b.exhaustionDayOffset, 10);

  const alloc = allocateByPercentages(10000n, [50, 30, 20]);
  assert.deepEqual(alloc, [5000n, 3000n, 2000n]);
  assert.throws(() => allocateByPercentages(10000n, [50, 40]));

  assert.equal(requiredGoalContributionPerCycle(10000n, 2500n, 3), 2500n);
  assert.equal(emergencyCoverageMonths(900000n, 300000n), 3);
  assert.equal(emergencyCoverageMonths(900000n, 0n), null);

  const sched = buildLoanAmortizationSchedule(120000n, 12, 0);
  assert.equal(sched.length, 12);
  assert.equal(sched[11].endingBalanceMinor, 0n);
});
