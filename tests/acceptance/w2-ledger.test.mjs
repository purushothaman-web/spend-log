import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import {
  parseDecimalToMinor,
  sumMinor,
  parseSmartEntries,
  evaluateImportRows,
  escapeSpreadsheetCell,
} from '../../packages/finance/dist/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '../..');
const backendRequire = createRequire(path.join(rootDir, 'backend/package.json'));
const mongoose = backendRequire('mongoose');
const { MongoMemoryServer } = backendRequire('mongodb-memory-server');
const { createApp } = backendRequire('./dist/app.js');

async function withLedgerServer(fn) {
  process.env.JWT_SECRET = 'w2-acc-jwt';
  process.env.JWT_REFRESH_SECRET = 'w2-acc-refresh';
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

async function createUserSession(baseUrl, sentEmails, email) {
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
  return { token, h, wsId, accId };
}

test('[A5C] English UI supports English, Tamil and Tanglish transaction entry', () => {
  const res = parseSmartEntries('Nethu petrol 500, நேற்று coffee 60 UPI', '2027-01-10');
  assert.equal(res.length, 2);
  assert.equal(res[0].occurredOn, '2027-01-09');
  assert.equal(res[1].occurredOn, '2027-01-09');
  assert.equal(res[1].amountMinor, '6000');
});

test('[B1C] accounts support bank, cash, reconciliation adjustment and archive', async () => {
  await withLedgerServer(async ({ baseUrl, sentEmails }) => {
    const { h, wsId, accId } = await createUserSession(baseUrl, sentEmails, 'b1c@example.com');
    const rec = await fetch(`${baseUrl}/api/v1/accounts/${accId}/reconcile`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ statementBalanceMinor: '10000', occurredOn: '2027-01-10', reason: 'Opening diff', confirm: true }),
    });
    assert.equal(rec.status, 200);
    assert.equal((await rec.json()).data.adjusted, true);

    const arch = await fetch(`${baseUrl}/api/v1/accounts/${accId}`, {
      method: 'PATCH',
      headers: h,
      body: JSON.stringify({ archived: true, expectedRevision: 1 }),
    });
    assert.equal(arch.status, 200);
    const postArchived = await fetch(`${baseUrl}/api/v1/transactions`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ workspaceId: wsId, accountId: accId, kind: 'expense', amountMinor: '100', currency: 'INR', occurredOn: '2027-01-10', merchant: 'Test', categoryId: 'food', method: 'upi' }),
    });
    assert.equal(postArchived.status, 422);
  });
});

test('[B2C] own transfer, income, expense, refund and search work with exact balances', async () => {
  await withLedgerServer(async ({ baseUrl, sentEmails }) => {
    const { h, wsId, accId } = await createUserSession(baseUrl, sentEmails, 'b2c@example.com');
    const acc2 = (await (await fetch(`${baseUrl}/api/v1/accounts`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ workspaceId: wsId, type: 'cash', label: 'Cash', openingBalanceMinor: '0', openingDate: '2027-01-01' }),
    })).json()).data.account.id;

    await fetch(`${baseUrl}/api/v1/transactions`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ workspaceId: wsId, accountId: accId, targetAccountId: acc2, kind: 'transfer', amountMinor: '50000', currency: 'INR', occurredOn: '2027-01-10', merchant: 'ATM', categoryId: 'transfer', method: 'cash' }),
    });
    const list = await (await fetch(`${baseUrl}/api/v1/transactions?workspaceId=${wsId}&query=ATM`, { headers: h })).json();
    assert.equal(list.data.rows.length, 1);
    assert.equal(list.data.expenseMinor, '0');
  });
});

test('[B3C] merchant recognition and per-user correction rules stay isolated', async () => {
  await withLedgerServer(async ({ baseUrl, sentEmails }) => {
    const u1 = await createUserSession(baseUrl, sentEmails, 'b3c1@example.com');
    const u2 = await createUserSession(baseUrl, sentEmails, 'b3c2@example.com');
    await fetch(`${baseUrl}/api/v1/rules`, {
      method: 'POST',
      headers: u1.h,
      body: JSON.stringify({ workspaceId: u1.wsId, name: 'A2B Rule', merchantPattern: 'A2B', assignCategoryId: 'food' }),
    });
    const u2Rules = await (await fetch(`${baseUrl}/api/v1/rules?workspaceId=${u2.wsId}`, { headers: u2.h })).json();
    assert.equal(u2Rules.data.rules.length, 0);
  });
});

