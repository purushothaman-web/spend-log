package com.purushothaman.spendlog.core.database

import androidx.room.Entity
import androidx.room.Index
import androidx.room.PrimaryKey

@Entity(
    tableName = "workspaces",
    indices = [Index(value = ["principalId"])],
)
data class WorkspaceEntity(
    @PrimaryKey val id: String,
    val principalId: String,
    val name: String,
    val currency: String,
    val timezone: String,
    val cycleType: String,
    val cycleAnchorDay: Int,
    val persona: String,
    val isDemo: Boolean,
    val revision: Int,
)

@Entity(
    tableName = "accounts",
    indices = [Index(value = ["principalId", "workspaceId"])],
)
data class AccountEntity(
    @PrimaryKey val id: String,
    val principalId: String,
    val workspaceId: String,
    val type: String,
    val label: String,
    val currency: String,
    val openingBalanceMinor: Long,
    val openingDate: String,
    val archivedAtEpochMs: Long? = null,
    val revision: Int = 1,
    val syncState: String = "LOCAL_ONLY",
)

@Entity(
    tableName = "transactions",
    indices = [
        Index(value = ["principalId", "workspaceId", "occurredOn"]),
        Index(value = ["principalId", "workspaceId", "accountId"]),
    ],
)
data class TransactionEntity(
    @PrimaryKey val id: String,
    val principalId: String,
    val workspaceId: String,
    val accountId: String,
    val targetAccountId: String? = null,
    val kind: String,
    val amountMinor: Long,
    val currency: String,
    val occurredOn: String,
    val merchant: String,
    val categoryId: String,
    val method: String,
    val notes: String = "",
    val tagsCsv: String = "",
    val receiptPath: String = "",
    val deletedAtEpochMs: Long? = null,
    val revision: Int = 1,
    val syncState: String = "LOCAL_ONLY",
)

@Entity(
    tableName = "budgets",
    indices = [Index(value = ["principalId", "workspaceId", "cycleKey"])],
)
data class BudgetEntity(
    @PrimaryKey val id: String,
    val principalId: String,
    val workspaceId: String,
    val cycleKey: String,
    val cycleType: String,
    val categoryId: String,
    val limitMinor: Long,
    val rolloverEnabled: Boolean = false,
    val rolloverMinor: Long = 0L,
    val revision: Int = 1,
)

@Entity(
    tableName = "goals",
    indices = [Index(value = ["principalId", "workspaceId"])],
)
data class GoalEntity(
    @PrimaryKey val id: String,
    val principalId: String,
    val workspaceId: String,
    val name: String,
    val priority: Int = 1,
    val targetMinor: Long,
    val currentMinor: Long = 0L,
    val deadlineOn: String,
    val isEmergencyFund: Boolean = false,
    val protectedReserve: Boolean = true,
    val revision: Int = 1,
)

@Entity(
    tableName = "pending_outbox",
    indices = [Index(value = ["principalId", "workspaceId", "status", "createdAtEpochMs"])],
)
data class PendingOutboxEntity(
    @PrimaryKey val operationId: String,
    val principalId: String,
    val workspaceId: String,
    val entityId: String,
    val kind: String,
    val baseRevision: Int,
    val payloadJson: String,
    val status: String = "PENDING",
    val attemptCount: Int = 0,
    val lastError: String? = null,
    val createdAtEpochMs: Long,
)

@Entity(
    tableName = "sync_cursors",
    primaryKeys = ["principalId", "workspaceId"],
)
data class SyncCursorEntity(
    val principalId: String,
    val workspaceId: String,
    val lastSeq: Long,
    val lastSyncedAtEpochMs: Long,
)

@Entity(
    tableName = "entity_id_mappings",
    primaryKeys = ["principalId", "entityType", "localId"],
    indices = [Index(value = ["principalId", "entityType", "serverId"], unique = true)],
)
data class EntityIdMappingEntity(
    val principalId: String,
    val entityType: String,
    val localId: String,
    val serverId: String,
)

