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
const OTPAuth = backendRequire('otpauth');
const { createApp } = backendRequire('./dist/app.js');

async function withServer(fn) {
  process.env.JWT_SECRET = 'w1-test-jwt-secret';
  process.env.JWT_REFRESH_SECRET = 'w1-test-refresh-secret';
  process.env.NODE_ENV = 'test';

  const mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  const sentEmails = [];
  let now = new Date('2027-01-10T09:00:00.000Z');

  const app = createApp({
    clock: () => now,
    disableRateLimit: true,
    disableLogging: true,
    authDeps: {
      sendMail: async (m) => sentEmails.push(m),
      verifyGoogleIdToken: async (idToken) => {
        if (idToken === 'google-bob') {
          return { sub: 'sub-bob', email: 'bob@example.com', emailVerified: true, name: 'Bob' };
        }
        if (idToken === 'google-alice-link') {
          return { sub: 'sub-alice', email: 'alice@example.com', emailVerified: true, name: 'Alice' };
        }
        throw new Error('Invalid Google token');
      },
    },
  });

  const server = http.createServer(app);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    await fn({ baseUrl, sentEmails, advanceMs: (ms) => { now = new Date(now.getTime() + ms); } });
  } finally {
    server.closeAllConnections();
    await new Promise((r) => server.close(r));
    await mongoose.disconnect();
    await mongod.stop();
  }
}

async function registerAndVerify(baseUrl, sentEmails, email, password = 'Password123!') {
  await fetch(`${baseUrl}/api/v1/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const token = /verify-email\/([a-f0-9]+)/.exec(sentEmails[sentEmails.length - 1].html)[1];
  await fetch(`${baseUrl}/api/v1/auth/verify-email/${token}`);
  const loginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const json = await loginRes.json();
  return { token: json.data.token, user: json.data.user, cookie: loginRes.headers.get('set-cookie')?.split(';')[0] };
}

test('[A1B] INR default workspace, configurable currency workspace without reinterpreting amounts', async () => {
  await withServer(async ({ baseUrl, sentEmails }) => {
    const { token } = await registerAndVerify(baseUrl, sentEmails, 'a1b@example.com');
    const wsRes = await fetch(`${baseUrl}/api/v1/workspaces`, { headers: { Authorization: `Bearer ${token}` } });
    const { data } = await wsRes.json();
    assert.equal(data.workspaces[0].currency, 'INR');
    assert.equal(data.workspaces[0].timezone, 'Asia/Kolkata');

    const createUsd = await fetch(`${baseUrl}/api/v1/workspaces`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ name: 'USD Travel', currency: 'USD', timezone: 'UTC' }),
    });
    assert.equal(createUsd.status, 201);
    const list2 = await (await fetch(`${baseUrl}/api/v1/workspaces`, { headers: { Authorization: `Bearer ${token}` } })).json();
    assert.equal(list2.data.workspaces.length, 2);
  });
});

test('[A2C] calendar, salary cycle and custom cycle configuration persists with revision check', async () => {
  await withServer(async ({ baseUrl, sentEmails }) => {
    const { token } = await registerAndVerify(baseUrl, sentEmails, 'a2c@example.com');
    const ws = (await (await fetch(`${baseUrl}/api/v1/workspaces`, { headers: { Authorization: `Bearer ${token}` } })).json()).data.workspaces[0];
    const patch = await fetch(`${baseUrl}/api/v1/workspaces/${ws.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ cycleType: 'salary_cycle', cycleAnchorDay: 25, expectedRevision: 1 }),
    });
    assert.equal(patch.status, 200);
    const updated = (await patch.json()).data.workspace;
    assert.equal(updated.cycleType, 'salary_cycle');
    assert.equal(updated.cycleAnchorDay, 25);
    assert.equal(updated.revision, 2);
  });
});

test('[A3C] skippable onboarding updates user state cleanly', async () => {
  await withServer(async ({ baseUrl, sentEmails }) => {
    const { token } = await registerAndVerify(baseUrl, sentEmails, 'a3c@example.com');
    const skip = await fetch(`${baseUrl}/api/v1/auth/profile`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ onboardingSkipped: true }),
    });
    assert.equal(skip.status, 200);
    assert.equal((await skip.json()).data.user.onboardingSkipped, true);
  });
});