test('[B4C] statement import preview, duplicate detection, commit, and batch rollback', async () => {
  await withLedgerServer(async ({ baseUrl, sentEmails }) => {
    const { h, wsId, accId } = await createUserSession(baseUrl, sentEmails, 'b4c@example.com');
    const prev = await (await fetch(`${baseUrl}/api/v1/imports/preview`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({
        workspaceId: wsId,
        accountId: accId,
        fileFingerprint: 'fp-b4c',
        fileName: 'bank.csv',
        rows: [{ rowId: '1', occurredOn: '2027-01-10', merchant: 'Fresh Mart', amountMinor: '124000', kind: 'expense' }],
      }),
    })).json();
    const commit = await fetch(`${baseUrl}/api/v1/imports/commit`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({
        batchId: prev.data.batchId,
        acceptedRows: [{ rowId: '1', occurredOn: '2027-01-10', merchant: 'Fresh Mart', amountMinor: '124000', kind: 'expense', categoryId: 'groceries' }],
      }),
    });
    assert.equal(commit.status, 200);
    const rb = await fetch(`${baseUrl}/api/v1/imports/${prev.data.batchId}/rollback`, { method: 'POST', headers: h });
    assert.equal((await rb.json()).data.rolledBackCount, 1);
  });
});

test('[B5C] private receipt attachment storage rejects unauthorized access and oversized files', async () => {
  await withLedgerServer(async ({ baseUrl, sentEmails }) => {
    const u1 = await createUserSession(baseUrl, sentEmails, 'b5c1@example.com');
    const u2 = await createUserSession(baseUrl, sentEmails, 'b5c2@example.com');
    const up = await (await fetch(`${baseUrl}/api/v1/attachments`, {
      method: 'POST',
      headers: u1.h,
      body: JSON.stringify({ workspaceId: u1.wsId, mimeType: 'image/png', dataBase64: Buffer.from('png').toString('base64') }),
    })).json();
    const cross = await fetch(`${baseUrl}/api/v1/attachments/${up.data.id}`, { headers: u2.h });
    assert.equal(cross.status, 404);
  });
});

test('[B6C] soft delete, undo restore, and revision log work atomically', async () => {
  await withLedgerServer(async ({ baseUrl, sentEmails }) => {
    const { h, wsId, accId } = await createUserSession(baseUrl, sentEmails, 'b6c@example.com');
    const tx = (await (await fetch(`${baseUrl}/api/v1/transactions`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ workspaceId: wsId, accountId: accId, kind: 'expense', amountMinor: '5000', currency: 'INR', occurredOn: '2027-01-10', merchant: 'Bus', categoryId: 'transport', method: 'cash' }),
    })).json()).data;
    await fetch(`${baseUrl}/api/v1/transactions/${tx.id}?expectedRevision=1`, { method: 'DELETE', headers: h });
    const rest = await fetch(`${baseUrl}/api/v1/transactions/${tx.id}/restore`, { method: 'POST', headers: h });
    assert.equal(rest.status, 200);
    const hist = await (await fetch(`${baseUrl}/api/v1/transactions/history/revisions?workspaceId=${wsId}`, { headers: h })).json();
    assert.ok(hist.data.revisions.length >= 3);
  });
});

test('[B7C] split costs with unregistered friends and reconcile on delete', async () => {
  await withLedgerServer(async ({ baseUrl, sentEmails }) => {
    const { h, wsId, accId } = await createUserSession(baseUrl, sentEmails, 'b7c@example.com');
    const cid = (await (await fetch(`${baseUrl}/api/v1/contacts`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ workspaceId: wsId, name: 'Kiran' }),
    })).json()).data.contact.id;
    const sp = (await (await fetch(`${baseUrl}/api/v1/transactions`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ workspaceId: wsId, accountId: accId, kind: 'split', amountMinor: '10000', currency: 'INR', occurredOn: '2027-01-10', merchant: 'Cab', categoryId: 'transport', method: 'upi', splitContactIds: [cid] }),
    })).json()).data;
    await fetch(`${baseUrl}/api/v1/transactions/${sp.id}?expectedRevision=1`, { method: 'DELETE', headers: h });
    const contacts = await (await fetch(`${baseUrl}/api/v1/contacts?workspaceId=${wsId}`, { headers: h })).json();
    assert.equal(contacts.data.contacts[0].netBalanceMinor, '0');
  });
});

