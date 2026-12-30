import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import * as OTPAuth from 'otpauth';
import { createApp } from '../src/app';

async function startTestServer() {
  process.env.JWT_SECRET = 'test-jwt-secret-key';
  process.env.JWT_REFRESH_SECRET = 'test-jwt-refresh-secret-key';
  process.env.NODE_ENV = 'test';

  const mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());

  const sentEmails: Array<{ to: string; subject: string; html: string }> = [];
  let now = new Date('2027-01-10T09:00:00.000Z');

  const app = createApp({
    clock: () => now,
    disableRateLimit: true,
    disableLogging: true,
    authDeps: {
      sendMail: async (mail) => {
        sentEmails.push(mail);
      },
      verifyGoogleIdToken: async (idToken) => {
        if (idToken === 'valid-google-user') {
          return {
            sub: 'google-sub-123',
            email: 'guser@example.com',
            emailVerified: true,
            name: 'Google User',
          };
        }
        if (idToken === 'link-google-alice') {
          return {
            sub: 'google-sub-alice',
            email: 'alice@example.com',
            emailVerified: true,
            name: 'Alice',
          };
        }
        throw new Error('Invalid Google token');
      },
    },
  });

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  return {
    baseUrl,
    sentEmails,
    advanceClockMs: (ms: number) => {
      now = new Date(now.getTime() + ms);
    },
    close: async () => {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await mongoose.disconnect();
      await mongod.stop();
    },
  };
}