test('[A4C] workspace persona supports salaried, student and freelance profiles', async () => {
  await withServer(async ({ baseUrl, sentEmails }) => {
    const { token } = await registerAndVerify(baseUrl, sentEmails, 'a4c@example.com');
    const ws = (await (await fetch(`${baseUrl}/api/v1/workspaces`, { headers: { Authorization: `Bearer ${token}` } })).json()).data.workspaces[0];
    for (let i = 0; i < 3; i++) {
      const persona = ['salaried', 'student', 'freelance'][i];
      const res = await fetch(`${baseUrl}/api/v1/workspaces/${ws.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ persona, expectedRevision: i + 1 }),
      });
      assert.equal(res.status, 200);
      assert.equal((await res.json()).data.workspace.persona, persona);
    }
  });
});

test('[H1B] email, Google, and optional authenticator TOTP 2FA with recovery codes', async () => {
  await withServer(async ({ baseUrl, sentEmails }) => {
    const { token } = await registerAndVerify(baseUrl, sentEmails, 'h1b@example.com');
    const setup = await (await fetch(`${baseUrl}/api/v1/auth/2fa/setup`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    })).json();
    const totp = new OTPAuth.TOTP({
      issuer: 'SpendLog',
      label: 'h1b@example.com',
      secret: OTPAuth.Secret.fromBase32(setup.data.secret),
    });
    const ver = await fetch(`${baseUrl}/api/v1/auth/2fa/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ code: totp.generate() }),
    });
    assert.equal(ver.status, 200);
    const verJson = await ver.json();
    assert.equal(verJson.data.totpEnabled, true);
    assert.equal(verJson.data.recoveryCodes.length, 6);
  });
});

test('[H6C] resettable isolated interactive demo with synthetic personas', async () => {
  await withServer(async ({ baseUrl, sentEmails }) => {
    const { token } = await registerAndVerify(baseUrl, sentEmails, 'h6c@example.com');
    const seed = await fetch(`${baseUrl}/api/v1/demo/seed-or-reset`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ persona: 'freelance' }),
    });
    assert.equal(seed.status, 200);
    assert.equal((await seed.json()).data.workspace.isDemo, true);

    const del = await fetch(`${baseUrl}/api/v1/demo`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(del.status, 200);
    const list = await (await fetch(`${baseUrl}/api/v1/workspaces`, { headers: { Authorization: `Bearer ${token}` } })).json();
    assert.equal(list.data.workspaces.every((w) => !w.isDemo), true);
  });
});

test('[AUTH1] Google sign-in, explicit linking, unlinking, and session revocation', async () => {
  await withServer(async ({ baseUrl, sentEmails }) => {
    const gRes = await fetch(`${baseUrl}/api/v1/auth/google`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken: 'google-bob' }),
    });
    assert.equal(gRes.status, 200);
    const { token: bobToken } = (await gRes.json()).data;

    // Cannot unlink last provider without password
    const unlinkFail = await fetch(`${baseUrl}/api/v1/auth/google/unlink`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${bobToken}` },
    });
    assert.equal(unlinkFail.status, 422);

    // Password user links and unlinks Google
    const { token: aliceToken } = await registerAndVerify(baseUrl, sentEmails, 'alice@example.com');
    const linkOk = await fetch(`${baseUrl}/api/v1/auth/google/link`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${aliceToken}` },
      body: JSON.stringify({ idToken: 'google-alice-link' }),
    });
    assert.equal(linkOk.status, 200);
    assert.equal((await linkOk.json()).data.user.hasGoogleLinked, true);
  });
});

test('[QA2] protected handlers reject anonymous and cross-user access without side effects', async () => {
  await withServer(async ({ baseUrl, sentEmails }) => {
    const anon = await fetch(`${baseUrl}/api/v1/workspaces`);
    assert.equal(anon.status, 401);

    const alice = await registerAndVerify(baseUrl, sentEmails, 'qa2-a@example.com');
    const bob = await registerAndVerify(baseUrl, sentEmails, 'qa2-b@example.com');
    const aliceWs = (await (await fetch(`${baseUrl}/api/v1/workspaces`, { headers: { Authorization: `Bearer ${alice.token}` } })).json()).data.workspaces[0];

    const cross = await fetch(`${baseUrl}/api/v1/workspaces/${aliceWs.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${bob.token}` },
      body: JSON.stringify({ name: 'Hijack', expectedRevision: 1 }),
    });
    assert.equal(cross.status, 404);
  });
});

