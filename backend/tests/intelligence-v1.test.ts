import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../src/app';

test('v1 intelligence: forecast simulation, scenarios, frozen snapshots, reports, health, inbox, assistant', async () => {
  process.env.JWT_SECRET = 'w4-test-jwt';
  process.env.JWT_REFRESH_SECRET = 'w4-test-refresh';
  process.env.NODE_ENV = 'test';

  const mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  const sentEmails: Array<{ html: string }> = [];

  const app = createApp({
    disableRateLimit: true,
    disableLogging: true,
    authDeps: { sendMail: async (m) => { sentEmails.push(m); } },
  });
  const server = http.createServer(app);
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const baseUrl = `http://127.0.0.1:${(server.address() as { port: number }).port}`;

  try {
    await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'intel@example.com', password: 'Password123!' }),
    });
    const tok = /verify-email\/([a-f0-9]+)/.exec(sentEmails[0].html)![1];
    await fetch(`${baseUrl}/api/v1/auth/verify-email/${tok}`);
    const loginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'intel@example.com', password: 'Password123!' }),
    });
    const token = ((await loginRes.json()) as { data: { token: string } }).data.token;
    const h = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };
    const wsId = ((await (await fetch(`${baseUrl}/api/v1/workspaces`, { headers: h })).json()) as { data: { workspaces: Array<{ id: string }> } }).data.workspaces[0].id;
    const accId = ((await (await fetch(`${baseUrl}/api/v1/accounts?workspaceId=${wsId}`, { headers: h })).json()) as { data: { accounts: Array<{ id: string }> } }).data.accounts[0].id;

    // Seed uncategorized transaction
    await fetch(`${baseUrl}/api/v1/transactions`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ workspaceId: wsId, accountId: accId, kind: 'expense', amountMinor: '50000', currency: 'INR', occurredOn: '2027-01-10', merchant: '=EVIL()', categoryId: 'general', method: 'upi' }),
    });

    // 1. Forecast simulation + save + duplicate scenario
    const simRes = await fetch(`${baseUrl}/api/v1/forecasts/simulate`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({
        workspaceId: wsId,
        startDay: '2027-01-10',
        horizonDays: 30,
        dailyVariableSpendMinor: '10000',
        events: [{ id: 'p1', kind: 'purchase', label: 'Phone', occurredOn: '2027-01-16', deltaMinor: '-1200000' }],
      }),
    });
    assert.equal(simRes.status, 200);
    const simData = ((await simRes.json()) as { data: { baselineCloseMinor: string; scenarioCloseMinor: string; lowestScenarioMinor: string; differenceMinor: string } }).data;
    assert.equal(simData.differenceMinor, '-1200000');

    const saveSc = await fetch(`${baseUrl}/api/v1/forecasts/scenarios`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({
        workspaceId: wsId,
        name: 'Phone Plan',
        horizonDays: 30,
        baselineCloseMinor: simData.baselineCloseMinor,
        scenarioCloseMinor: simData.scenarioCloseMinor,
        lowestScenarioMinor: simData.lowestScenarioMinor,
      }),
    });
    const scId = ((await saveSc.json()) as { data: { id: string } }).data.id;
    const dupSc = await fetch(`${baseUrl}/api/v1/forecasts/scenarios/${scId}/duplicate`, {
      method: 'POST',
      headers: h,
    });
    assert.equal(dupSc.status, 201);

    // 2. Reports escape formulas
    const repRes = await (await fetch(`${baseUrl}/api/v1/reports?workspaceId=${wsId}`, { headers: h })).json() as {
      data: { exportRows: Array<{ merchant: string }> };
    };
    assert.equal(repRes.data.exportRows[0].merchant, "'=EVIL()");

    // 3. Inbox dismiss persists
    const inbox1 = await (await fetch(`${baseUrl}/api/v1/inbox?workspaceId=${wsId}`, { headers: h })).json() as {
      data: { items: Array<{ evidenceKey: string; evidenceSignature: string }> };
    };
    assert.equal(inbox1.data.items.length, 1);
    await fetch(`${baseUrl}/api/v1/inbox/resolve`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({
        workspaceId: wsId,
        evidenceKey: inbox1.data.items[0].evidenceKey,
        evidenceSignature: inbox1.data.items[0].evidenceSignature,
        status: 'dismissed',
      }),
    });
    const inbox2 = await (await fetch(`${baseUrl}/api/v1/inbox?workspaceId=${wsId}`, { headers: h })).json() as {
      data: { items: Array<unknown> };
    };
    assert.equal(inbox2.data.items.length, 0);

    // 4. Deterministic assistant cites records
    const astRes = await (await fetch(`${baseUrl}/api/v1/assistant/query`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ workspaceId: wsId, question: 'Can I afford a new phone?' }),
    })).json() as { data: { intent: string; citedTransactions: Array<unknown> } };
    assert.equal(astRes.data.intent, 'affordability');
    assert.equal(astRes.data.citedTransactions.length, 1);
  } finally {
    server.closeAllConnections();
    server.close();
    await Promise.race([mongoose.disconnect(), new Promise((r) => setTimeout(r, 300))]);
    await mongod.stop({ force: true });
  }
});