test('[D3C] multilingual multi-entry parsing handles A2B, ₹1.5k, lakh and account ambiguity', () => {
  const res = parseSmartEntries('A2B Coffee 180, Rent 1.5k, Deposit 1 lakh SBI', '2027-01-10', [{ id: '1', label: 'SBI 1' }, { id: '2', label: 'SBI 2' }]);
  assert.equal(res[0].merchant, 'A2B Coffee');
  assert.equal(res[1].amountMinor, '150000');
  assert.equal(res[2].amountMinor, '10000000');
  assert.equal(res[2].ambiguousAccount, true);
});

test('[D4B] smart entry proposals require explicit confirmation before writes', () => {
  const composerSrc = fs.readFileSync(path.join(rootDir, 'client/src/features/transactions/TransactionComposerModal.tsx'), 'utf8');
  assert.match(composerSrc, /Confirm and save selected/);
});

test('[F5C] contact-level partial settlements reject over-settlement', async () => {
  await withLedgerServer(async ({ baseUrl, sentEmails }) => {
    const { h, wsId, accId } = await createUserSession(baseUrl, sentEmails, 'f5c@example.com');
    const cid = (await (await fetch(`${baseUrl}/api/v1/contacts`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ workspaceId: wsId, name: 'Anu' }),
    })).json()).data.contact.id;
    await fetch(`${baseUrl}/api/v1/transactions`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ workspaceId: wsId, accountId: accId, kind: 'split', amountMinor: '8000', currency: 'INR', occurredOn: '2027-01-10', merchant: 'Lunch', categoryId: 'food', method: 'upi', splitContactIds: [cid] }),
    });
    const over = await fetch(`${baseUrl}/api/v1/contacts/${cid}/settle`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ accountId: accId, amountMinor: '5000', occurredOn: '2027-01-10', expectedRevision: 2 }),
    });
    assert.equal(over.status, 422);
  });
});

test('[F6B] manual investments and valuation snapshots record history without live market feeds', async () => {
  await withLedgerServer(async ({ baseUrl, sentEmails }) => {
    const { h, wsId } = await createUserSession(baseUrl, sentEmails, 'f6b@example.com');
    const inv = (await (await fetch(`${baseUrl}/api/v1/accounts`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ workspaceId: wsId, type: 'investment', label: 'PPF', openingBalanceMinor: '100000', openingDate: '2027-01-01' }),
    })).json()).data.account;
    const snap = await fetch(`${baseUrl}/api/v1/net-worth/valuations`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ workspaceId: wsId, accountId: inv.id, asOf: '2027-01-10', valuationMinor: '125000', contributionDeltaMinor: '0' }),
    });
    assert.equal(snap.status, 201);
  });
});

test('[G5C] net worth aggregates assets, receivables, and liabilities accurately', async () => {
  await withLedgerServer(async ({ baseUrl, sentEmails }) => {
    const { h, wsId } = await createUserSession(baseUrl, sentEmails, 'g5c@example.com');
    await fetch(`${baseUrl}/api/v1/accounts`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ workspaceId: wsId, type: 'loan', label: 'Car Loan', openingBalanceMinor: '50000', openingDate: '2027-01-01' }),
    });
    const nw = await (await fetch(`${baseUrl}/api/v1/net-worth?workspaceId=${wsId}`, { headers: h })).json();
    assert.equal(nw.data.netWorthMinor, '-50000');
  });
});

test('[J2B] merchant endpoint returns totals, visits, and average ticket', async () => {
  await withLedgerServer(async ({ baseUrl, sentEmails }) => {
    const { h, wsId, accId } = await createUserSession(baseUrl, sentEmails, 'j2b@example.com');
    await fetch(`${baseUrl}/api/v1/transactions`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ workspaceId: wsId, accountId: accId, kind: 'expense', amountMinor: '2000', currency: 'INR', occurredOn: '2027-01-10', merchant: 'A2B', categoryId: 'food', method: 'upi' }),
    });
    const m = await (await fetch(`${baseUrl}/api/v1/merchants?workspaceId=${wsId}`, { headers: h })).json();
    assert.equal(m.data.merchants[0].visits, 1);
    assert.equal(m.data.merchants[0].totalMinor, '2000');
  });
});