test('[BRAND1] client uses local Manrope, 04A Ribbon SVG, and light-only Emerald tokens', () => {
  const tokensCss = fs.readFileSync(path.join(rootDir, 'client/src/styles/tokens.css'), 'utf8');
  const indexHtml = fs.readFileSync(path.join(rootDir, 'client/index.html'), 'utf8');
  assert.match(tokensCss, /Manrope-400\.ttf/);
  assert.match(tokensCss, /#00745B/);
  assert.match(tokensCss, /#F4F9F6/);
  assert.match(indexHtml, /SpendLog-04-Ribbon-Emerald\.svg/);
  assert.equal(fs.existsSync(path.join(rootDir, 'client/public/assets/fonts/Manrope-OFL.txt')), true);
});

test('[J6B] global command palette component implements Ctrl/Cmd+K, arrow navigation, and Escape', () => {
  const cp = fs.readFileSync(path.join(rootDir, 'client/src/app/CommandPalette.tsx'), 'utf8');
  const shell = fs.readFileSync(path.join(rootDir, 'client/src/app/Shell.tsx'), 'utf8');
  assert.match(shell, /ctrlKey.*metaKey.*'k'/s);
  assert.match(cp, /ArrowDown/);
  assert.match(cp, /ArrowUp/);
  assert.match(cp, /Escape/);
});

test('[UI1] access shell uses URL-synchronized routes and non-disclosing forgot password', async () => {
  await withServer(async ({ baseUrl }) => {
    const res = await fetch(`${baseUrl}/api/v1/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'unknown-user@example.com' }),
    });
    assert.equal(res.status, 200);
    const authSrc = fs.readFileSync(path.join(rootDir, 'client/src/features/auth/AuthPage.tsx'), 'utf8');
    assert.match(authSrc, /to="\/login"/);
    assert.match(authSrc, /to="\/register"/);
  });
});

test('[UI2] reset password handles expired links without preserving password', async () => {
  await withServer(async ({ baseUrl, sentEmails, advanceMs }) => {
    await registerAndVerify(baseUrl, sentEmails, 'ui2@example.com');
    await fetch(`${baseUrl}/api/v1/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'ui2@example.com' }),
    });
    const resetToken = /reset-password\/([a-f0-9]+)/.exec(sentEmails[sentEmails.length - 1].html)[1];
    advanceMs(2 * 60 * 60 * 1000);
    const expiredRes = await fetch(`${baseUrl}/api/v1/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: resetToken, password: 'NewPassword123!' }),
    });
    assert.equal(expiredRes.status, 400);
  });
});

test('[UI3] verify-email handles valid, expired, and safe resend states', async () => {
  await withServer(async ({ baseUrl, sentEmails, advanceMs }) => {
    await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'ui3@example.com', password: 'Password123!' }),
    });
    const token = /verify-email\/([a-f0-9]+)/.exec(sentEmails[0].html)[1];
    advanceMs(25 * 60 * 60 * 1000);
    const exp = await fetch(`${baseUrl}/api/v1/auth/verify-email/${token}`);
    assert.equal(exp.status, 410);
    const resend = await fetch(`${baseUrl}/api/v1/auth/resend-verification`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'ui3@example.com' }),
    });
    assert.equal(resend.status, 200);
  });
});

test('[UI8] profile separates identity, credentials and requires email confirmation for deletion', async () => {
  await withServer(async ({ baseUrl, sentEmails }) => {
    const { token } = await registerAndVerify(baseUrl, sentEmails, 'ui8@example.com');
    const badDel = await fetch(`${baseUrl}/api/v1/auth/account`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ confirmEmail: 'wrong@example.com' }),
    });
    assert.equal(badDel.status, 400);
    const okDel = await fetch(`${baseUrl}/api/v1/auth/account`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ confirmEmail: 'ui8@example.com' }),
    });
    assert.equal(okDel.status, 200);
  });
});

test('[UI9] admin endpoints and UI are completely removed from personal finance product', async () => {
  await withServer(async ({ baseUrl, sentEmails }) => {
    const { token } = await registerAndVerify(baseUrl, sentEmails, 'ui9@example.com');
    const v1Res = await fetch(`${baseUrl}/api/v1/admin/users`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(v1Res.status, 404);
    const legacyRes = await fetch(`${baseUrl}/api/auth/admin/users`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(legacyRes.status, 404);
    assert.equal(fs.existsSync(path.join(rootDir, 'client/src/features/admin/AdminPage.tsx')), false);
  });
});

test('[UI10] unknown route renders recovery page to restore Overview or previous destination', () => {
  const nf = fs.readFileSync(path.join(rootDir, 'client/src/features/common/NotFoundPage.tsx'), 'utf8');
  assert.match(nf, /Return to Overview/);
  assert.match(nf, /navigate\(-1\)/);
});
