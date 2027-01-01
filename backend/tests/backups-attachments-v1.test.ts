import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../src/app';

async function startServer() {
  const mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  process.env.JWT_SECRET = 'test-jwt-secret-07c';
  process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-07c';

  const app = createApp({ disableRateLimit: true, disableLogging: true });
  const server = await new Promise<import('node:http').Server>((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const addr = server.address() as import('node:net').AddressInfo;
  return {
    baseUrl: `http://127.0.0.1:${addr.port}`,
    close: async () => {
      await new Promise<void>((r) => server.close(() => r()));
      await mongoose.disconnect();
      await mongod.stop();
    },
  };
}

test('v1 B3-B5: 1.5MB attachment upload, transactional backup restore + read-back, scoped delete, and assistant sample metadata', async () => {
  const srv = await startServer();
  try {
    await fetch(`${srv.baseUrl}/api/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'b345@example.com', password: 'Password123!' }),
    });
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const User = require('../models/User');
    const userDoc = await User.findOne({ email: 'b345@example.com' });
    await fetch(`${srv.baseUrl}/api/v1/auth/verify-email/${userDoc.verificationToken}`);

    const loginRes = await fetch(`${srv.baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'b345@example.com', password: 'Password123!' }),
    });
    const token = (await loginRes.json()).data.token as string;
    const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };

    const wsRes = await fetch(`${srv.baseUrl}/api/v1/workspaces`, { headers });
    const ws1Id = (await wsRes.json()).data.workspaces[0].id as string;
    const accRes = await fetch(`${srv.baseUrl}/api/v1/accounts?workspaceId=${ws1Id}`, { headers });
    const acc1Id = (await accRes.json()).data.accounts[0].id as string;

    // B3: 1.5 MB decoded base64 (~2 MB JSON) succeeds, >2 MB decoded fails 400
    const buf15 = Buffer.alloc(1_500_000, 1).toString('base64');
    const attOk = await fetch(`${srv.baseUrl}/api/v1/attachments`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ workspaceId: ws1Id, mimeType: 'image/png', dataBase64: buf15 }),
    });
    assert.equal(attOk.status, 201);

    const buf22 = Buffer.alloc(2_200_000, 1).toString('base64');
    const attTooBig = await fetch(`${srv.baseUrl}/api/v1/attachments`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ workspaceId: ws1Id, mimeType: 'image/png', dataBase64: buf22 }),
    });
    assert.equal(attTooBig.status, 400);

    // Seed 2 transactions on different dates
    for (const [merchant, occurredOn] of [
      ['Jan Coffee', '2027-01-10'],
      ['Feb Groceries', '2027-02-10'],
    ]) {
      const txRes = await fetch(`${srv.baseUrl}/api/v1/transactions`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          workspaceId: ws1Id,
          accountId: acc1Id,
          kind: 'expense',
          amountMinor: '15000',
          currency: 'INR',
          occurredOn,
          merchant,
          categoryId: 'food',
          method: 'upi',
        }),
      });
      assert.equal(txRes.status, 201);
    }

    // B5: Assistant reports sampleSize & totalEntries
    const asstRes = await fetch(`${srv.baseUrl}/api/v1/assistant/query`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ workspaceId: ws1Id, question: 'How much did I spend?' }),
    });
    assert.equal(asstRes.status, 200);
    const asst = (await asstRes.json()).data;
    assert.equal(asst.sampleSize, 2);
    assert.equal(asst.totalEntries, 2);
    assert.equal(asst.sampleLimited, false);

    // B4: Export backup -> restore into a second workspace -> verify read-back & idempotency
    const expRes = await fetch(`${srv.baseUrl}/api/v1/backups/export`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ workspaceId: ws1Id, passphrase: 'strong-passphrase' }),
    });
    assert.equal(expRes.status, 200);
    const backup = (await expRes.json()).data.backup;

    const ws2Res = await fetch(`${srv.baseUrl}/api/v1/workspaces`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ name: 'Restored', currency: 'INR', timezone: 'Asia/Kolkata' }),
    });
    assert.equal(ws2Res.status, 201);
    const ws2Id = (await ws2Res.json()).data.workspace.id as string;

    const dryRestore = await fetch(`${srv.baseUrl}/api/v1/backups/restore`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ workspaceId: ws2Id, passphrase: 'strong-passphrase', confirm: false, backup }),
    });
    assert.equal((await dryRestore.json()).data.applied, false);

    const applyRestore = await fetch(`${srv.baseUrl}/api/v1/backups/restore`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ workspaceId: ws2Id, passphrase: 'strong-passphrase', confirm: true, backup }),
    });
    const applyJson = (await applyRestore.json()).data;
    assert.equal(applyJson.applied, true);
    assert.equal(applyJson.counts.transactions, 2);

    // Independent read-back in ws2
    const readTx2 = await fetch(`${srv.baseUrl}/api/v1/transactions?workspaceId=${ws2Id}`, { headers });
    assert.equal((await readTx2.json()).data.rows.length, 2);

    // Scoped selective-delete (only 2027-01-01..2027-02-01) leaves Feb Groceries intact
    const selDel = await fetch(`${srv.baseUrl}/api/v1/backups/selective-delete`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ workspaceId: ws2Id, from: '2027-01-01', toExclusive: '2027-02-01' }),
    });
    assert.equal((await selDel.json()).data.deletedTransactions, 1);

    const afterSelDel = await fetch(`${srv.baseUrl}/api/v1/transactions?workspaceId=${ws2Id}`, { headers });
    const remaining = (await afterSelDel.json()).data.rows;
    assert.equal(remaining.length, 1);
    assert.equal(remaining[0].merchant, 'Feb Groceries');
  } finally {
    await srv.close();
  }
});