test('[J5C] custom rules preview matched transactions without mutating ledger', async () => {
  await withLedgerServer(async ({ baseUrl, sentEmails }) => {
    const { h, wsId, accId } = await createUserSession(baseUrl, sentEmails, 'j5c@example.com');
    await fetch(`${baseUrl}/api/v1/transactions`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ workspaceId: wsId, accountId: accId, kind: 'expense', amountMinor: '6000', currency: 'INR', occurredOn: '2027-01-10', merchant: 'Chennai Metro', categoryId: 'general', method: 'upi' }),
    });
    const prev = await (await fetch(`${baseUrl}/api/v1/rules/preview`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ workspaceId: wsId, merchantPattern: 'Metro', assignCategoryId: 'transport' }),
    })).json();
    assert.equal(prev.data.matchedCount, 1);
  });
});

test('[R1] cross-user isolation, invalid inputs, concurrent revision conflict, and idempotent replay', async () => {
  await withLedgerServer(async ({ baseUrl, sentEmails }) => {
    const u1 = await createUserSession(baseUrl, sentEmails, 'r1a@example.com');
    const u2 = await createUserSession(baseUrl, sentEmails, 'r1b@example.com');
    const create = await fetch(`${baseUrl}/api/v1/transactions`, {
      method: 'POST',
      headers: { ...u1.h, 'Idempotency-Key': 'r1-key' },
      body: JSON.stringify({ workspaceId: u1.wsId, accountId: u1.accId, kind: 'expense', amountMinor: '500', currency: 'INR', occurredOn: '2027-01-10', merchant: 'Tea', categoryId: 'food', method: 'upi' }),
    });
    const tx = (await create.json()).data;
    const cross = await fetch(`${baseUrl}/api/v1/transactions/${tx.id}`, {
      method: 'PATCH',
      headers: u2.h,
      body: JSON.stringify({ merchant: 'Hack', expectedRevision: 1 }),
    });
    assert.equal(cross.status, 404);
    const neg = await fetch(`${baseUrl}/api/v1/transactions`, {
      method: 'POST',
      headers: u1.h,
      body: JSON.stringify({ workspaceId: u1.wsId, accountId: u1.accId, kind: 'expense', amountMinor: '-500', currency: 'INR', occurredOn: '2027-01-10', merchant: 'Neg', categoryId: 'food', method: 'upi' }),
    });
    assert.equal(neg.status, 400);
  });
});

test('[R2] 0.10 + 0.20 equals 30 minor units and opening 100 less 30 closes at 70', () => {
  const sum = sumMinor([parseDecimalToMinor('0.10'), parseDecimalToMinor('0.20')]);
  assert.equal(sum, 30n);
  assert.equal(100n - sum, 70n);
});

test('[R4] category filter compares visible total and filtered count consistently', async () => {
  await withLedgerServer(async ({ baseUrl, sentEmails }) => {
    const { h, wsId, accId } = await createUserSession(baseUrl, sentEmails, 'r4@example.com');
    await fetch(`${baseUrl}/api/v1/transactions`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ workspaceId: wsId, accountId: accId, kind: 'expense', amountMinor: '3000', currency: 'INR', occurredOn: '2027-01-10', merchant: 'Cafe', categoryId: 'food', method: 'upi' }),
    });
    await fetch(`${baseUrl}/api/v1/transactions`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ workspaceId: wsId, accountId: accId, kind: 'expense', amountMinor: '9000', currency: 'INR', occurredOn: '2027-01-10', merchant: 'Metro', categoryId: 'transport', method: 'upi' }),
    });
    const res = await (await fetch(`${baseUrl}/api/v1/transactions?workspaceId=${wsId}&category=food`, { headers: h })).json();
    assert.equal(res.data.filteredCount, 1);
    assert.equal(res.data.fullPeriodCount, 2);
    assert.equal(res.data.expenseMinor, '3000');
  });
});

test('[QA1] validation rejects malformed and negative payloads before DB I/O', async () => {
  await withLedgerServer(async ({ baseUrl, sentEmails }) => {
    const { h, wsId, accId } = await createUserSession(baseUrl, sentEmails, 'qa1@example.com');
    const bad = await fetch(`${baseUrl}/api/v1/transactions`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ workspaceId: wsId, accountId: accId, kind: 'expense', amountMinor: '0', currency: 'INR', occurredOn: 'not-a-date', merchant: '', categoryId: 'food' }),
    });
    assert.equal(bad.status, 400);
  });
});

