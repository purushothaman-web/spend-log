import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import {
  runLegacyMigration,
  previewLegacyBudgetAdoption,
} from '../src/migration/migrateLegacy';
import { runRemoveAdminFieldsMigration } from '../src/migration/removeAdminFields';
import { LedgerTransactionModel } from '../src/models/v1';

test('legacy migration dry-run, apply, idempotent rerun, quarantine, and rollback', async () => {
  const mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());

  try {
    const db = mongoose.connection.db!;
    const userA = new mongoose.Types.ObjectId();
    const userB = new mongoose.Types.ObjectId();

    await db.collection('users').insertMany([
      { _id: userA, email: 'a@example.com', password: 'hash', isVerified: true },
      { _id: userB, email: 'b@example.com', password: 'hash', isVerified: true },
    ]);

    await db.collection('expenses').insertMany([
      {
        _id: new mongoose.Types.ObjectId(),
        user: userA,
        title: 'A2B Coffee',
        amount: 180.5,
        category: 'Food',
        date: new Date('2027-01-10T10:00:00Z'),
        isRecurring: true,
        recurrenceInterval: 'monthly',
      },
      {
        _id: new mongoose.Types.ObjectId(),
        user: userA,
        title: 'Unsupported fractional',
        amount: 10.123,
        category: 'Misc',
        date: new Date('2027-01-10T10:00:00Z'),
      },
      {
        _id: new mongoose.Types.ObjectId(),
        user: userB,
        title: 'Invalid date',
        amount: 500,
        category: 'Bills',
        date: 'not-a-date',
      },
    ]);

    await db.collection('incomes').insertMany([
      {
        _id: new mongoose.Types.ObjectId(),
        user: userB,
        title: 'Salary',
        amount: 50000,
        category: 'Salary',
        date: new Date('2027-01-01T08:00:00Z'),
      },
    ]);

    // Stale localStorage budget preview does not auto-write
    assert.deepEqual(previewLegacyBudgetAdoption('15000'), {
      eligible: true,
      amountMinor: '1500000',
    });
    assert.equal(previewLegacyBudgetAdoption('-10').eligible, false);

    // 1. Dry-run writes nothing
    const dryReport = await runLegacyMigration({ mode: 'dry-run', batchId: 'b-dry' });
    assert.equal(dryReport.migratedCount, 2);
    assert.equal(dryReport.quarantined.length, 2);
    assert.equal(await LedgerTransactionModel.countDocuments(), 0);

    // 2. Apply creates exact per-owner totals and quarantines invalid rows
    const applyReport = await runLegacyMigration({ mode: 'apply', batchId: 'b-1' });
    assert.equal(applyReport.migratedCount, 2);
    assert.equal(applyReport.quarantined.length, 2);
    assert.equal(applyReport.ownerTotals[String(userA)].v1ExpenseMinor, '18050');
    assert.equal(applyReport.ownerTotals[String(userB)].v1IncomeMinor, '5000000');

    // 3. Re-run is idempotent (0 new postings, 2 skipped)
    const rerunReport = await runLegacyMigration({ mode: 'apply', batchId: 'b-2' });
    assert.equal(rerunReport.migratedCount, 0);
    assert.equal(rerunReport.skippedDuplicates, 2);
    assert.equal(await LedgerTransactionModel.countDocuments(), 2);

    // 4. Rollback removes only migrated v1 entries, keeping legacy collections intact
    const rbReport = await runLegacyMigration({ mode: 'rollback', batchId: 'b-1' });
    assert.ok(rbReport.rolledBackCount >= 2);
    assert.equal(await LedgerTransactionModel.countDocuments(), 0);
    assert.equal(await db.collection('expenses').countDocuments(), 3);
    assert.equal(await db.collection('incomes').countDocuments(), 1);

    // 5. Safe admin-field cleanup unsets obsolete fields without affecting users/financial data
    await db.collection('users').updateOne({ _id: userA }, { $set: { isAdmin: true, role: 'superadmin' } });
    const dryCleanup = await runRemoveAdminFieldsMigration('dry-run');
    assert.equal(dryCleanup.matchedUsers, 1);
    assert.equal(dryCleanup.modifiedUsers, 0);

    const applyCleanup = await runRemoveAdminFieldsMigration('apply');
    assert.equal(applyCleanup.modifiedUsers, 1);
    const cleanedUser = await db.collection('users').findOne({ _id: userA });
    assert.equal(cleanedUser?.email, 'a@example.com');
    assert.equal('isAdmin' in (cleanedUser ?? {}), false);
    assert.equal('role' in (cleanedUser ?? {}), false);
  } finally {
    await mongoose.disconnect();
    await mongod.stop();
  }
});