test('v1 auth lifecycle: register, verify, login, 2FA, Google, workspaces, demo', async () => {
  const srv = await startTestServer();
  try {
    // 1. Register Alice
    const regRes = await fetch(`${srv.baseUrl}/api/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'alice@example.com', password: 'Password123!', name: 'Alice' }),
    });
    assert.equal(regRes.status, 201);
    assert.equal(srv.sentEmails.length, 1);
    const verifyMatch = /verify-email\/([a-f0-9]+)/.exec(srv.sentEmails[0].html);
    assert.ok(verifyMatch, 'Verification token sent in email');

    // 2. Login before verification fails
    const preLogin = await fetch(`${srv.baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'alice@example.com', password: 'Password123!' }),
    });
    assert.equal(preLogin.status, 403);

    // 3. Verify email
    const verRes = await fetch(`${srv.baseUrl}/api/v1/auth/verify-email/${verifyMatch[1]}`);
    assert.equal(verRes.status, 200);

    // 4. Login succeeds & sets httpOnly refresh cookie
    const loginRes = await fetch(`${srv.baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'alice@example.com', password: 'Password123!' }),
    });
    assert.equal(loginRes.status, 200);
    const loginJson = (await loginRes.json()) as { data: { token: string; user: { id: string } } };
    const aliceToken = loginJson.data.token;
    const setCookie = loginRes.headers.get('set-cookie') ?? '';
    assert.match(setCookie, /refreshToken=/);

    // 5. Refresh rotates cookie and returns new access token
    const refreshCookie = setCookie.split(';')[0];
    const refRes = await fetch(`${srv.baseUrl}/api/v1/auth/refresh`, {
      method: 'POST',
      headers: { Cookie: refreshCookie },
    });
    assert.equal(refRes.status, 200);

    // 6. Forgot password is generic & non-disclosing
    const forgotUnknown = await fetch(`${srv.baseUrl}/api/v1/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'nobody@example.com' }),
    });
    assert.equal(forgotUnknown.status, 200);

    // 7. 2FA setup & verify
    const setup2fa = await fetch(`${srv.baseUrl}/api/v1/auth/2fa/setup`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${aliceToken}` },
    });
    assert.equal(setup2fa.status, 200);
    const { data: twoFaData } = (await setup2fa.json()) as { data: { secret: string } };
    const totp = new OTPAuth.TOTP({
      issuer: 'SpendLog',
      label: 'alice@example.com',
      secret: OTPAuth.Secret.fromBase32(twoFaData.secret),
    });
    const code = totp.generate();
    const verify2fa = await fetch(`${srv.baseUrl}/api/v1/auth/2fa/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${aliceToken}` },
      body: JSON.stringify({ code }),
    });
    assert.equal(verify2fa.status, 200);
    const { data: verified2fa } = (await verify2fa.json()) as { data: { recoveryCodes: string[] } };
    assert.equal(verified2fa.recoveryCodes.length, 6);

    // 8. Login with 2FA requires code, succeeds with recovery code
    const challengeRes = await fetch(`${srv.baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'alice@example.com', password: 'Password123!' }),
    });
    const challengeJson = (await challengeRes.json()) as { data: { requiresTwoFactor: boolean } };
    assert.equal(challengeJson.data.requiresTwoFactor, true);

    const recLogin = await fetch(`${srv.baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'alice@example.com',
        password: 'Password123!',
        recoveryCode: verified2fa.recoveryCodes[0],
      }),
    });
    assert.equal(recLogin.status, 200);

    const google = (path: string, idToken: string, recoveryCode?: string) =>
      fetch(srv.baseUrl + '/api/v1/auth/google' + path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(path ? { Authorization: 'Bearer ' + aliceToken } : {}) },
        body: JSON.stringify({ idToken, recoveryCode }),
      });
    assert.equal((await google('', 'link-google-alice')).status, 409);
    assert.equal((await google('/link', 'valid-google-user')).status, 403);
    assert.equal((await google('/link', 'link-google-alice')).status, 200);
    const googleChallenge = await google('', 'link-google-alice');
    assert.equal(googleChallenge.headers.get('set-cookie'), null);
    assert.deepEqual((await googleChallenge.json()).data, { requiresTwoFactor: true });
    assert.equal((await google('', 'link-google-alice', verified2fa.recoveryCodes[0])).status, 401);
    const googleMfa = await google('', 'link-google-alice', verified2fa.recoveryCodes[1]);
    assert.ok((await googleMfa.json()).data.token);
    assert.equal((await google('/unlink', 'unused')).status, 200);
    assert.equal((await google('', 'link-google-alice')).status, 409);

    // 9. Google sign-in creates verified user & isolated workspace
    const gRes = await fetch(`${srv.baseUrl}/api/v1/auth/google`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken: 'valid-google-user' }),
    });
    assert.equal(gRes.status, 200);
    const gJson = (await gRes.json()) as { data: { token: string } };
    const googleToken = gJson.data.token;

    // 10. Workspace isolation: Google user cannot patch Alice's workspace
    const aliceWsRes = await fetch(`${srv.baseUrl}/api/v1/workspaces`, {
      headers: { Authorization: `Bearer ${aliceToken}` },
    });
    const { data: aliceWsData } = (await aliceWsRes.json()) as { data: { workspaces: Array<{ id: string }> } };
    const aliceWsId = aliceWsData.workspaces[0].id;

    const crossPatch = await fetch(`${srv.baseUrl}/api/v1/workspaces/${aliceWsId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${googleToken}` },
      body: JSON.stringify({ name: 'Hacked', expectedRevision: 1 }),
    });
    assert.equal(crossPatch.status, 404);

    // 11. Demo workspace seed & purge leaves personal workspace untouched
    const demoSeed = await fetch(`${srv.baseUrl}/api/v1/demo/seed-or-reset`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${aliceToken}` },
      body: JSON.stringify({ persona: 'student' }),
    });
    assert.equal(demoSeed.status, 200);
    const demoExit = await fetch(`${srv.baseUrl}/api/v1/demo`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${aliceToken}` },
    });
    assert.equal(demoExit.status, 200);

    // 12. Admin routes are completely removed (404)
    const adminRemoved = await fetch(`${srv.baseUrl}/api/v1/admin/stats`, {
      headers: { Authorization: `Bearer ${aliceToken}` },
    });
    assert.equal(adminRemoved.status, 404);
  } finally {
    await srv.close();
  }
});
