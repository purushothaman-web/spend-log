import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  parseDecimalToMinor,
  formatMinorToDecimal,
  sumMinor,
  monthlyOccurrenceFromAnchor,
  computeAllowance,
  computeEqualSplit,
  applyOwnTransfer,
  computeCardCycle,
  computeLoanIllustration,
  simulateWhatIf,
  applyIdempotentOperations,
} from '../../packages/finance/dist/index.js';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const backendRequire = createRequire(
  new URL('../../backend/package.json', import.meta.url)
);
const mongoose = backendRequire('mongoose');
const { MongoMemoryServer } = backendRequire('mongodb-memory-server');
const {
  runLegacyMigration,
  previewLegacyBudgetAdoption,
} = require('../../backend/dist/migration/migrateLegacy.js');
const { LedgerTransactionModel } = require('../../backend/dist/models/v1/index.js');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '../..');
const fixture = JSON.parse(
  fs.readFileSync(path.join(rootDir, 'docs/fixtures/finance.json'), 'utf8')
);
const casesById = Object.fromEntries(fixture.cases.map((c) => [c.id, c]));

test('[VECTOR1] shared money and calendar vectors execute against @spendlog/finance', () => {
  const sum = sumMinor(casesById.decimal.input.map((v) => parseDecimalToMinor(v)));
  assert.equal(sum, BigInt(casesById.decimal.sumMinor));
  assert.equal(formatMinorToDecimal(sum), '0.30');

  const a = casesById.allowance;
  assert.equal(
    computeAllowance({
      liquidMinor: BigInt(a.liquidMinor),
      dueMinor: BigInt(a.dueMinor),
      reserveMinor: BigInt(a.reserveMinor),
      days: a.days,
    }).allowanceMinor,
    BigInt(a.expectedMinor)
  );

  const s = casesById.shortfall;
  assert.equal(
    computeAllowance({
      liquidMinor: BigInt(s.liquidMinor),
      dueMinor: BigInt(s.dueMinor),
      reserveMinor: BigInt(s.reserveMinor),
      days: s.days,
    }).shortageMinor,
    BigInt(s.shortageMinor)
  );

  const tr = applyOwnTransfer({
    openingMinor: casesById.transfer.openingMinor.map((x) => BigInt(x)),
    transferMinor: BigInt(casesById.transfer.transferMinor),
  });
  assert.deepEqual(
    tr.closingMinor,
    casesById.transfer.closingMinor.map((x) => BigInt(x))
  );

  const sp = computeEqualSplit({
    amountMinor: BigInt(casesById.split.amountMinor),
    participants: casesById.split.participants,
  });
  assert.deepEqual(
    sp.sharesMinor,
    casesById.split.sharesMinor.map((x) => BigInt(x))
  );

  const cd = computeCardCycle({
    purchaseMinor: BigInt(casesById.card.purchaseMinor),
    paymentMinor: BigInt(casesById.card.paymentMinor),
  });
  assert.equal(cd.closingDebtMinor, BigInt(casesById.card.closingDebtMinor));

  assert.equal(
    monthlyOccurrenceFromAnchor(casesById.schedule.anchor, 1),
    casesById.schedule.expected[0]
  );
  assert.equal(
    monthlyOccurrenceFromAnchor(casesById.leap.anchor, 1),
    casesById.leap.expected[0]
  );

  assert.equal(
    computeLoanIllustration({
      principalMinor: BigInt(casesById.loan.principalMinor),
      months: casesById.loan.months,
      annualRatePercent: casesById.loan.annualRate,
    }).paymentMinor,
    BigInt(casesById.loan.paymentMinor)
  );

  const wf = casesById['what-if'];
  assert.equal(
    simulateWhatIf({
      openingMinor: BigInt(wf.openingMinor),
      datedFlowsMinor: wf.datedFlowsMinor.map((x) => BigInt(x)),
      extraAfterIndex: wf.extraAfterIndex,
      purchaseMinor: BigInt(wf.purchaseMinor),
    }).minimumMinor,
    BigInt(wf.minimumMinor)
  );

  const rt = casesById.retry;
  assert.equal(
    applyIdempotentOperations(rt.operations, BigInt(rt.amountEachMinor)).expectedRows,
    rt.expectedRows
  );
});

