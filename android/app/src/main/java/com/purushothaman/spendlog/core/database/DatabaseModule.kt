package com.purushothaman.spendlog.core.database

import android.content.Context
import androidx.room.Room
import androidx.room.migration.Migration
import androidx.sqlite.db.SupportSQLiteDatabase
import com.purushothaman.spendlog.core.security.KeystoreCrypto
import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.android.qualifiers.ApplicationContext
import dagger.hilt.components.SingletonComponent
import net.zetetic.database.sqlcipher.SupportOpenHelperFactory
import javax.inject.Singleton

@Module
@InstallIn(SingletonComponent::class)
object DatabaseModule {
    val MIGRATION_1_2 = object : Migration(1, 2) {
        override fun migrate(db: SupportSQLiteDatabase) {
            db.execSQL(
                "CREATE TABLE IF NOT EXISTS `recurring_bills` (`id` TEXT NOT NULL, `principalId` TEXT NOT NULL, `workspaceId` TEXT NOT NULL, `title` TEXT NOT NULL, `categoryId` TEXT NOT NULL, `accountId` TEXT NOT NULL, `amountMinor` INTEGER NOT NULL, `currency` TEXT NOT NULL, `anchorDate` TEXT NOT NULL, `nextDueOn` TEXT NOT NULL, `frequency` TEXT NOT NULL, `paused` INTEGER NOT NULL, `revision` INTEGER NOT NULL, PRIMARY KEY(`id`))"
            )
            db.execSQL("CREATE INDEX IF NOT EXISTS `index_recurring_bills_principalId_workspaceId_nextDueOn` ON `recurring_bills` (`principalId`, `workspaceId`, `nextDueOn`)")
            db.execSQL(
                "CREATE TABLE IF NOT EXISTS `split_counterparties` (`id` TEXT NOT NULL, `principalId` TEXT NOT NULL, `workspaceId` TEXT NOT NULL, `name` TEXT NOT NULL, `note` TEXT NOT NULL, `netBalanceMinor` INTEGER NOT NULL, `updatedAtEpochMs` INTEGER NOT NULL, `revision` INTEGER NOT NULL, PRIMARY KEY(`id`))"
            )
            db.execSQL("CREATE INDEX IF NOT EXISTS `index_split_counterparties_principalId_workspaceId` ON `split_counterparties` (`principalId`, `workspaceId`)")
            db.execSQL(
                "CREATE TABLE IF NOT EXISTS `loans` (`id` TEXT NOT NULL, `principalId` TEXT NOT NULL, `workspaceId` TEXT NOT NULL, `name` TEXT NOT NULL, `kind` TEXT NOT NULL, `principalMinor` INTEGER NOT NULL, `remainingMinor` INTEGER NOT NULL, `annualRatePercent` REAL NOT NULL, `tenureMonths` INTEGER NOT NULL, `creditLimitMinor` INTEGER NOT NULL, `dueDayOfMonth` INTEGER NOT NULL, `revision` INTEGER NOT NULL, PRIMARY KEY(`id`))"
            )
            db.execSQL("CREATE INDEX IF NOT EXISTS `index_loans_principalId_workspaceId` ON `loans` (`principalId`, `workspaceId`)")
            db.execSQL(
                "CREATE TABLE IF NOT EXISTS `challenges` (`id` TEXT NOT NULL, `principalId` TEXT NOT NULL, `workspaceId` TEXT NOT NULL, `title` TEXT NOT NULL, `categoryId` TEXT NOT NULL, `targetDays` INTEGER NOT NULL, `completedDays` INTEGER NOT NULL, `dailyCapMinor` INTEGER NOT NULL, `active` INTEGER NOT NULL, `lastCheckedOn` TEXT NOT NULL, PRIMARY KEY(`id`))"
            )
            db.execSQL("CREATE INDEX IF NOT EXISTS `index_challenges_principalId_workspaceId` ON `challenges` (`principalId`, `workspaceId`)")
        }
    }

    val MIGRATION_2_3 = object : Migration(2, 3) {
        override fun migrate(db: SupportSQLiteDatabase) {
            db.execSQL(
                "CREATE TABLE IF NOT EXISTS `merchant_rules` (`id` TEXT NOT NULL, `principalId` TEXT NOT NULL, `workspaceId` TEXT NOT NULL, `pattern` TEXT NOT NULL, `categoryId` TEXT NOT NULL, `paymentMethod` TEXT NOT NULL, `autoApprove` INTEGER NOT NULL, `hitCount` INTEGER NOT NULL, PRIMARY KEY(`id`))"
            )
            db.execSQL("CREATE INDEX IF NOT EXISTS `index_merchant_rules_principalId_workspaceId` ON `merchant_rules` (`principalId`, `workspaceId`)")
            db.execSQL(
                "CREATE TABLE IF NOT EXISTS `captured_events` (`id` TEXT NOT NULL, `principalId` TEXT NOT NULL, `workspaceId` TEXT NOT NULL, `sourceApp` TEXT NOT NULL, `rawText` TEXT NOT NULL, `merchant` TEXT NOT NULL, `amountMinor` INTEGER NOT NULL, `kind` TEXT NOT NULL, `categoryId` TEXT NOT NULL, `dedupKey` TEXT NOT NULL, `status` TEXT NOT NULL, `capturedAtEpochMs` INTEGER NOT NULL, PRIMARY KEY(`id`))"
            )
            db.execSQL("CREATE INDEX IF NOT EXISTS `index_captured_events_principalId_workspaceId_status` ON `captured_events` (`principalId`, `workspaceId`, `status`)")
            db.execSQL("CREATE UNIQUE INDEX IF NOT EXISTS `index_captured_events_principalId_dedupKey` ON `captured_events` (`principalId`, `dedupKey`)")
            db.execSQL(
                "CREATE TABLE IF NOT EXISTS `import_batches` (`id` TEXT NOT NULL, `principalId` TEXT NOT NULL, `workspaceId` TEXT NOT NULL, `fileName` TEXT NOT NULL, `rowCount` INTEGER NOT NULL, `importedTxIdsJson` TEXT NOT NULL, `rolledBack` INTEGER NOT NULL, `createdAtEpochMs` INTEGER NOT NULL, PRIMARY KEY(`id`))"
            )
            db.execSQL("CREATE INDEX IF NOT EXISTS `index_import_batches_principalId_workspaceId` ON `import_batches` (`principalId`, `workspaceId`)")
        }
    }

    val MIGRATION_3_4 = object : Migration(3, 4) {
        override fun migrate(db: SupportSQLiteDatabase) {
            db.execSQL("ALTER TABLE `transactions` ADD COLUMN `receiptPath` TEXT NOT NULL DEFAULT ''")
        }
    }
    @Provides
    @Singleton
    fun provideSpendLogDatabase(
        @ApplicationContext context: Context,
        keystoreCrypto: KeystoreCrypto,
    ): SpendLogDatabase {
        System.loadLibrary("sqlcipher")
        val passphrase = keystoreCrypto.getOrCreateDatabasePassphrase()
        val factory = SupportOpenHelperFactory(passphrase)
        return Room.databaseBuilder(
            context,
            SpendLogDatabase::class.java,
            "spendlog_encrypted.db",
        )
            .openHelperFactory(factory)
            .addMigrations(MIGRATION_1_2, MIGRATION_2_3, MIGRATION_3_4)
            .build()
    }

    @Provides
    fun provideSpendLogDao(db: SpendLogDatabase): SpendLogDao = db.spendLogDao()
}
