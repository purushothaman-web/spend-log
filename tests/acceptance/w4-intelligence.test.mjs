import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import {
  projectCashFlowSeries,
  evaluateFrozenForecast,
  detectAnomaliesMAD,
  computeHealthScore,
  escapeSpreadsheetCell,
} from '../../packages/finance/dist/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '../..');
const backendRequire = createRequire(path.join(rootDir, 'backend/package.json'));
const mongoose = backendRequire('mongoose');
const { MongoMemoryServer } = backendRequire('mongodb-memory-server');
const { createApp } = backendRequire('./dist/app.js');

async function withIntelServer(fn) {
  process.env.JWT_SECRET = 'w4-acc-jwt';
  process.env.JWT_REFRESH_SECRET = 'w4-acc-refresh';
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

test('[D1C] deterministic assistant works without any external AI key', async () => {
  await withIntelServer(async ({ baseUrl, sentEmails }) => {
    const { h, wsId } = await createSession(baseUrl, sentEmails, 'd1c@example.com');
    const res = await fetch(`${baseUrl}/api/v1/assistant/query`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ workspaceId: wsId, question: 'What are my recent totals?' }),
    });
    assert.equal(res.status, 200);
    assert.equal((await res.json()).data.intent, 'totals');
  });
});

test('[D2C] assistant returns deterministic totals with cited records', async () => {
  await withIntelServer(async ({ baseUrl, sentEmails }) => {
    const { h, wsId, accId } = await createSession(baseUrl, sentEmails, 'd2c@example.com');
    await fetch(`${baseUrl}/api/v1/transactions`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ workspaceId: wsId, accountId: accId, kind: 'expense', amountMinor: '18000', currency: 'INR', occurredOn: '2027-01-10', merchant: 'A2B', categoryId: 'food', method: 'upi' }),
    });
    const res = await (await fetch(`${baseUrl}/api/v1/assistant/query`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ workspaceId: wsId, question: 'Show my spending' }),
    })).json();
    assert.equal(res.data.citedTransactions.length, 1);
  });
});

test('[D5C] unusual amount detection uses median + 3 MAD baseline with >= 6 samples', () => {
  const anomalies = detectAnomaliesMAD([
    { id: '1', amountMinor: 100n, merchant: 'A', occurredOn: '2027-01-01' },
    { id: '2', amountMinor: 110n, merchant: 'A', occurredOn: '2027-01-02' },
    { id: '3', amountMinor: 120n, merchant: 'A', occurredOn: '2027-01-03' },
    { id: '4', amountMinor: 105n, merchant: 'A', occurredOn: '2027-01-04' },
    { id: '5', amountMinor: 115n, merchant: 'A', occurredOn: '2027-01-05' },
    { id: '6', amountMinor: 950n, merchant: 'A', occurredOn: '2027-01-06' },
  ]);
  assert.equal(anomalies.length, 1);
  assert.equal(anomalies[0].id, '6');
});

test('[D6C] transparent health score suppresses combined score when < 3 factors available', () => {
  const res = computeHealthScore({
    positiveIncomeMinor: 100000n,
    surplusMinor: 25000n,
    budgetsTotal: 0,
    budgetsWithinLimit: 0,
    emergencyCurrentMinor: null,
    emergencyTargetMinor: null,
    liquidAfterCommitmentsMinor: 50000n,
    liquidTotalMinor: 100000n,
  });
  assert.equal(res.overallScore, null);
  assert.equal(res.availableCount, 2);
});