@Entity(
    tableName = "sync_conflicts",
    indices = [Index(value = ["principalId", "workspaceId"])],
)
data class ConflictEntity(
    @PrimaryKey val id: String,
    val principalId: String,
    val workspaceId: String,
    val entityType: String,
    val entityId: String,
    val operationId: String,
    val baseJson: String,
    val localJson: String,
    val serverJson: String,
    val serverRevision: Int,
    val createdAtEpochMs: Long,
)

@Entity(
    tableName = "recurring_bills",
    indices = [Index(value = ["principalId", "workspaceId", "nextDueOn"])],
)
data class RecurringBillEntity(
    @PrimaryKey val id: String,
    val principalId: String,
    val workspaceId: String,
    val title: String,
    val categoryId: String,
    val accountId: String,
    val amountMinor: Long,
    val currency: String,
    val anchorDate: String,
    val nextDueOn: String,
    val frequency: String = "monthly",
    val paused: Boolean = false,
    val revision: Int = 1,
)

@Entity(
    tableName = "split_counterparties",
    indices = [Index(value = ["principalId", "workspaceId"])],
)
data class SplitCounterpartyEntity(
    @PrimaryKey val id: String,
    val principalId: String,
    val workspaceId: String,
    val name: String,
    val note: String = "",
    val netBalanceMinor: Long = 0L,
    val updatedAtEpochMs: Long = 0L,
    val revision: Int = 1,
)

@Entity(
    tableName = "loans",
    indices = [Index(value = ["principalId", "workspaceId"])],
)
data class LoanEntity(
    @PrimaryKey val id: String,
    val principalId: String,
    val workspaceId: String,
    val name: String,
    val kind: String = "loan",
    val principalMinor: Long,
    val remainingMinor: Long,
    val annualRatePercent: Double = 0.0,
    val tenureMonths: Int = 12,
    val creditLimitMinor: Long = 0L,
    val dueDayOfMonth: Int = 5,
    val revision: Int = 1,
)

@Entity(
    tableName = "challenges",
    indices = [Index(value = ["principalId", "workspaceId"])],
)
data class ChallengeEntity(
    @PrimaryKey val id: String,
    val principalId: String,
    val workspaceId: String,
    val title: String,
    val categoryId: String = "all",
    val targetDays: Int = 7,
    val completedDays: Int = 0,
    val dailyCapMinor: Long = 0L,
    val active: Boolean = true,
    val lastCheckedOn: String = "",
)

@Entity(
    tableName = "merchant_rules",
    indices = [Index(value = ["principalId", "workspaceId"])],
)
data class MerchantRuleEntity(
    @PrimaryKey val id: String,
    val principalId: String,
    val workspaceId: String,
    val pattern: String,
    val categoryId: String,
    val paymentMethod: String = "upi",
    val autoApprove: Boolean = false,
    val hitCount: Int = 0,
)

@Entity(
    tableName = "captured_events",
    indices = [
        Index(value = ["principalId", "workspaceId", "status"]),
        Index(value = ["principalId", "dedupKey"], unique = true),
    ],
)
data class CapturedEventEntity(
    @PrimaryKey val id: String,
    val principalId: String,
    val workspaceId: String,
    val sourceApp: String,
    val rawText: String,
    val merchant: String,
    val amountMinor: Long,
    val kind: String,
    val categoryId: String,
    val dedupKey: String,
    val status: String = "PENDING_REVIEW",
    val capturedAtEpochMs: Long,
)

@Entity(
    tableName = "import_batches",
    indices = [Index(value = ["principalId", "workspaceId"])],
)
data class ImportBatchEntity(
    @PrimaryKey val id: String,
    val principalId: String,
    val workspaceId: String,
    val fileName: String,
    val rowCount: Int,
    val importedTxIdsJson: String,
    val rolledBack: Boolean = false,
    val createdAtEpochMs: Long,
)
