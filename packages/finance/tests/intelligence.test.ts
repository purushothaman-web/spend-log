import test from 'node:test';
import assert from 'node:assert/strict';
import {
  projectCashFlowSeries,
  evaluateFrozenForecast,
  detectAnomaliesMAD,
  computeHealthScore,
  classifyAssistantIntent,
} from '../src/index.js';

test('intelligence: multi-horizon forecast, accuracy near-zero suppression, MAD anomalies, health score, intent', () => {
  const flows = new Map<string, bigint>([['2027-01-15', -1200000n]]);
  const fc = projectCashFlowSeries({
    startDay: '2027-01-10',
    openingMinor: 4850000n,
    horizonDays: 30,
    dailyVariableSpendMinor: 35000n,
    scheduledFlowsByDay: flows,
    events: [{ id: 'e1', kind: 'purchase', label: 'Phone', occurredOn: '2027-01-16', deltaMinor: -1200000n }],
  });
  assert.equal(fc.days.length, 30);
  assert.equal(fc.differenceMinor, -1200000n);

  const nearZero = evaluateFrozenForecast(500n, 100n);
  assert.equal(nearZero.percentageError, null);
  assert.equal(nearZero.absoluteErrorMinor, 400n);

  const anomalies = detectAnomaliesMAD([
    { id: '1', amountMinor: 100n, merchant: 'Tea', occurredOn: '2027-01-01' },
    { id: '2', amountMinor: 110n, merchant: 'Tea', occurredOn: '2027-01-02' },
    { id: '3', amountMinor: 120n, merchant: 'Tea', occurredOn: '2027-01-03' },
    { id: '4', amountMinor: 105n, merchant: 'Tea', occurredOn: '2027-01-04' },
    { id: '5', amountMinor: 115n, merchant: 'Tea', occurredOn: '2027-01-05' },
    { id: '6', amountMinor: 900n, merchant: 'Tea', occurredOn: '2027-01-06' },
  ]);
  assert.equal(anomalies.length, 1);
  assert.equal(anomalies[0].id, '6');

  const suppressedHealth = computeHealthScore({
    positiveIncomeMinor: 100000n,
    surplusMinor: 20000n,
    budgetsTotal: 0,
    budgetsWithinLimit: 0,
    emergencyCurrentMinor: null,
    emergencyTargetMinor: null,
    liquidAfterCommitmentsMinor: 50000n,
    liquidTotalMinor: 100000n,
  });
  assert.equal(suppressedHealth.overallScore, null);
  assert.equal(classifyAssistantIntent('Can I afford a 12000 phone?'), 'affordability');
});
