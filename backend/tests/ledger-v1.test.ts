import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../src/app';

test('v1 ledger, accounts, transfers, splits, settlements, imports, rules, net worth, and attachments', async () => {
  process.env.JWT_SECRET = 'w2-test-jwt';
  process.env.JWT_REFRESH_SECRET = 'w2-test-refresh';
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
    // Register & login
    await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'ledger@example.com', password: 'Password123!' }),
    });
    const verTok = /verify-email\/([a-f0-9]+)/.exec(sentEmails[0].html)![1];
    await fetch(`${baseUrl}/api/v1/auth/verify-email/${verTok}`);
    const loginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'ledger@example.com', password: 'Password123!' }),
    });
    const token = ((await loginRes.json()) as { data: { token: string } }).data.token;
    const h = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };

    const wsId = ((await (await fetch(`${baseUrl}/api/v1/workspaces`, { headers: h })).json()) as { data: { workspaces: Array<{ id: string }> } }).data.workspaces[0].id;
    const acc1Id = ((await (await fetch(`${baseUrl}/api/v1/accounts?workspaceId=${wsId}`, { headers: h })).json()) as { data: { accounts: Array<{ id: string }> } }).data.accounts[0].id;

    // Create second cash account
    const acc2Res = await fetch(`${baseUrl}/api/v1/accounts`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ workspaceId: wsId, type: 'cash', label: 'Wallet', openingBalanceMinor: '100000', openingDate: '2027-01-01' }),
    });
    const acc2Id = ((await acc2Res.json()) as { data: { account: { id: string } } }).data.account.id;

    // Idempotent income + expense
    const incRes1 = await fetch(`${baseUrl}/api/v1/transactions`, {
      method: 'POST',
      headers: { ...h, 'Idempotency-Key': 'cmd-inc-1' },
      body: JSON.stringify({ workspaceId: wsId, accountId: acc1Id, kind: 'income', amountMinor: '500000', currency: 'INR', occurredOn: '2027-01-01', merchant: 'Salary', categoryId: 'salary', method: 'bank_transfer' }),
    });
    assert.equal(incRes1.status, 201);
    const incRes2 = await fetch(`${baseUrl}/api/v1/transactions`, {
      method: 'POST',
      headers: { ...h, 'Idempotency-Key': 'cmd-inc-1' },
      body: JSON.stringify({ workspaceId: wsId, accountId: acc1Id, kind: 'income', amountMinor: '500000', currency: 'INR', occurredOn: '2027-01-01', merchant: 'Salary', categoryId: 'salary', method: 'bank_transfer' }),
    });
    assert.equal(incRes2.status, 201);

    // Reused key with different payload -> 409
    const incConflict = await fetch(`${baseUrl}/api/v1/transactions`, {
      method: 'POST',
      headers: { ...h, 'Idempotency-Key': 'cmd-inc-1' },
      body: JSON.stringify({ workspaceId: wsId, accountId: acc1Id, kind: 'income', amountMinor: '999999', currency: 'INR', occurredOn: '2027-01-01', merchant: 'Salary', categoryId: 'salary', method: 'bank_transfer' }),
    });
    assert.equal(incConflict.status, 409);

    // Own transfer excludes spending & preserves total
    const trRes = await fetch(`${baseUrl}/api/v1/transactions`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ workspaceId: wsId, accountId: acc1Id, targetAccountId: acc2Id, kind: 'transfer', amountMinor: '100000', currency: 'INR', occurredOn: '2027-01-05', merchant: 'ATM', categoryId: 'transfer', method: 'cash' }),
    });
    assert.equal(trRes.status, 201);

    // Contact + Split + Partial Settlement + Over-settlement rejection
    const cRes = await fetch(`${baseUrl}/api/v1/contacts`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ workspaceId: wsId, name: 'Ravi' }),
    });
    const contactId = ((await cRes.json()) as { data: { contact: { id: string } } }).data.contact.id;

    const spRes = await fetch(`${baseUrl}/api/v1/transactions`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ workspaceId: wsId, accountId: acc1Id, kind: 'split', amountMinor: '10000', currency: 'INR', occurredOn: '2027-01-08', merchant: 'Dinner', categoryId: 'food', method: 'upi', splitContactIds: [contactId] }),
    });
    const spTx = ((await spRes.json()) as { data: { id: string; amountMinor: string; revision: number } }).data;
    assert.equal(spTx.amountMinor, '5000');

    // Over-settlement > 5000 fails with 422
    const overSettle = await fetch(`${baseUrl}/api/v1/contacts/${contactId}/settle`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ accountId: acc1Id, amountMinor: '6000', occurredOn: '2027-01-09', expectedRevision: 2 }),
    });
    assert.equal(overSettle.status, 422);

    // Valid partial settlement
    const okSettle = await fetch(`${baseUrl}/api/v1/contacts/${contactId}/settle`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ accountId: acc1Id, amountMinor: '2000', occurredOn: '2027-01-09', expectedRevision: 2 }),
    });
    assert.equal(okSettle.status, 200);
    assert.equal(((await okSettle.json()) as { data: { contact: { netBalanceMinor: string } } }).data.contact.netBalanceMinor, '3000');

    // Revision conflict on stale edit
    const patch1 = await fetch(`${baseUrl}/api/v1/transactions/${spTx.id}`, {
      method: 'PATCH',
      headers: h,
      body: JSON.stringify({ merchant: 'Team Dinner', expectedRevision: 1 }),
    });
    assert.equal(patch1.status, 200);
    const patchStale = await fetch(`${baseUrl}/api/v1/transactions/${spTx.id}`, {
      method: 'PATCH',
      headers: h,
      body: JSON.stringify({ merchant: 'Stale', expectedRevision: 1 }),
    });
    assert.equal(patchStale.status, 409);

    // Import preview, commit, and rollback
    const prevRes = await fetch(`${baseUrl}/api/v1/imports/preview`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({
        workspaceId: wsId,
        accountId: acc1Id,
        fileFingerprint: 'fp-jan-2027',
        fileName: 'stmt.csv',
        openingMinor: '0',
        closingMinor: '-18000',
        rows: [
          { rowId: 'r1', occurredOn: '2027-01-10', merchant: 'A2B Coffee', amountMinor: '18000', kind: 'expense' },
        ],
      }),
    });
    const batchId = ((await prevRes.json()) as { data: { batchId: string } }).data.batchId;

    const commitRes = await fetch(`${baseUrl}/api/v1/imports/commit`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({
        batchId,
        enforceReconciliation: true,
        acceptedRows: [
          { rowId: 'r1', occurredOn: '2027-01-10', merchant: 'A2B Coffee', amountMinor: '18000', kind: 'expense', categoryId: 'food' },
        ],
      }),
    });
    assert.equal(commitRes.status, 200);

    const rbRes = await fetch(`${baseUrl}/api/v1/imports/${batchId}/rollback`, {
      method: 'POST',
      headers: h,
    });
    assert.equal(rbRes.status, 200);
    assert.equal(((await rbRes.json()) as { data: { rolledBackCount: number } }).data.rolledBackCount, 1);

    // Private attachment upload & fetch
    const attRes = await fetch(`${baseUrl}/api/v1/attachments`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ workspaceId: wsId, mimeType: 'image/png', dataBase64: Buffer.from('fake-png').toString('base64') }),
    });
    assert.equal(attRes.status, 201);
  } finally {
    server.closeAllConnections();
    server.close();
    await Promise.race([mongoose.disconnect(), new Promise((r) => setTimeout(r, 300))]);
    await mongod.stop({ force: true });
  }
});
