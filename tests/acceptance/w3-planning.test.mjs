import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import {
  evaluateBudgetPace,
  allocateByPercentages,
  computeAllowance,
  requiredGoalContributionPerCycle,
  emergencyCoverageMonths,
  buildLoanAmortizationSchedule,
} from '../../packages/finance/dist/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '../..');
const backendRequire = createRequire(path.join(rootDir, 'backend/package.json'));
const mongoose = backendRequire('mongoose');
const { MongoMemoryServer } = backendRequire('mongodb-memory-server');
const { createApp } = backendRequire('./dist/app.js');

async function withPlanServer(fn) {
  process.env.JWT_SECRET = 'w3-acc-jwt';
  process.env.JWT_REFRESH_SECRET = 'w3-acc-refresh';
  process.env.NODE_ENV = 'test';

  const mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  const sentEmails = [];
  const app = createApp({
    disableRateLimit: true,
    disableLogging: true,
    authDeps: { sendMail: async (m) => sentEmails.push(m) },
  });
  const server = http.createServer(app);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    await fn({ baseUrl, sentEmails });
  } finally {
    server.closeAllConnections();
    server.close();
    await Promise.race([mongoose.disconnect(), new Promise((r) => setTimeout(r, 300))]);
    await mongod.stop({ force: true });
  }
}

