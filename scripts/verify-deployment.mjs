import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execFileSync, execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const require = createRequire(import.meta.url);

let failures = 0;
let warnings = 0;

function pass(label, detail = '') {
  console.log(`PASS  ${label}${detail ? ` — ${detail}` : ''}`);
}

function fail(label, detail = '') {
  failures += 1;
  console.error(`FAIL  ${label}${detail ? ` — ${detail}` : ''}`);
}

function warn(label, detail = '') {
  warnings += 1;
  console.warn(`WARN  ${label}${detail ? ` — ${detail}` : ''}`);
}

// 1. Required files
const requiredFiles = [
  'package.json',
  'package-lock.json',
  'vercel.json',
  'api/index.js',
  '.vercelignore',
  '.gitignore',
  '.env.example',
  'backend/.env.example',
  'client/.env.example',
  '.github/workflows/ci.yml',
  'backend/dist/app.js',
  'backend/dist/db/mongo.js',
  'backend/dist/services/mailer.js',
  'packages/contracts/dist/index.js',
  'packages/finance/dist/index.js',
  'client/dist/index.html',
];

for (const rel of requiredFiles) {
  const full = path.join(rootDir, rel);
  if (fs.existsSync(full)) {
    pass(`File exists: ${rel}`);
  } else {
    fail(`Missing required file: ${rel}`, 'Run npm run build if dist/ is missing');
  }
}

// 2. Validate vercel.json
try {
  const vercelCfg = JSON.parse(fs.readFileSync(path.join(rootDir, 'vercel.json'), 'utf8'));
  if (vercelCfg.outputDirectory === 'client/dist') {
    pass('vercel.json outputDirectory', 'client/dist');
  } else {
    fail('vercel.json outputDirectory', `Expected client/dist, got ${vercelCfg.outputDirectory}`);
  }

  if (Array.isArray(vercelCfg.regions) && vercelCfg.regions.includes('bom1')) {
    pass('vercel.json region', 'bom1 (Mumbai)');
  } else {
    warn('vercel.json region', 'bom1 not configured');
  }

  const rewrites = Array.isArray(vercelCfg.rewrites) ? vercelCfg.rewrites : [];
  const hasApiRewrite = rewrites.some((r) => r.source === '/api/(.*)' && r.destination === '/api/index');
  const hasSpaRewrite = rewrites.some(
    (r) => typeof r.source === 'string' && r.destination === '/index.html'
  );
  if (hasApiRewrite) pass('vercel.json API rewrite', '/api/(.*) -> /api/index');
  else fail('vercel.json API rewrite missing');

  if (hasSpaRewrite) pass('vercel.json SPA fallback', '-> /index.html');
  else fail('vercel.json SPA fallback missing');
} catch (err) {
  fail('vercel.json parse error', err instanceof Error ? err.message : String(err));
}

// 3. Root package.json scripts & engines
try {
  const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
  for (const script of ['build', 'lint', 'typecheck', 'test:unit', 'verify:deployment']) {
    if (pkg.scripts?.[script]) pass(`Root script: ${script}`);
    else fail(`Missing root script: ${script}`);
  }
  if (pkg.engines?.node) pass('Root engines.node', pkg.engines.node);
  else warn('Root engines.node not specified');
} catch (err) {
  fail('package.json parse error', err instanceof Error ? err.message : String(err));
}

// 4. Shared package resolution
for (const pkgName of ['@spendlog/contracts', '@spendlog/finance']) {
  try {
    const resolved = require.resolve(pkgName, { paths: [rootDir] });
    // Exercise both entry points even on Node versions that can require ESM.
    execFileSync(process.execPath, [
      '--no-experimental-require-module', '-e', 'require(process.argv[1])', pkgName,
    ], { cwd: rootDir, stdio: 'pipe' });
    const esm = await import(pkgName);
    const cjs = require(pkgName);
    if (!Object.keys(esm).length || Object.keys(esm).some(key => !(key in cjs))) {
      throw new Error('CommonJS and ESM exports differ');
    }
    pass(`Resolve ${pkgName}`, path.relative(rootDir, resolved));
  } catch (err) {
    fail(`Resolve ${pkgName}`, err instanceof Error ? err.message : String(err));
  }
}

// 5. Public assets & built client assets
const clientDistAssets = path.join(rootDir, 'client/dist/assets');
if (fs.existsSync(clientDistAssets) && fs.readdirSync(clientDistAssets).length > 0) {
  pass('Client build assets present', 'client/dist/assets');
} else {
  fail('Client build assets missing', 'Run npm run build');
}

