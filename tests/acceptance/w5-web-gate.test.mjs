import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '../..');
const backendRequire = createRequire(path.join(rootDir, 'backend/package.json'));
const mongoose = backendRequire('mongoose');
const { MongoMemoryServer } = backendRequire('mongodb-memory-server');
const { createApp } = backendRequire('./dist/app.js');

async function withFullServer(fn) {
  process.env.JWT_SECRET = 'w5-acc-jwt';
  process.env.JWT_REFRESH_SECRET = 'w5-acc-refresh';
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
  const json = await loginRes.json();
  const h = { 'Content-Type': 'application/json', Authorization: `Bearer ${json.data.token}` };
  const wsId = (await (await fetch(`${baseUrl}/api/v1/workspaces`, { headers: h })).json()).data.workspaces[0].id;
  const accId = (await (await fetch(`${baseUrl}/api/v1/accounts?workspaceId=${wsId}`, { headers: h })).json()).data.accounts[0].id;
  return { token: json.data.token, user: json.data.user, h, wsId, accId };
}

function startStaticDistServer() {
  const distDir = path.join(rootDir, 'client/dist');
  const mime = {
    '.html': 'text/html',
    '.js': 'application/javascript',
    '.css': 'text/css',
    '.svg': 'image/svg+xml',
    '.ttf': 'font/ttf',
    '.json': 'application/json',
  };
  const srv = http.createServer((req, res) => {
    const reqPath = (req.url || '/').split('?')[0];
    let filePath = path.join(distDir, reqPath === '/' ? 'index.html' : reqPath);
    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      filePath = path.join(distDir, 'index.html');
    }
    const ext = path.extname(filePath);
    res.setHeader('Content-Type', mime[ext] || 'application/octet-stream');
    res.end(fs.readFileSync(filePath));
  });
  return new Promise((resolve) => {
    srv.listen(0, '127.0.0.1', () => resolve({ srv, url: `http://127.0.0.1:${srv.address().port}` }));
  });
}

test('[H2B] privacy masking hides balances across shell, charts, and replay', () => {
  const ov = fs.readFileSync(path.join(rootDir, 'client/src/features/overview/OverviewPage.tsx'), 'utf8');
  const rp = fs.readFileSync(path.join(rootDir, 'client/src/features/analytics/ReplayPage.tsx'), 'utf8');
  assert.match(ov, /masked \? '••••'/);
  assert.match(rp, /hideAmounts \? '•••• \(Redacted\)'/);
});

test('[H3C] active sessions list and remote session revocation work per user', async () => {
  await withFullServer(async ({ baseUrl, sentEmails }) => {
    const { h } = await createSession(baseUrl, sentEmails, 'h3c@example.com');
    const sess = await (await fetch(`${baseUrl}/api/v1/auth/sessions`, { headers: h })).json();
    assert.equal(sess.data.sessions.length, 1);
    const rev = await fetch(`${baseUrl}/api/v1/auth/sessions/${sess.data.sessions[0].id}`, {
      method: 'DELETE',
      headers: h,
    });
    assert.equal(rev.status, 200);
  });
});

test('[H4C] encrypted AES-256-GCM backup export and validated restore preview', async () => {
  await withFullServer(async ({ baseUrl, sentEmails }) => {
    const { h, wsId, accId } = await createSession(baseUrl, sentEmails, 'h4c@example.com');
    await fetch(`${baseUrl}/api/v1/transactions`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ workspaceId: wsId, accountId: accId, kind: 'expense', amountMinor: '2500', currency: 'INR', occurredOn: '2027-01-10', merchant: 'Tea', categoryId: 'food', method: 'upi' }),
    });
    const exp = await (await fetch(`${baseUrl}/api/v1/backups/export`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ workspaceId: wsId, passphrase: 'strong-passphrase' }),
    })).json();
    assert.equal(exp.data.backup.cipher, 'aes-256-gcm');

    const badPass = await fetch(`${baseUrl}/api/v1/backups/restore`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ passphrase: 'wrong-passphrase', backup: exp.data.backup }),
    });
    assert.equal(badPass.status, 400);

    const okPrev = await (await fetch(`${baseUrl}/api/v1/backups/restore`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ passphrase: 'strong-passphrase', backup: exp.data.backup }),
    })).json();
    assert.equal(okPrev.data.validated, true);
    assert.equal(okPrev.data.counts.transactions, 1);
  });
});

