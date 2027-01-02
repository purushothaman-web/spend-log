package com.purushothaman.spendlog.core.database

import androidx.room.Database
import androidx.room.RoomDatabase

@Database(
    entities = [
        WorkspaceEntity::class,
        AccountEntity::class,
        TransactionEntity::class,
        BudgetEntity::class,
        GoalEntity::class,
        PendingOutboxEntity::class,
        SyncCursorEntity::class,
        EntityIdMappingEntity::class,
        ConflictEntity::class,
        RecurringBillEntity::class,
        SplitCounterpartyEntity::class,
        LoanEntity::class,
        ChallengeEntity::class,
        MerchantRuleEntity::class,
        CapturedEventEntity::class,
        ImportBatchEntity::class,
    ],
    version = 4,
    exportSchema = true,
)
abstract class SpendLogDatabase : RoomDatabase() {
    abstract fun spendLogDao(): SpendLogDao
}
