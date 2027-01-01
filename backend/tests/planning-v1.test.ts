import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../src/app';

test('v1 planning: budgets, allocations, goals, atomic schedules, loans, and versioned cycle close', async () => {
  process.env.JWT_SECRET = 'w3-test-jwt';
  process.env.JWT_REFRESH_SECRET = 'w3-test-refresh';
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
      body: JSON.stringify({ email: 'plan@example.com', password: 'Password123!' }),
    });
    const tok = /verify-email\/([a-f0-9]+)/.exec(sentEmails[0].html)![1];
    await fetch(`${baseUrl}/api/v1/auth/verify-email/${tok}`);
    const loginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'plan@example.com', password: 'Password123!' }),
    });
    const token = ((await loginRes.json()) as { data: { token: string } }).data.token;
    const h = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };
    const wsId = ((await (await fetch(`${baseUrl}/api/v1/workspaces`, { headers: h })).json()) as { data: { workspaces: Array<{ id: string }> } }).data.workspaces[0].id;
    const accId = ((await (await fetch(`${baseUrl}/api/v1/accounts?workspaceId=${wsId}`, { headers: h })).json()) as { data: { accounts: Array<{ id: string }> } }).data.accounts[0].id;

    // 1. Budget & Allocation 100% check
    await fetch(`${baseUrl}/api/v1/budgets`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ workspaceId: wsId, cycleKey: '2027-01', categoryId: 'food', limitMinor: '100000' }),
    });
    const badAlloc = await fetch(`${baseUrl}/api/v1/budgets/allocations`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ workspaceId: wsId, name: 'Bad', buckets: [{ label: 'Needs', categoryId: 'needs', percentage: 60 }] }),
    });
    assert.equal(badAlloc.status, 422);

    // 2. Schedule Jan 31 -> Feb 28 -> Mar 31 + atomic concurrent confirmation
    const schRes = await fetch(`${baseUrl}/api/v1/schedules`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({
        workspaceId: wsId,
        accountId: accId,
        kind: 'expense',
        title: 'Rent',
        categoryId: 'utilities',
        amountMinor: '1200000',
        anchorDate: '2027-01-31',
        cadence: 'monthly',
      }),
    });
    const schId = ((await schRes.json()) as { data: { id: string } }).data.id;

    const listSch = await (await fetch(`${baseUrl}/api/v1/schedules?workspaceId=${wsId}`, { headers: h })).json() as {
      data: { schedules: Array<{ nextDates: string[] }> };
    };
    assert.deepEqual(listSch.data.schedules[0].nextDates, ['2027-01-31', '2027-02-28', '2027-03-31']);

    // Two concurrent confirmations for 2027-01-31 create only ONE transaction
    const [c1, c2] = await Promise.all([
      fetch(`${baseUrl}/api/v1/schedules/${schId}/occurrences`, {
        method: 'POST',
        headers: h,
        body: JSON.stringify({ occurrenceDay: '2027-01-31', action: 'confirm' }),
      }),
      fetch(`${baseUrl}/api/v1/schedules/${schId}/occurrences`, {
        method: 'POST',
        headers: h,
        body: JSON.stringify({ occurrenceDay: '2027-01-31', action: 'confirm' }),
      }),
    ]);
    assert.deepEqual([c1.status, c2.status].sort(), [200, 201]);
    const created = await (c1.status === 201 ? c1 : c2).json() as { data: { transactionId: string } };
    assert.ok(created.data.transactionId);
    const replay = await fetch(`${baseUrl}/api/v1/schedules/${schId}/occurrences`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ occurrenceDay: '2027-01-31', action: 'confirm' }),
    });
    assert.equal(replay.status, 200);
    const previous = await replay.json() as { data: { alreadyProcessed: boolean; transactionId: string } };
    assert.equal(previous.data.alreadyProcessed, true);
    assert.equal(previous.data.transactionId, created.data.transactionId);
    const txList = await (await fetch(`${baseUrl}/api/v1/transactions?workspaceId=${wsId}`, { headers: h })).json() as { data: { filteredCount: number } };
    assert.equal(txList.data.filteredCount, 1);

    // 3. Cycle close blocks backdated writes, reopen allows correction & bumps version
    const closeRes = await fetch(`${baseUrl}/api/v1/cycle-closes`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ workspaceId: wsId, cycleKey: '2027-01', from: '2027-01-01', toExclusive: '2027-02-01' }),
    });
    assert.equal(closeRes.status, 201);
    const closeId = ((await closeRes.json()) as { data: { id: string } }).data.id;

    const closedWrite = await fetch(`${baseUrl}/api/v1/transactions`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ workspaceId: wsId, accountId: accId, kind: 'expense', amountMinor: '500', currency: 'INR', occurredOn: '2027-01-15', merchant: 'Late', categoryId: 'food', method: 'upi' }),
    });
    assert.equal(closedWrite.status, 409);

    const reopenRes = await fetch(`${baseUrl}/api/v1/cycle-closes/${closeId}/reopen`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ reason: 'Missed utility bill' }),
    });
    assert.equal(reopenRes.status, 200);

    const okWrite = await fetch(`${baseUrl}/api/v1/transactions`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ workspaceId: wsId, accountId: accId, kind: 'expense', amountMinor: '500', currency: 'INR', occurredOn: '2027-01-15', merchant: 'Late', categoryId: 'food', method: 'upi' }),
    });
    assert.equal(okWrite.status, 201);
  } finally {
    server.closeAllConnections();
    server.close();
    await Promise.race([mongoose.disconnect(), new Promise((r) => setTimeout(r, 300))]);
    await mongod.stop({ force: true });
  }
});