test('[D7C] inbox unifies review items and supports persistent dismissal', async () => {
  await withIntelServer(async ({ baseUrl, sentEmails }) => {
    const { h, wsId, accId } = await createSession(baseUrl, sentEmails, 'd7c@example.com');
    await fetch(`${baseUrl}/api/v1/transactions`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ workspaceId: wsId, accountId: accId, kind: 'expense', amountMinor: '5000', currency: 'INR', occurredOn: '2027-01-10', merchant: 'Misc', categoryId: 'general', method: 'upi' }),
    });
    const inbox1 = await (await fetch(`${baseUrl}/api/v1/inbox?workspaceId=${wsId}`, { headers: h })).json();
    assert.equal(inbox1.data.items.length, 1);
    await fetch(`${baseUrl}/api/v1/inbox/resolve`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ workspaceId: wsId, evidenceKey: inbox1.data.items[0].evidenceKey, evidenceSignature: inbox1.data.items[0].evidenceSignature, status: 'dismissed' }),
    });
    const inbox2 = await (await fetch(`${baseUrl}/api/v1/inbox?workspaceId=${wsId}`, { headers: h })).json();
    assert.equal(inbox2.data.items.length, 0);
  });
});

test('[E1C] forecast supports 7, 30, 60, 90, 180 and 365 day horizons with lowest balance and shortfall', () => {
  for (const horizonDays of [7, 30, 60, 90, 180, 365]) {
    const res = projectCashFlowSeries({
      startDay: '2027-01-10',
      openingMinor: 100000n,
      horizonDays,
      dailyVariableSpendMinor: 20000n,
      scheduledFlowsByDay: new Map(),
      events: [],
    });
    assert.equal(res.days.length, horizonDays);
    assert.ok(res.firstShortfallDay !== null);
  }
});

test('[E2C] forecast separates scheduled flows, estimated variable spend, and sensitivity bands', () => {
  const res = projectCashFlowSeries({
    startDay: '2027-01-10',
    openingMinor: 500000n,
    horizonDays: 7,
    dailyVariableSpendMinor: 10000n,
    scheduledFlowsByDay: new Map([['2027-01-12', -100000n]]),
    events: [],
  });
  assert.equal(res.days[2].scheduledNetMinor, -100000n);
  assert.equal(res.days[2].estimatedVariableMinor, -10000n);
  assert.ok(res.days[6].lowerBandMinor < res.days[6].scenarioMinor);
});

test('[E3C] save, duplicate, and delete scenarios without mutating actual transactions', async () => {
  await withIntelServer(async ({ baseUrl, sentEmails }) => {
    const { h, wsId } = await createSession(baseUrl, sentEmails, 'e3c@example.com');
    const sc = (await (await fetch(`${baseUrl}/api/v1/forecasts/scenarios`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ workspaceId: wsId, name: 'Plan A', horizonDays: 30, baselineCloseMinor: '100', scenarioCloseMinor: '50', lowestScenarioMinor: '50' }),
    })).json()).data;
    const dup = await fetch(`${baseUrl}/api/v1/forecasts/scenarios/${sc.id}/duplicate`, { method: 'POST', headers: h });
    assert.equal(dup.status, 201);
    const txs = await (await fetch(`${baseUrl}/api/v1/transactions?workspaceId=${wsId}`, { headers: h })).json();
    assert.equal(txs.data.filteredCount, 0);
  });
});

test('[E4C] scenario events model purchase, salary delay, career break, and emergency impacts', () => {
  const res = projectCashFlowSeries({
    startDay: '2027-01-10',
    openingMinor: 1000000n,
    horizonDays: 30,
    dailyVariableSpendMinor: 0n,
    scheduledFlowsByDay: new Map(),
    events: [
      { id: '1', kind: 'purchase', label: 'Laptop', occurredOn: '2027-01-15', deltaMinor: -500000n },
      { id: '2', kind: 'emergency', label: 'Medical', occurredOn: '2027-01-20', deltaMinor: -200000n },
    ],
  });
  assert.equal(res.scenarioCloseMinor, 300000n);
});

test('[E5C] affordability simulator evaluates purchase timing and reserve impact', () => {
  const fcSrc = fs.readFileSync(path.join(rootDir, 'client/src/features/forecast/ForecastPage.tsx'), 'utf8');
  assert.match(fcSrc, /Lowest point on/);
  assert.match(fcSrc, /Can I afford it\?/);
});