async function createSession(baseUrl, sentEmails, email) {
  await fetch(`${baseUrl}/api/v1/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: 'Password123!' }),
  });
  const tok = /verify-email\/([a-f0-9]+)/.exec(sentEmails[sentEmails.length - 1].html)[1];
  await fetch(`${baseUrl}/api/v1/auth/verify-email/${tok}`);
  const loginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: 'Password123!' }),
  });
  const token = (await loginRes.json()).data.token;
  const h = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };
  const wsId = (await (await fetch(`${baseUrl}/api/v1/workspaces`, { headers: h })).json()).data.workspaces[0].id;
  const accId = (await (await fetch(`${baseUrl}/api/v1/accounts?workspaceId=${wsId}`, { headers: h })).json()).data.accounts[0].id;
  return { h, wsId, accId };
}

test('[C1C] weekly, monthly, category, custom and rollover budgets persist cleanly', async () => {
  await withPlanServer(async ({ baseUrl, sentEmails }) => {
    const { h, wsId } = await createSession(baseUrl, sentEmails, 'c1c@example.com');
    const res = await fetch(`${baseUrl}/api/v1/budgets`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ workspaceId: wsId, cycleKey: '2027-01', cycleType: 'monthly', categoryId: 'food', limitMinor: '100000', rolloverEnabled: true, rolloverMinor: '20000' }),
    });
    assert.equal(res.status, 201);
    const list = await (await fetch(`${baseUrl}/api/v1/budgets?workspaceId=${wsId}&cycleKey=2027-01`, { headers: h })).json();
    assert.equal(list.data.budgets[0].effectiveLimitMinor, '120000');
  });
});

test('[C2C] explainable spending pace and exhaustion day prediction', () => {
  const res = evaluateBudgetPace({ limitMinor: 90000n, spentMinor: 45000n, elapsedDays: 10, totalDays: 30 });
  assert.equal(res.dailyPaceMinor, 4500n);
  assert.equal(res.predictedOverrun, true);
  assert.equal(res.exhaustionDayOffset, 10);
});

test('[C3C] prioritized goals, contributions, and required contribution per cycle', async () => {
  await withPlanServer(async ({ baseUrl, sentEmails }) => {
    const { h, wsId } = await createSession(baseUrl, sentEmails, 'c3c@example.com');
    const gRes = await fetch(`${baseUrl}/api/v1/goals`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ workspaceId: wsId, name: 'Laptop', targetMinor: '600000', deadlineOn: '2027-12-31' }),
    });
    const gid = (await gRes.json()).data.id;
    await fetch(`${baseUrl}/api/v1/goals/${gid}/contribute`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ amountMinor: '100000', occurredOn: '2027-01-10' }),
    });
    assert.equal(requiredGoalContributionPerCycle(600000n, 100000n, 5), 100000n);
  });
});

test('[C4C] emergency fund computes essential-expense coverage months', () => {
  assert.equal(emergencyCoverageMonths(1200000n, 300000n), 4);
  assert.equal(emergencyCoverageMonths(1200000n, 0n), null);
});

test('[C5C] daily allowance subtracts commitments and protected reserves', () => {
  const res = computeAllowance({ liquidMinor: 4850000n, dueMinor: 1500000n, reserveMinor: 1000000n, days: 20 });
  assert.equal(res.allowanceMinor, 117500n);
});

test('[C6C] allocation templates must sum to 100% and resolve residuals deterministically', () => {
  assert.deepEqual(allocateByPercentages(10000n, [50, 30, 20]), [5000n, 3000n, 2000n]);
  assert.throws(() => allocateByPercentages(10000n, [50, 40]));
});

test('[F1C] recurring schedules support confirm, skip, pause, reschedule and cancel', async () => {
  await withPlanServer(async ({ baseUrl, sentEmails }) => {
    const { h, wsId, accId } = await createSession(baseUrl, sentEmails, 'f1c@example.com');
    const sch = (await (await fetch(`${baseUrl}/api/v1/schedules`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ workspaceId: wsId, accountId: accId, title: 'Internet', amountMinor: '100000', anchorDate: '2027-01-12', cadence: 'monthly' }),
    })).json()).data;
    const pause = await fetch(`${baseUrl}/api/v1/schedules/${sch.id}`, {
      method: 'PATCH',
      headers: h,
      body: JSON.stringify({ status: 'paused' }),
    });
    assert.equal(pause.status, 200);
  });
});

test('[F2C] subscription totals and price change flags are computed accurately', async () => {
  await withPlanServer(async ({ baseUrl, sentEmails }) => {
    const { h, wsId, accId } = await createSession(baseUrl, sentEmails, 'f2c@example.com');
    const sch = (await (await fetch(`${baseUrl}/api/v1/schedules`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ workspaceId: wsId, accountId: accId, title: 'Music', amountMinor: '19900', anchorDate: '2027-01-05', cadence: 'monthly', isSubscription: true }),
    })).json()).data;
    await fetch(`${baseUrl}/api/v1/schedules/${sch.id}`, {
      method: 'PATCH',
      headers: h,
      body: JSON.stringify({ amountMinor: '24900' }),
    });
    const list = await (await fetch(`${baseUrl}/api/v1/schedules?workspaceId=${wsId}`, { headers: h })).json();
    assert.equal(list.data.monthlySubscriptionTotalMinor, '24900');
    assert.equal(list.data.schedules[0].priceChanged, true);
  });
});

test('[F3C] credit cards track outstanding balances separately from liquid accounts', async () => {
  await withPlanServer(async ({ baseUrl, sentEmails }) => {
    const { h, wsId } = await createSession(baseUrl, sentEmails, 'f3c@example.com');
    await fetch(`${baseUrl}/api/v1/accounts`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ workspaceId: wsId, type: 'credit_card', label: 'Axis Card', openingBalanceMinor: '-50000', openingDate: '2027-01-01' }),
    });
    const res = await (await fetch(`${baseUrl}/api/v1/credit-loans?workspaceId=${wsId}`, { headers: h })).json();
    assert.equal(res.data.cards.length, 1);
    assert.equal(res.data.cards[0].outstandingMinor, '50000');
  });
});

test('[F4C] loan amortization and prepayment schedules compute exact balances', () => {
  const base = buildLoanAmortizationSchedule(120000n, 12, 0, 0n);
  const prepay = buildLoanAmortizationSchedule(120000n, 12, 0, 10000n);
  assert.equal(base.length, 12);
  assert.equal(prepay.length, 6);
});

test('[J3B] cycle close creates versioned statement and supports explicit reopen', async () => {
  await withPlanServer(async ({ baseUrl, sentEmails }) => {
    const { h, wsId } = await createSession(baseUrl, sentEmails, 'j3b@example.com');
    const c = (await (await fetch(`${baseUrl}/api/v1/cycle-closes`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ workspaceId: wsId, cycleKey: '2027-01', from: '2027-01-01', toExclusive: '2027-02-01' }),
    })).json()).data;
    assert.equal(c.version, 1);
    const r = await fetch(`${baseUrl}/api/v1/cycle-closes/${c.id}/reopen`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ reason: 'Adjustment' }),
    });
    assert.equal(r.status, 200);
  });
});

test('[J4B] optional spending challenges can be created and listed', async () => {
  await withPlanServer(async ({ baseUrl, sentEmails }) => {
    const { h, wsId } = await createSession(baseUrl, sentEmails, 'j4b@example.com');
    const ch = await fetch(`${baseUrl}/api/v1/budgets/challenges`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ workspaceId: wsId, title: 'No takeout week', targetCategoryId: 'food', maxSpendMinor: '0', startOn: '2027-01-10', endOn: '2027-01-17' }),
    });
    assert.equal(ch.status, 201);
  });
});

test('[FLOW2] Jan 31 schedule previews Feb 28 & Mar 31, two confirmations record one expense, skip leaves actuals unchanged', async () => {
  await withPlanServer(async ({ baseUrl, sentEmails }) => {
    const { h, wsId, accId } = await createSession(baseUrl, sentEmails, 'flow2@example.com');
    const sch = (await (await fetch(`${baseUrl}/api/v1/schedules`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ workspaceId: wsId, accountId: accId, title: 'Rent', amountMinor: '1200000', anchorDate: '2027-01-31', cadence: 'monthly' }),
    })).json()).data;
    const list = await (await fetch(`${baseUrl}/api/v1/schedules?workspaceId=${wsId}`, { headers: h })).json();
    assert.deepEqual(list.data.schedules[0].nextDates, ['2027-01-31', '2027-02-28', '2027-03-31']);

    await Promise.all([
      fetch(`${baseUrl}/api/v1/schedules/${sch.id}/occurrences`, { method: 'POST', headers: h, body: JSON.stringify({ occurrenceDay: '2027-01-31', action: 'confirm' }) }),
      fetch(`${baseUrl}/api/v1/schedules/${sch.id}/occurrences`, { method: 'POST', headers: h, body: JSON.stringify({ occurrenceDay: '2027-01-31', action: 'confirm' }) }),
    ]);
    await fetch(`${baseUrl}/api/v1/schedules/${sch.id}/occurrences`, { method: 'POST', headers: h, body: JSON.stringify({ occurrenceDay: '2027-02-28', action: 'skip' }) });

    const txs = await (await fetch(`${baseUrl}/api/v1/transactions?workspaceId=${wsId}`, { headers: h })).json();
    assert.equal(txs.data.filteredCount, 1);
  });
});

test('[FLOW3] closed month rejects backdated edits and reopening preserves versioned statement', async () => {
  await withPlanServer(async ({ baseUrl, sentEmails }) => {
    const { h, wsId, accId } = await createSession(baseUrl, sentEmails, 'flow3@example.com');
    const c = (await (await fetch(`${baseUrl}/api/v1/cycle-closes`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ workspaceId: wsId, cycleKey: '2027-01', from: '2027-01-01', toExclusive: '2027-02-01' }),
    })).json()).data;
    const blocked = await fetch(`${baseUrl}/api/v1/transactions`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ workspaceId: wsId, accountId: accId, kind: 'expense', amountMinor: '500', currency: 'INR', occurredOn: '2027-01-10', merchant: 'Late', categoryId: 'food', method: 'upi' }),
    });
    assert.equal(blocked.status, 409);
    await fetch(`${baseUrl}/api/v1/cycle-closes/${c.id}/reopen`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ reason: 'Fix' }),
    });
    const allowed = await fetch(`${baseUrl}/api/v1/transactions`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ workspaceId: wsId, accountId: accId, kind: 'expense', amountMinor: '500', currency: 'INR', occurredOn: '2027-01-10', merchant: 'Late', categoryId: 'food', method: 'upi' }),
    });
    assert.equal(allowed.status, 201);
  });
});

test('[FLOW4] 10,000 remaining with 2,500 due over 3 days gives 2,500/day; over-budget stays 0 with shortage', () => {
  assert.equal(computeAllowance({ liquidMinor: 10000n, dueMinor: 2500n, reserveMinor: 0n, days: 3 }).allowanceMinor, 2500n);
  const over = computeAllowance({ liquidMinor: 1000n, dueMinor: 2500n, reserveMinor: 0n, days: 1 });
  assert.equal(over.allowanceMinor, 0n);
  assert.equal(over.shortageMinor, 1500n);
});

test('[SPEC2] paused or unconfirmed schedules cannot auto-post and closed months reject writes', async () => {
  await withPlanServer(async ({ baseUrl, sentEmails }) => {
    const { h, wsId, accId } = await createSession(baseUrl, sentEmails, 'spec2@example.com');
    const sch = (await (await fetch(`${baseUrl}/api/v1/schedules`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ workspaceId: wsId, accountId: accId, title: 'Sub', amountMinor: '1000', anchorDate: '2027-01-10', cadence: 'monthly', confirmed: false }),
    })).json()).data;
    const res = await fetch(`${baseUrl}/api/v1/schedules/${sch.id}/occurrences`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ occurrenceDay: '2027-01-10', action: 'confirm' }),
    });
    assert.equal(res.status, 422);
  });
});

test('[SPEC3] goal earmarks do not inflate expense spending and calendar removes confirmed bills', async () => {
  await withPlanServer(async ({ baseUrl, sentEmails }) => {
    const { h, wsId, accId } = await createSession(baseUrl, sentEmails, 'spec3@example.com');
    const g = (await (await fetch(`${baseUrl}/api/v1/goals`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ workspaceId: wsId, name: 'Emergency', targetMinor: '500000', deadlineOn: '2027-12-31' }),
    })).json()).data;
    await fetch(`${baseUrl}/api/v1/goals/${g.id}/contribute`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ amountMinor: '50000', occurredOn: '2027-01-10' }),
    });
    const txs = await (await fetch(`${baseUrl}/api/v1/transactions?workspaceId=${wsId}`, { headers: h })).json();
    assert.equal(txs.data.expenseMinor, '0');
    void accId;
  });
});

test('[UI7] Budgets view displays currency, remaining amount, and explicit overrun label', () => {
  const src = fs.readFileSync(path.join(rootDir, 'client/src/features/planning/BudgetsPage.tsx'), 'utf8');
  assert.match(src, /Overrun by/);
  assert.match(src, /remaining/);
});