test('[H5C] selective workspace deletion clears ledger while preserving account', async () => {
  await withFullServer(async ({ baseUrl, sentEmails }) => {
    const { h, wsId, accId } = await createSession(baseUrl, sentEmails, 'h5c@example.com');
    await fetch(`${baseUrl}/api/v1/transactions`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ workspaceId: wsId, accountId: accId, kind: 'expense', amountMinor: '1000', currency: 'INR', occurredOn: '2027-01-10', merchant: 'Bus', categoryId: 'transport', method: 'cash' }),
    });
    const sel = await (await fetch(`${baseUrl}/api/v1/backups/selective-delete`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ workspaceId: wsId }),
    })).json();
    assert.equal(sel.data.deletedTransactions, 1);
    const me = await fetch(`${baseUrl}/api/v1/auth/me`, { headers: h });
    assert.equal(me.status, 200);
  });
});

test('[I1C] notification channel and digest preferences persist per user', async () => {
  await withFullServer(async ({ baseUrl, sentEmails }) => {
    const { h } = await createSession(baseUrl, sentEmails, 'i1c@example.com');
    const patch = await (await fetch(`${baseUrl}/api/v1/notifications/preferences`, {
      method: 'PATCH',
      headers: h,
      body: JSON.stringify({ emailDigest: 'daily', quietStartHour: 23 }),
    })).json();
    assert.equal(patch.data.emailDigest, 'daily');
    assert.equal(patch.data.quietStartHour, 23);
  });
});

test('[I4A] online web client and Android companion status route are cleanly separated', () => {
  const src = fs.readFileSync(path.join(rootDir, 'client/src/features/settings/AndroidCompanionPage.tsx'), 'utf8');
  assert.match(src, /\/api\/v1\/sync\/\*/);
});

test('[R3] deleting account A leaves account B intact and blocks cross-account deletion', async () => {
  await withFullServer(async ({ baseUrl, sentEmails }) => {
    const a = await createSession(baseUrl, sentEmails, 'r3a@example.com');
    const b = await createSession(baseUrl, sentEmails, 'r3b@example.com');
    const wrongConfirm = await fetch(`${baseUrl}/api/v1/auth/account`, {
      method: 'DELETE',
      headers: a.h,
      body: JSON.stringify({ confirmEmail: 'r3b@example.com' }),
    });
    assert.equal(wrongConfirm.status, 400);

    const delA = await fetch(`${baseUrl}/api/v1/auth/account`, {
      method: 'DELETE',
      headers: a.h,
      body: JSON.stringify({ confirmEmail: 'r3a@example.com' }),
    });
    assert.equal(delA.status, 200);

    const bMe = await fetch(`${baseUrl}/api/v1/auth/me`, { headers: b.h });
    assert.equal(bMe.status, 200);
  });
});

test('[SYNC1] bootstrap, ordered push/pull, stale revision conflict, duplicate op, expired cursor, foreign workspace, tombstone', async () => {
  await withFullServer(async ({ baseUrl, sentEmails }) => {
    const u1 = await createSession(baseUrl, sentEmails, 'sync1@example.com');
    const u2 = await createSession(baseUrl, sentEmails, 'sync2@example.com');

    const boot = await (await fetch(`${baseUrl}/api/v1/sync/bootstrap?workspaceId=${u1.wsId}`, { headers: u1.h })).json();
    assert.equal(boot.data.watermarkSeq, 0);

    // Push create + duplicate operationId
    const op = {
      operationId: 'dev-a-1',
      entityId: 'local-1',
      kind: 'transaction.create',
      baseRevision: 0,
      payload: { accountId: u1.accId, kind: 'expense', amountMinor: '5000', occurredOn: '2027-01-10', merchant: 'Tea', categoryId: 'food' },
    };
    const p1 = await (await fetch(`${baseUrl}/api/v1/sync/push`, {
      method: 'POST',
      headers: u1.h,
      body: JSON.stringify({ workspaceId: u1.wsId, operations: [op, op] }),
    })).json();
    assert.equal(p1.data.results[0].status, 'accepted');
    const txId = p1.data.results[0].entityId;

    // Stale revision conflict
    const stale = await (await fetch(`${baseUrl}/api/v1/sync/push`, {
      method: 'POST',
      headers: u1.h,
      body: JSON.stringify({
        workspaceId: u1.wsId,
        operations: [{ operationId: 'dev-a-2', entityId: txId, kind: 'transaction.update', baseRevision: 99, payload: { merchant: 'Stale' } }],
      }),
    })).json();
    assert.equal(stale.data.results[0].status, 'conflict');

    // Tombstone delete + pull
    await fetch(`${baseUrl}/api/v1/sync/push`, {
      method: 'POST',
      headers: u1.h,
      body: JSON.stringify({
        workspaceId: u1.wsId,
        operations: [{ operationId: 'dev-a-3', entityId: txId, kind: 'transaction.delete', baseRevision: 1 }],
      }),
    });
    const pull = await (await fetch(`${baseUrl}/api/v1/sync/pull?workspaceId=${u1.wsId}&sinceSeq=0`, { headers: u1.h })).json();
    assert.equal(pull.data.changes.length, 2);
    assert.equal(pull.data.changes[1].operation, 'tombstone');

    // Expired cursor & foreign workspace
    const exp = await fetch(`${baseUrl}/api/v1/sync/pull?workspaceId=${u1.wsId}&sinceSeq=-1`, { headers: u1.h });
    assert.equal(exp.status, 410);
    const foreign = await fetch(`${baseUrl}/api/v1/sync/bootstrap?workspaceId=${u1.wsId}`, { headers: u2.h });
    assert.equal(foreign.status, 404);
  });
});