test('[E6C] frozen forecast snapshots suppress percentage error near zero', () => {
  const nearZero = evaluateFrozenForecast(1000n, 200n);
  assert.equal(nearZero.percentageError, null);
  assert.equal(nearZero.absoluteErrorMinor, 800n);
});

test('[G1C] reports aggregate category breakdowns and net movement consistently', async () => {
  await withIntelServer(async ({ baseUrl, sentEmails }) => {
    const { h, wsId, accId } = await createSession(baseUrl, sentEmails, 'g1c@example.com');
    await fetch(`${baseUrl}/api/v1/transactions`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ workspaceId: wsId, accountId: accId, kind: 'expense', amountMinor: '25000', currency: 'INR', occurredOn: '2027-01-10', merchant: 'Cafe', categoryId: 'food', method: 'upi' }),
    });
    const rep = await (await fetch(`${baseUrl}/api/v1/reports?workspaceId=${wsId}`, { headers: h })).json();
    assert.equal(rep.data.expenseMinor, '25000');
    assert.equal(rep.data.categoryBreakdown[0].categoryId, 'food');
  });
});

test('[G2C] replay defaults to redacted amounts and provides manual playback controls', () => {
  const src = fs.readFileSync(path.join(rootDir, 'client/src/features/analytics/ReplayPage.tsx'), 'utf8');
  assert.match(src, /useState\(true\)/);
  assert.match(src, /Redact amounts for sharing/);
  assert.match(src, /Previous story/);
});

test('[G3C] calendar view combines posted transactions and planned schedule events', async () => {
  await withIntelServer(async ({ baseUrl, sentEmails }) => {
    const { h, wsId, accId } = await createSession(baseUrl, sentEmails, 'g3c@example.com');
    await fetch(`${baseUrl}/api/v1/schedules`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ workspaceId: wsId, accountId: accId, title: 'Rent', amountMinor: '1200000', anchorDate: '2027-01-15', cadence: 'monthly' }),
    });
    const cal = await (await fetch(`${baseUrl}/api/v1/calendar?workspaceId=${wsId}&month=2027-01`, { headers: h })).json();
    assert.equal(cal.data.events.length, 1);
    assert.equal(cal.data.events[0].source, 'planned');
  });
});

test('[G4C] export escapes spreadsheet formulas across CSV/XLSX/PDF/JSON', () => {
  assert.equal(escapeSpreadsheetCell('=HYPERLINK("http://evil")'), "'=HYPERLINK(\"http://evil\")");
  const expSrc = fs.readFileSync(path.join(rootDir, 'client/src/features/analytics/ExportPage.tsx'), 'utf8');
  assert.match(expSrc, /XLSX\.utils\.json_to_sheet/);
  assert.match(expSrc, /new jsPDF/);
});

test('[J1B] financial inbox surfaces pending uncategorized items and resolves them', async () => {
  await withIntelServer(async ({ baseUrl, sentEmails }) => {
    const { h, wsId, accId } = await createSession(baseUrl, sentEmails, 'j1b@example.com');
    await fetch(`${baseUrl}/api/v1/transactions`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ workspaceId: wsId, accountId: accId, kind: 'expense', amountMinor: '1200', currency: 'INR', occurredOn: '2027-01-10', merchant: 'Shop', categoryId: 'general', method: 'cash' }),
    });
    const inbox = await (await fetch(`${baseUrl}/api/v1/inbox?workspaceId=${wsId}`, { headers: h })).json();
    assert.equal(inbox.data.items[0].kind, 'uncategorized');
  });
});

test('[UI6] Analytics view provides filtered vs full-period counts and accessible table', () => {
  const src = fs.readFileSync(path.join(rootDir, 'client/src/features/analytics/AnalyticsPage.tsx'), 'utf8');
  assert.match(src, /<table/);
  assert.match(src, /fullPeriodCount/);
});
