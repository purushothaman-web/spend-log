package com.purushothaman.spendlog

import android.content.Context
import androidx.room.Room
import androidx.sqlite.db.SupportSQLiteDatabase
import androidx.sqlite.db.framework.FrameworkSQLiteOpenHelperFactory
import androidx.sqlite.db.SupportSQLiteOpenHelper
import androidx.test.core.app.ApplicationProvider
import com.purushothaman.spendlog.core.database.DatabaseModule
import com.purushothaman.spendlog.core.database.SpendLogDatabase
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class RoomMigrationTest {
    @Test
    fun migration1To3PreservesExistingWorkspacesAccountsAndTransactions(): Unit = runBlocking {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val dbName = "migration_test_spendlog.db"
        context.deleteDatabase(dbName)

        // Create v1 database directly
        val config = SupportSQLiteOpenHelper.Configuration.builder(context)
            .name(dbName)
            .callback(object : SupportSQLiteOpenHelper.Callback(1) {
                override fun onCreate(db: SupportSQLiteDatabase) {
                    db.execSQL("CREATE TABLE IF NOT EXISTS `workspaces` (`id` TEXT NOT NULL, `principalId` TEXT NOT NULL, `name` TEXT NOT NULL, `currency` TEXT NOT NULL, `timezone` TEXT NOT NULL, `cycleType` TEXT NOT NULL, `cycleAnchorDay` INTEGER NOT NULL, `persona` TEXT NOT NULL, `isDemo` INTEGER NOT NULL, `revision` INTEGER NOT NULL, PRIMARY KEY(`id`))")
                    db.execSQL("CREATE INDEX IF NOT EXISTS `index_workspaces_principalId` ON `workspaces` (`principalId`)")
                    db.execSQL("CREATE TABLE IF NOT EXISTS `accounts` (`id` TEXT NOT NULL, `principalId` TEXT NOT NULL, `workspaceId` TEXT NOT NULL, `type` TEXT NOT NULL, `label` TEXT NOT NULL, `currency` TEXT NOT NULL, `openingBalanceMinor` INTEGER NOT NULL, `openingDate` TEXT NOT NULL, `archivedAtEpochMs` INTEGER, `revision` INTEGER NOT NULL, `syncState` TEXT NOT NULL, PRIMARY KEY(`id`))")
                    db.execSQL("CREATE INDEX IF NOT EXISTS `index_accounts_principalId_workspaceId` ON `accounts` (`principalId`, `workspaceId`)")
                    db.execSQL("CREATE TABLE IF NOT EXISTS `transactions` (`id` TEXT NOT NULL, `principalId` TEXT NOT NULL, `workspaceId` TEXT NOT NULL, `accountId` TEXT NOT NULL, `targetAccountId` TEXT, `kind` TEXT NOT NULL, `amountMinor` INTEGER NOT NULL, `currency` TEXT NOT NULL, `occurredOn` TEXT NOT NULL, `merchant` TEXT NOT NULL, `categoryId` TEXT NOT NULL, `method` TEXT NOT NULL, `notes` TEXT NOT NULL, `tagsCsv` TEXT NOT NULL, `deletedAtEpochMs` INTEGER, `revision` INTEGER NOT NULL, `syncState` TEXT NOT NULL, PRIMARY KEY(`id`))")
                    db.execSQL("CREATE INDEX IF NOT EXISTS `index_transactions_principalId_workspaceId_occurredOn` ON `transactions` (`principalId`, `workspaceId`, `occurredOn`)")
                    db.execSQL("CREATE INDEX IF NOT EXISTS `index_transactions_principalId_workspaceId_accountId` ON `transactions` (`principalId`, `workspaceId`, `accountId`)")
                    db.execSQL("CREATE TABLE IF NOT EXISTS `budgets` (`id` TEXT NOT NULL, `principalId` TEXT NOT NULL, `workspaceId` TEXT NOT NULL, `cycleKey` TEXT NOT NULL, `cycleType` TEXT NOT NULL, `categoryId` TEXT NOT NULL, `limitMinor` INTEGER NOT NULL, `rolloverEnabled` INTEGER NOT NULL, `rolloverMinor` INTEGER NOT NULL, `revision` INTEGER NOT NULL, PRIMARY KEY(`id`))")
                    db.execSQL("CREATE INDEX IF NOT EXISTS `index_budgets_principalId_workspaceId_cycleKey` ON `budgets` (`principalId`, `workspaceId`, `cycleKey`)")
                    db.execSQL("CREATE TABLE IF NOT EXISTS `goals` (`id` TEXT NOT NULL, `principalId` TEXT NOT NULL, `workspaceId` TEXT NOT NULL, `name` TEXT NOT NULL, `priority` INTEGER NOT NULL, `targetMinor` INTEGER NOT NULL, `currentMinor` INTEGER NOT NULL, `deadlineOn` TEXT NOT NULL, `isEmergencyFund` INTEGER NOT NULL, `protectedReserve` INTEGER NOT NULL, `revision` INTEGER NOT NULL, PRIMARY KEY(`id`))")
                    db.execSQL("CREATE INDEX IF NOT EXISTS `index_goals_principalId_workspaceId` ON `goals` (`principalId`, `workspaceId`)")
                    db.execSQL("CREATE TABLE IF NOT EXISTS `pending_outbox` (`operationId` TEXT NOT NULL, `principalId` TEXT NOT NULL, `workspaceId` TEXT NOT NULL, `entityId` TEXT NOT NULL, `kind` TEXT NOT NULL, `baseRevision` INTEGER NOT NULL, `payloadJson` TEXT NOT NULL, `status` TEXT NOT NULL, `attemptCount` INTEGER NOT NULL, `lastError` TEXT, `createdAtEpochMs` INTEGER NOT NULL, PRIMARY KEY(`operationId`))")
                    db.execSQL("CREATE INDEX IF NOT EXISTS `index_pending_outbox_principalId_workspaceId_status_createdAtEpochMs` ON `pending_outbox` (`principalId`, `workspaceId`, `status`, `createdAtEpochMs`)")
                    db.execSQL("CREATE TABLE IF NOT EXISTS `sync_cursors` (`principalId` TEXT NOT NULL, `workspaceId` TEXT NOT NULL, `lastSeq` INTEGER NOT NULL, `lastSyncedAtEpochMs` INTEGER NOT NULL, PRIMARY KEY(`principalId`, `workspaceId`))")
                    db.execSQL("CREATE TABLE IF NOT EXISTS `entity_id_mappings` (`principalId` TEXT NOT NULL, `entityType` TEXT NOT NULL, `localId` TEXT NOT NULL, `serverId` TEXT NOT NULL, PRIMARY KEY(`principalId`, `entityType`, `localId`))")
                    db.execSQL("CREATE UNIQUE INDEX IF NOT EXISTS `index_entity_id_mappings_principalId_entityType_serverId` ON `entity_id_mappings` (`principalId`, `entityType`, `serverId`)")
                    db.execSQL("CREATE TABLE IF NOT EXISTS `sync_conflicts` (`id` TEXT NOT NULL, `principalId` TEXT NOT NULL, `workspaceId` TEXT NOT NULL, `entityType` TEXT NOT NULL, `entityId` TEXT NOT NULL, `operationId` TEXT NOT NULL, `baseJson` TEXT NOT NULL, `localJson` TEXT NOT NULL, `serverJson` TEXT NOT NULL, `serverRevision` INTEGER NOT NULL, `createdAtEpochMs` INTEGER NOT NULL, PRIMARY KEY(`id`))")
                    db.execSQL("CREATE INDEX IF NOT EXISTS `index_sync_conflicts_principalId_workspaceId` ON `sync_conflicts` (`principalId`, `workspaceId`)")

                    db.execSQL("INSERT INTO workspaces VALUES ('ws-1','u-1','Personal','INR','Asia/Kolkata','calendar_month',1,'salaried',0,1)")
                    db.execSQL("INSERT INTO accounts VALUES ('acc-1','u-1','ws-1','bank','HDFC','INR',250000,'2027-01-01',NULL,1,'SYNCED')")
                    db.execSQL("INSERT INTO transactions VALUES ('tx-1','u-1','ws-1','acc-1',NULL,'expense',18000,'INR','2027-01-15','Saravana Bhavan','food','upi','','',NULL,1,'SYNCED')")
                }

                override fun onUpgrade(db: SupportSQLiteDatabase, oldVersion: Int, newVersion: Int) = Unit
            })
            .build()
        FrameworkSQLiteOpenHelperFactory().create(config).writableDatabase.close()

        // Open with Room v4 + real migrations
        val roomDb = Room.databaseBuilder(context, SpendLogDatabase::class.java, dbName)
            .addMigrations(DatabaseModule.MIGRATION_1_2, DatabaseModule.MIGRATION_2_3, DatabaseModule.MIGRATION_3_4)
            .allowMainThreadQueries()
            .build()

        val dao = roomDb.spendLogDao()
        val accounts = dao.getAccounts("u-1", "ws-1")
        val txs = dao.getActiveTransactions("u-1", "ws-1")
        assertEquals(1, accounts.size)
        assertEquals("HDFC", accounts[0].label)
        assertEquals(1, txs.size)
        assertEquals("Saravana Bhavan", txs[0].merchant)
        assertEquals("", txs[0].receiptPath)
        assertEquals(0, dao.observeRecurringBills("u-1", "ws-1").first().size)
        assertEquals(0, dao.observeMerchantRules("u-1", "ws-1").first().size)

        roomDb.close()
        context.deleteDatabase(dbName)
    }
}
