import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

let failures = 0;

function pass(label, detail = '') {
  console.log(`PASS  ${label}${detail ? ` — ${detail}` : ''}`);
}

function fail(label, detail = '') {
  failures += 1;
  console.error(`FAIL  ${label}${detail ? ` — ${detail}` : ''}`);
}

const requiredDocs = [
  'docs/android/SETUP.md',
  'docs/android/RELEASE.md',
  'docs/android/reference/SpendLog-Android.html',
  'docs/android/ACCEPTANCE.md',
  'docs/android/IMPLEMENTATION-STATUS.md',
  'README.md',
  'docs/README.md',
  'docs/ARCHITECTURE.md',
  'docs/FEATURES.md',
  'docs/FINANCIAL-LOGIC.md',
  'docs/API.md',
  'docs/DATABASE.md',
  'docs/AUTHENTICATION.md',
  'docs/DEPLOYMENT.md',
  'docs/TESTING.md',
  'docs/DESIGN-SYSTEM.md',
  'docs/ROADMAP.md',
  'docs/fixtures/finance.json',
  'docs/android/README.md',
  'docs/android/PRODUCT-REQUIREMENTS.md',
  'docs/android/ARCHITECTURE-PLAN.md',
  'docs/android/UI-AND-INTERACTIONS.md',
  'docs/android/reference/SpendLog-Web.html',
  'docs/android/reference/SpendLog-Overview.png',
  'docs/android/reference/SpendLog-Forecast.png',
];

for (const rel of requiredDocs) {
  if (fs.existsSync(path.join(rootDir, rel))) {
    pass(`Document exists: ${rel}`);
  } else {
    fail(`Missing required document: ${rel}`);
  }
}

// Verify public branding & font assets exist
const requiredAssets = [
  'client/public/assets/SpendLog-04-Ribbon-Emerald.svg',
  'client/public/assets/fonts/Manrope-400.ttf',
  'client/public/assets/fonts/Manrope-500.ttf',
  'client/public/assets/fonts/Manrope-600.ttf',
  'client/public/assets/fonts/Manrope-700.ttf',
  'client/public/assets/fonts/Manrope-OFL.txt',
];
for (const rel of requiredAssets) {
  if (fs.existsSync(path.join(rootDir, rel))) {
    pass(`Asset exists: ${rel}`);
  } else {
    fail(`Missing asset: ${rel}`);
  }
}

// Validate docs/fixtures/finance.json structure
try {
  const fixture = JSON.parse(
    fs.readFileSync(path.join(rootDir, 'docs/fixtures/finance.json'), 'utf8')
  );
  if (Array.isArray(fixture.cases) && fixture.cases.length >= 10) {
    pass('Financial fixture vectors valid', `${fixture.cases.length} cases`);
  } else {
    fail('Financial fixture vectors invalid', 'Expected at least 10 fixture cases');
  }
} catch (err) {
  fail('Failed to parse docs/fixtures/finance.json', err instanceof Error ? err.message : String(err));
}

// Validate local markdown links across README.md and docs/**/*.md
function collectMarkdown(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'reference') continue;
      out.push(...collectMarkdown(full));
    } else if (entry.name.endsWith('.md')) {
      out.push(full);
    }
  }
  return out;
}

const mdFiles = [path.join(rootDir, 'README.md'), ...collectMarkdown(path.join(rootDir, 'docs'))];
let linkCount = 0;

for (const mdFile of mdFiles) {
  const content = fs.readFileSync(mdFile, 'utf8');
  const dir = path.dirname(mdFile);
  const linkRegex = /\[[^\]]+\]\(([^)]+)\)/g;
  let match;
  while ((match = linkRegex.exec(content)) !== null) {
    const target = match[1].split('#')[0].trim();
    if (!target || /^(https?:|mailto:|file:)/i.test(target)) continue;
    linkCount += 1;
    const resolved = path.resolve(dir, target);
    if (!fs.existsSync(resolved)) {
      fail(`Broken markdown link in ${path.relative(rootDir, mdFile)}`, target);
    }
  }
}
pass('Markdown local links verified', `${linkCount} links across ${mdFiles.length} files`);

// Ensure obsolete planning archive folders do not remain
for (const obsolete of ['docs/2027-final', 'docs/archive-before-spendlog-04a']) {
  if (!fs.existsSync(path.join(rootDir, obsolete))) {
    pass(`Obsolete folder removed: ${obsolete}`);
  } else {
    fail(`Obsolete folder still exists: ${obsolete}`);
  }
}

// Ensure Android implementation and status tracker exist and do not claim NOT STARTED
const androidReadme = fs.readFileSync(path.join(rootDir, 'docs/android/README.md'), 'utf8');
const androidGradle = path.join(rootDir, 'android/app/build.gradle.kts');
const androidStatus = path.join(rootDir, 'docs/android/IMPLEMENTATION-STATUS.md');
if (fs.existsSync(androidGradle) && fs.existsSync(androidStatus) && !/PLANNED\s*\/\s*NOT STARTED/i.test(androidReadme)) {
  pass('Android implementation & status documentation verified');
} else {
  fail('Android implementation or docs/android/README.md status out of sync');
}

console.log(`\nSummary: ${failures} failure(s).`);
if (failures > 0) process.exit(1);