// 6. Scan for obsolete URLs or hardcoded local machine paths in source
const forbiddenPatterns = [
  { name: 'Obsolete Netlify URL', regex: /spend-log\.netlify\.app/i },
  { name: 'Obsolete Render URL', regex: /onrender\.com/i },
  { name: 'Hardcoded Windows drive path', regex: /[A-Z]:\\\\Purushothaman|[A-Z]:\/Purushothaman/i },
];

function walkFiles(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === 'dist') continue;
      out.push(...walkFiles(full));
    } else if (/\.(ts|tsx|js|mjs|cjs|json)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

const sourceFiles = [
  ...walkFiles(path.join(rootDir, 'api')),
  ...walkFiles(path.join(rootDir, 'backend/src')),
  ...walkFiles(path.join(rootDir, 'client/src')),
];

for (const { name, regex } of forbiddenPatterns) {
  const hits = [];
  for (const file of sourceFiles) {
    const content = fs.readFileSync(file, 'utf8');
    if (regex.test(content)) hits.push(path.relative(rootDir, file));
  }
  if (hits.length === 0) pass(`Source scan clean: ${name}`);
  else fail(`Source scan hit (${name})`, hits.join(', '));
}

// 7. Git tracked secrets check
try {
  const tracked = execSync('git ls-files', { cwd: rootDir, encoding: 'utf8' })
    .split(/\r?\n/)
    .filter(Boolean);
  const envTracked = tracked.filter(
    (f) => /(^|\/)\.env($|\.)/.test(f) && !f.endsWith('.env.example')
  );
  if (envTracked.length === 0) pass('Git tracked files contain no .env secrets');
  else fail('Tracked .env files found in git', envTracked.join(', '));
} catch {
  warn('Git tracked-files check skipped', 'Not inside a git worktree');
}

// 8. Serverless handler executable smoke test (isolated from production DB)
function createMockRes() {
  const res = {
    statusCode: 200,
    headers: {},
    body: null,
    setHeader(k, v) {
      this.headers[k.toLowerCase()] = v;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
  return res;
}

try {
  const prevMongo = process.env.MONGODB_URI;
  const prevLegacyMongo = process.env.MONGO_URI;
  const prevMailHost = process.env.MAIL_HOST;
  delete process.env.MONGODB_URI;
  delete process.env.MONGO_URI;
  delete process.env.MAIL_HOST;

  const handler = require(path.join(rootDir, 'api/index.js'));

  const healthRes = createMockRes();
  await handler({ url: '/api/health', method: 'GET', headers: {} }, healthRes);
  if (
    healthRes.statusCode === 503 &&
    healthRes.body?.ok === false &&
    healthRes.headers['cache-control'] === 'private, no-store'
  ) {
    pass('Serverless /api/health without DB returns 503 { ok: false } with no-store');
  } else {
    fail('Serverless /api/health unexpected response', JSON.stringify(healthRes));
  }

  const unknownRes = createMockRes();
  await handler({ url: '/api/auth/login', method: 'POST', headers: {} }, unknownRes);
  if (unknownRes.statusCode === 404 && unknownRes.body?.error?.code === 'NOT_FOUND') {
    pass('Serverless blocks legacy/unknown API route with JSON 404');
  } else {
    fail('Serverless unknown API route check failed', JSON.stringify(unknownRes));
  }

  const smtpRes = createMockRes();
  await handler({ url: '/api/v1/auth/register', method: 'POST', headers: {} }, smtpRes);
  if (smtpRes.statusCode === 503 && smtpRes.body?.error?.code === 'UNAVAILABLE') {
    pass('Serverless /api/v1/auth/register returns 503 when SMTP is unconfigured');
  } else {
    fail('Serverless SMTP guard check failed', JSON.stringify(smtpRes));
  }

  if (prevMongo !== undefined) process.env.MONGODB_URI = prevMongo;
  if (prevLegacyMongo !== undefined) process.env.MONGO_URI = prevLegacyMongo;
  if (prevMailHost !== undefined) process.env.MAIL_HOST = prevMailHost;
} catch (err) {
  fail('Serverless handler initialization failed', err instanceof Error ? err.message : String(err));
}

// 9. Remote manual configuration reminders
warn(
  'Remote Vercel env vars',
  'Verify MONGODB_URI, JWT_SECRET, JWT_REFRESH_SECRET, MAIL_*, and optional GOOGLE_CLIENT_ID in Vercel dashboard'
);

console.log(`\nSummary: ${failures} failure(s), ${warnings} warning(s).`);
if (failures > 0) process.exit(1);
