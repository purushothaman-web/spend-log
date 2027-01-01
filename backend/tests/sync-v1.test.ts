import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../src/app';

async function startTestServer() {
  const mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  process.env.JWT_SECRET = 'test-jwt-secret-sync';
  process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-sync';

  const app = createApp({ disableRateLimit: true, disableLogging: true });
  const server = await new Promise<import('node:http').Server>((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const addr = server.address() as import('node:net').AddressInfo;
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  return {
    baseUrl,
    close: async () => {
      await new Promise<void>((r) => server.close(() => r()));
      await mongoose.disconnect();
      await mongod.stop();
    },
  };
}

test('v1 sync: full bootstrap, web-writer emission, atomic push, conflict, idempotency, and multi-entity sync', async () => {
  const srv = await startTestServer();
  try {
    // Register and verify user via User model
    const reg = await fetch(`${srv.baseUrl}/api/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'sync-user@example.com', password: 'Password123!' }),
    });
    assert.equal(reg.status, 201);

    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const User = require('../models/User');
    const userDoc = await User.findOne({ email: 'sync-user@example.com' });
    const ver = await fetch(`${srv.baseUrl}/api/v1/auth/verify-email/${userDoc.verificationToken}`);
    assert.equal(ver.status, 200);

    const login = await fetch(`${srv.baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'sync-user@example.com', password: 'Password123!' }),
    });
    const loginJson = await login.json();
    const token = loginJson.data.token as string;
    const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };

    const wsRes = await fetch(`${srv.baseUrl}/api/v1/workspaces`, { headers });
    const wsJson = await wsRes.json();
    const workspaceId = wsJson.data.workspaces[0].id as string;

    const accRes = await fetch(`${srv.baseUrl}/api/v1/accounts?workspaceId=${workspaceId}`, { headers });
    const accJson = await accRes.json();
    const accountId = accJson.data.accounts[0].id as string;

    // 1. Web-writer creates a transaction, budget, and goal -> must emit SyncChanges
    const webTx = await fetch(`${srv.baseUrl}/api/v1/transactions`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        workspaceId,
        accountId,
        kind: 'expense',
        amountMinor: '18000',
        currency: 'INR',
        occurredOn: '2027-01-15',
        merchant: 'Saravana Bhavan',
        categoryId: 'food',
        method: 'upi',
      }),
    });
    assert.equal(webTx.status, 201);
    const webTxId = (await webTx.json()).data.id as string;

    const webBudget = await fetch(`${srv.baseUrl}/api/v1/budgets`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        workspaceId,
        cycleKey: '2027-01',
        cycleType: 'monthly',
        categoryId: 'food',
        limitMinor: '500000',
      }),
    });
    assert.equal(webBudget.status, 201);

    const webGoal = await fetch(`${srv.baseUrl}/api/v1/goals`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        workspaceId,
        name: 'Emergency',
        priority: 1,
        targetMinor: '1000000',
        deadlineOn: '2027-12-31',
      }),
    });
    assert.equal(webGoal.status, 201);

    // Pull from seq 0 should see all 3 web mutations in order
    const pull1 = await fetch(`${srv.baseUrl}/api/v1/sync/pull?workspaceId=${workspaceId}&sinceSeq=0`, { headers });
    assert.equal(pull1.status, 200);
    const pull1Json = await pull1.json();
    assert.equal(pull1Json.data.changes.length, 3);
    assert.deepEqual(
      pull1Json.data.changes.map((c: { entityType: string }) => c.entityType),
      ['transaction', 'budget', 'goal']
    );

    // 2. Push rejects missing amountMinor (no '100' default!) and accepts valid multi-entity push
    const pushRes = await fetch(`${srv.baseUrl}/api/v1/sync/push`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        workspaceId,
        operations: [
          {
            operationId: 'op-bad-tx',
            entityId: 'local-1',
            kind: 'transaction.create',
            baseRevision: 0,
            payload: { accountId, kind: 'expense', occurredOn: '2027-01-16', merchant: 'MissingAmt', categoryId: 'food' },
          },
          {
            operationId: 'op-acc-1',
            entityId: 'local-acc-1',
            kind: 'account.create',
            baseRevision: 0,
            payload: { type: 'wallet', label: 'Cash Wallet', openingBalanceMinor: '50000', openingDate: '2027-01-01' },
          },
          {
            operationId: 'op-tx-edit-stale',
            entityId: webTxId,
            kind: 'transaction.delete',
            baseRevision: 99,
            payload: {},
          },
          {
            operationId: 'op-tx-update-ok',
            entityId: webTxId,
            kind: 'transaction.update',
            baseRevision: 1,
            payload: { amountMinor: '22500', merchant: 'Saravana Bhavan T.Nagar', notes: 'Lunch' },
          },
        ],
      }),
    });
    assert.equal(pushRes.status, 200);
    const pushResults = (await pushRes.json()).data.results;
    assert.equal(pushResults[0].status, 'rejected');
    assert.equal(pushResults[1].status, 'accepted');
    assert.equal(pushResults[2].status, 'conflict');
    assert.equal(pushResults[3].status, 'accepted');
    assert.equal(pushResults[3].revision, 2);

    // 3. Reusing operationId with different payload is rejected; same payload replays idempotently
    const replaySame = await fetch(`${srv.baseUrl}/api/v1/sync/push`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        workspaceId,
        operations: [
          {
            operationId: 'op-acc-1',
            entityId: 'local-acc-1',
            kind: 'account.create',
            baseRevision: 0,
            payload: { type: 'wallet', label: 'Cash Wallet', openingBalanceMinor: '50000', openingDate: '2027-01-01' },
          },
        ],
      }),
    });
    assert.equal((await replaySame.json()).data.results[0].status, 'accepted');

    const replayDifferent = await fetch(`${srv.baseUrl}/api/v1/sync/push`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        workspaceId,
        operations: [
          {
            operationId: 'op-acc-1',
            entityId: 'local-acc-1',
            kind: 'account.create',
            baseRevision: 0,
            payload: { type: 'wallet', label: 'Mutated Wallet', openingBalanceMinor: '999', openingDate: '2027-01-01' },
          },
        ],
      }),
    });
    assert.equal((await replayDifferent.json()).data.results[0].status, 'rejected');

    // 4. Bootstrap includes full workspace, accounts, transactions, budgets, goals, and watermarkSeq
    const bootRes = await fetch(`${srv.baseUrl}/api/v1/sync/bootstrap?workspaceId=${workspaceId}`, { headers });
    assert.equal(bootRes.status, 200);
    const boot = (await bootRes.json()).data;
    assert.equal(boot.accounts.length, 2);
    assert.equal(boot.transactions.length, 1);
    assert.equal(boot.transactions[0].notes, 'Lunch');
    assert.equal(boot.budgets.length, 1);
    assert.equal(boot.goals.length, 1);
    assert.ok(boot.watermarkSeq >= 5);

    // 5. Invalid future cursor returns 410
    const badPull = await fetch(`${srv.baseUrl}/api/v1/sync/pull?workspaceId=${workspaceId}&sinceSeq=9999`, { headers });
    assert.equal(badPull.status, 410);

    const adjustments = [['adjustment', '-50000'], ['adjustment', '50000'], ['adjustment', '0'], ['expense', '-1']];
    const operations = adjustments.map(([kind, amountMinor], index) => ({
      operationId: 'op-reconcile-' + index, entityId: 'reconcile-' + index,
      kind: 'transaction.create', baseRevision: 0,
      payload: { accountId, kind, amountMinor, occurredOn: '2027-01-16', merchant: 'Reconciliation', categoryId: 'adjustment' },
    }));
    for (let attempt = 0; attempt < 2; attempt++) {
      const result = await fetch(srv.baseUrl + '/api/v1/sync/push', {
        method: 'POST', headers, body: JSON.stringify({ workspaceId, operations }),
      });
      assert.deepEqual((await result.json()).data.results.map((item: {status: string}) => item.status),
        ['accepted', 'accepted', 'rejected', 'rejected']);
    }
    const after = await fetch(srv.baseUrl + '/api/v1/sync/bootstrap?workspaceId=' + workspaceId, { headers });
    const rows: Array<{kind: string, amountMinor: string}> = (await after.json()).data.transactions;
    assert.deepEqual(rows.filter(t => t.kind === 'adjustment').map(t => t.amountMinor).sort(), ['-50000', '50000']);
  } finally {
    await srv.close();
  }
});