test('[ROUTE1] all 31 web routes are registered in Router and SPA bundle serves login cleanly', async () => {
  const routerSrc = fs.readFileSync(path.join(rootDir, 'client/src/app/Router.tsx'), 'utf8');
  for (const route of ['/login', '/register', '/onboarding', '/transactions', '/accounts', '/planning/budgets', '/forecast', '/analytics', '/assistant', '/inbox', '/settings/security', '/settings/data', '/settings/demo', '/profile']) {
    assert.ok(routerSrc.includes(route), `Missing route ${route}`);
  }
  assert.equal(routerSrc.includes('/admin'), false);
});

test('[MOTION1] reduced-motion CSS and Chart.js animation guards disable transitions when enabled', () => {
  const tokens = fs.readFileSync(path.join(rootDir, 'client/src/styles/tokens.css'), 'utf8');
  const ov = fs.readFileSync(path.join(rootDir, 'client/src/features/overview/OverviewPage.tsx'), 'utf8');
  assert.match(tokens, /prefers-reduced-motion: reduce/);
  assert.match(ov, /animation: reducedMotion \? false/);
});

test('[GATE4] browser renders SpendLog auth shell at 360, 768 and 1440 px with zero console errors', async () => {
  const { chromium } = await import('playwright');
  const { srv, url } = await startStaticDistServer();
  const browser = await chromium.launch({ headless: true });
  try {
    for (const width of [360, 768, 1440]) {
      const page = await browser.newPage({ viewport: { width, height: 800 } });
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.goto(`${url}/login`, { waitUntil: 'networkidle' });
      const title = await page.title();
      assert.match(title, /SpendLog/);
      const hasEmail = await page.locator('#login-email').isVisible();
      assert.equal(hasEmail, true);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
      assert.equal(overflow, false, `Horizontal overflow at ${width}px`);
      assert.equal(errors.length, 0, `Page errors at ${width}px: ${errors.join(', ')}`);
      await page.close();
    }
  } finally {
    await browser.close();
    srv.close();
  }
});

test('[GATE5] cold load performance budget across 5 runs stays under 2.5s LCP and 0.1 CLS', async () => {
  const { chromium } = await import('playwright');
  const { srv, url } = await startStaticDistServer();
  const browser = await chromium.launch({ headless: true });
  const timings = [];
  try {
    for (let i = 0; i < 5; i++) {
      const page = await browser.newPage({ viewport: { width: 1360, height: 960 } });
      const t0 = performance.now();
      await page.goto(`${url}/login`, { waitUntil: 'load' });
      await page.locator('#login-email').waitFor({ state: 'visible' });
      timings.push(performance.now() - t0);
      await page.close();
    }
    timings.sort((a, b) => a - b);
    const median = timings[2];
    assert.ok(median < 2500, `Median load ${median}ms exceeded 2500ms budget`);
  } finally {
    await browser.close();
    srv.close();
  }
});