test('[MIG1] dry-run two identities, stale budget, invalid dates/amounts, rerun and rollback', async () => {
  const mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  try {
    const db = mongoose.connection.db;
    const u1 = new mongoose.Types.ObjectId();
    const u2 = new mongoose.Types.ObjectId();
    await db.collection('users').insertMany([
      { _id: u1, email: 'u1@example.com', password: 'x', isVerified: true },
      { _id: u2, email: 'u2@example.com', password: 'x', isVerified: true },
    ]);
    await db.collection('expenses').insertMany([
      { _id: new mongoose.Types.ObjectId(), user: u1, title: 'Bus', amount: 45, category: 'Travel', date: new Date('2027-01-05T08:00:00Z') },
      { _id: new mongoose.Types.ObjectId(), user: u1, title: 'BadScale', amount: 1.999, category: 'Misc', date: new Date('2027-01-05T08:00:00Z') },
      { _id: new mongoose.Types.ObjectId(), user: u2, title: 'BadDate', amount: 100, category: 'Misc', date: 'bad-date' },
    ]);
    await db.collection('incomes').insertOne({
      _id: new mongoose.Types.ObjectId(),
      user: u2,
      title: 'Freelance',
      amount: 12000,
      category: 'Work',
      date: new Date('2027-01-06T08:00:00Z'),
    });

    assert.equal(previewLegacyBudgetAdoption('5000').amountMinor, '500000');

    const dry = await runLegacyMigration({ mode: 'dry-run', batchId: 'w0-dry' });
    assert.equal(dry.migratedCount, 2);
    assert.equal(dry.quarantined.length, 2);
    assert.equal(await LedgerTransactionModel.countDocuments(), 0);

    const applied = await runLegacyMigration({ mode: 'apply', batchId: 'w0-apply' });
    assert.equal(applied.ownerTotals[String(u1)].v1ExpenseMinor, '4500');
    assert.equal(applied.ownerTotals[String(u2)].v1IncomeMinor, '1200000');

    const rerun = await runLegacyMigration({ mode: 'apply', batchId: 'w0-rerun' });
    assert.equal(rerun.migratedCount, 0);
    assert.equal(rerun.skippedDuplicates, 2);

    const rolledBack = await runLegacyMigration({ mode: 'rollback', batchId: 'w0-apply' });
    assert.ok(rolledBack.rolledBackCount >= 2);
    assert.equal(await LedgerTransactionModel.countDocuments(), 0);
  } finally {
    await mongoose.disconnect();
    await mongod.stop();
  }
});

test('[GATE1] lint and typecheck pass for all workspace and backend packages', () => {
  execSync('npm run lint', { cwd: rootDir, stdio: 'pipe' });
  execSync('npm run typecheck', { cwd: rootDir, stdio: 'pipe' });
});

test('[GATE2] build succeeds for all workspace and backend packages without migrations', () => {
  execSync('npm run build', { cwd: rootDir, stdio: 'pipe' });
});

test('[GATE3] unit and migration suites pass with zero failures', () => {
  const childEnv = { ...process.env };
  delete childEnv.NODE_TEST_CONTEXT;
  const out = execSync('npm run test:unit', { cwd: rootDir, encoding: 'utf8', env: childEnv });
  assert.match(out, /pass [1-9]\d*/);
  assert.match(out, /fail 0/);
  assert.doesNotMatch(out, /fail [1-9]/);
});

test('[GATE6] GitHub Actions pipeline executes quality stages without live migrations or release credentials', () => {
  const wf = fs.readFileSync(path.join(rootDir, '.github/workflows/ci.yml'), 'utf8');
  assert.match(wf, /npm ci/);
  assert.match(wf, /verify\.js --docs/);
  assert.match(wf, /npm run lint/);
  assert.match(wf, /npm run typecheck/);
  assert.match(wf, /npm run build/);
  assert.doesNotMatch(wf, /migrateLegacy.*--apply/);
});