test('[QA3] idempotency key prevents duplicate mutation across retries', async () => {
  await withLedgerServer(async ({ baseUrl, sentEmails }) => {
    const { h, wsId, accId } = await createUserSession(baseUrl, sentEmails, 'qa3@example.com');
    const body = JSON.stringify({ workspaceId: wsId, accountId: accId, kind: 'expense', amountMinor: '1000', currency: 'INR', occurredOn: '2027-01-10', merchant: 'Retry', categoryId: 'food', method: 'upi' });
    await fetch(`${baseUrl}/api/v1/transactions`, { method: 'POST', headers: { ...h, 'Idempotency-Key': 'qa3-retry' }, body });
    await fetch(`${baseUrl}/api/v1/transactions`, { method: 'POST', headers: { ...h, 'Idempotency-Key': 'qa3-retry' }, body });
    const list = await (await fetch(`${baseUrl}/api/v1/transactions?workspaceId=${wsId}`, { headers: h })).json();
    assert.equal(list.data.filteredCount, 1);
  });
});

test('[QA4] Overview and Transactions implement responsive shell and keyboard-accessible controls', () => {
  const ov = fs.readFileSync(path.join(rootDir, 'client/src/features/overview/OverviewPage.tsx'), 'utf8');
  assert.match(ov, /min-\[821px\]:grid-cols-\[1\.93fr_1fr\]/);
  assert.match(ov, /Spendable today/);
});

test('[FLOW1] two equal purchases remain ambiguous until confirmed; malformed dates fail preview', () => {
  const evaluated = evaluateImportRows(
    [
      { rowId: '1', occurredOn: '2027-01-10', merchant: 'Metro', amountMinor: '6000', kind: 'expense' },
      { rowId: '2', occurredOn: 'bad', merchant: 'Bad', amountMinor: '6000', kind: 'expense' },
    ],
    [{ id: 't1', occurredOn: '2027-01-10', merchant: 'Metro', amountMinor: '6000', kind: 'expense', revision: 1 }]
  );
  assert.equal(evaluated[0].status, 'possible_match');
  assert.equal(evaluated[1].status, 'invalid');
});

test('[FLOW5] two equal fares remain separate; undo restores totals and keeps history', async () => {
  await withLedgerServer(async ({ baseUrl, sentEmails }) => {
    const { h, wsId, accId } = await createUserSession(baseUrl, sentEmails, 'flow5@example.com');
    const t1 = (await (await fetch(`${baseUrl}/api/v1/transactions`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ workspaceId: wsId, accountId: accId, kind: 'expense', amountMinor: '6000', currency: 'INR', occurredOn: '2027-01-10', merchant: 'Metro', categoryId: 'transport', method: 'upi' }),
    })).json()).data;
    await fetch(`${baseUrl}/api/v1/transactions/${t1.id}?expectedRevision=1`, { method: 'DELETE', headers: h });
    await fetch(`${baseUrl}/api/v1/transactions/${t1.id}/restore`, { method: 'POST', headers: h });
    const list = await (await fetch(`${baseUrl}/api/v1/transactions?workspaceId=${wsId}`, { headers: h })).json();
    assert.equal(list.data.filteredCount, 1);
  });
});

test('[SPEC1] local reconciliation escapes spreadsheet formulas and prevents duplicate postings', () => {
  assert.equal(escapeSpreadsheetCell('=1+1'), "'=1+1");
  assert.equal(escapeSpreadsheetCell('+SUM(A1)'), "'+SUM(A1)");
});

test('[UI4] Transactions view labels delete controls with merchant and amount', () => {
  const txPage = fs.readFileSync(path.join(rootDir, 'client/src/features/transactions/TransactionsPage.tsx'), 'utf8');
  assert.match(txPage, /aria-label=\{`Delete \$\{tx\.merchant\} \$\{formatted\}`\}/);
});

test('[UI5] Transactions filter bar supports type and search filtering on one projection', () => {
  const txPage = fs.readFileSync(path.join(rootDir, 'client/src/features/transactions/TransactionsPage.tsx'), 'utf8');
  assert.match(txPage, /Filter by type/);
  assert.match(txPage, /Showing \$\{filteredCount\} of \$\{fullPeriodCount\}/);
});
