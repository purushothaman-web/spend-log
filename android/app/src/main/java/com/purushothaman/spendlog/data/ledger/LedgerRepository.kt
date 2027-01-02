package com.purushothaman.spendlog.data.ledger

import android.content.Context
import com.purushothaman.spendlog.core.database.AccountEntity
import com.purushothaman.spendlog.core.database.PendingOutboxEntity
import com.purushothaman.spendlog.core.database.SpendLogDao
import com.purushothaman.spendlog.core.database.TransactionEntity
import com.purushothaman.spendlog.core.finance.FinanceEngine
import com.purushothaman.spendlog.core.preferences.UserPreferences
import com.purushothaman.spendlog.data.sync.SyncWorker
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.combine
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import java.time.LocalDate
import java.util.UUID
import javax.inject.Inject
import javax.inject.Singleton

data class AccountWithBalance(
    val account: AccountEntity,
    val currentBalanceMinor: Long,
)

data class HomeDashboardState(
    val workspaceName: String,
    val currency: String,
    val totalBalanceMinor: Long,
    val dailyAllowanceMinor: Long,
    val spentThisMonthMinor: Long,
    val daysRemaining: Int,
    val recentTransactions: List<TransactionEntity>,
)

@Singleton
class LedgerRepository private constructor(
    private val appContext: Context?,
    private val dao: SpendLogDao,
) {
    @Inject
    constructor(
        dao: SpendLogDao,
        @ApplicationContext appContext: Context,
    ) : this(appContext, dao)

    constructor(dao: SpendLogDao) : this(null, dao)

    private fun isCloud(principalId: String): Boolean =
        principalId != UserPreferences.PRINCIPAL_LOCAL && principalId != UserPreferences.PRINCIPAL_DEMO

    private fun scheduleSyncIfCloud(principalId: String, workspaceId: String) {
        val ctx = appContext ?: return
        if (isCloud(principalId)) {
            SyncWorker.enqueue(ctx, principalId, workspaceId)
        }
    }

    fun observeAccountsWithBalances(principalId: String, workspaceId: String): Flow<List<AccountWithBalance>> {
        return combine(
            dao.observeActiveAccounts(principalId, workspaceId),
            dao.observeTransactions(principalId, workspaceId),
        ) { accounts, txs ->
            accounts.map { acc ->
                AccountWithBalance(
                    account = acc,
                    currentBalanceMinor = FinanceEngine.computeAccountBalance(acc.id, acc.openingBalanceMinor, txs),
                )
            }
        }
    }

    fun observeTransactions(principalId: String, workspaceId: String): Flow<List<TransactionEntity>> =
        dao.observeTransactions(principalId, workspaceId)

    fun observeDeletedTransactions(principalId: String, workspaceId: String): Flow<List<TransactionEntity>> =
        dao.observeDeletedTransactions(principalId, workspaceId)

    fun observeHomeDashboard(principalId: String, workspaceId: String): Flow<HomeDashboardState> {
        return combine(
            dao.observeWorkspaces(principalId),
            dao.observeActiveAccounts(principalId, workspaceId),
            dao.observeTransactions(principalId, workspaceId),
            dao.observeGoals(principalId, workspaceId),
        ) { workspaces, accounts, txs, goals ->
            val ws = workspaces.firstOrNull { it.id == workspaceId }
            val currency = ws?.currency ?: "INR"

            var liquidMinor = 0L
            for (acc in accounts) {
                val bal = FinanceEngine.computeAccountBalance(acc.id, acc.openingBalanceMinor, txs)
                if (acc.type != "credit_card" && acc.type != "loan") {
                    liquidMinor += bal
                }
            }

            var spentMonthMinor = 0L
            for (tx in txs) {
                if (tx.kind == "expense" || tx.kind == "split") {
                    spentMonthMinor += tx.amountMinor
                }
            }

            val protectedSavingsMinor = goals.filter { it.protectedReserve }.sumOf { it.currentMinor }
            val today = LocalDate.now()
            val daysLeft = (today.lengthOfMonth() - today.dayOfMonth + 1).coerceAtLeast(1)
            val allowance = FinanceEngine.computeAllowance(
                liquidMinor = liquidMinor,
                dueMinor = 0L,
                reserveMinor = protectedSavingsMinor,
                days = daysLeft,
            )

            HomeDashboardState(
                workspaceName = ws?.name ?: "Personal",
                currency = currency,
                totalBalanceMinor = liquidMinor,
                dailyAllowanceMinor = allowance.dailyAllowanceMinor,
                spentThisMonthMinor = spentMonthMinor,
                daysRemaining = daysLeft,
                recentTransactions = txs.take(10),
            )
        }
    }

    suspend fun createAccount(
        principalId: String,
        workspaceId: String,
        type: String,
        label: String,
        currency: String,
        openingBalanceMinor: Long,
        openingDate: String = LocalDate.now().toString(),
    ): AccountEntity {
        val accId = "acc-${UUID.randomUUID()}"
        val cloud = isCloud(principalId)
        val entity = AccountEntity(
            id = accId,
            principalId = principalId,
            workspaceId = workspaceId,
            type = type,
            label = label.trim(),
            currency = currency,
            openingBalanceMinor = openingBalanceMinor,
            openingDate = openingDate,
            revision = 1,
            syncState = if (cloud) "PENDING_SYNC" else "LOCAL_ONLY",
        )
        dao.upsertAccounts(listOf(entity))
        if (cloud) {
            val payload = buildJsonObject {
                put("type", entity.type)
                put("label", entity.label)
                put("openingBalanceMinor", entity.openingBalanceMinor.toString())
                put("openingDate", entity.openingDate)
            }
            dao.enqueueOutbox(
                PendingOutboxEntity(
                    operationId = "op-${UUID.randomUUID()}",
                    principalId = principalId,
                    workspaceId = workspaceId,
                    entityId = accId,
                    kind = "account.create",
                    baseRevision = 0,
                    payloadJson = Json.encodeToString(payload),
                    createdAtEpochMs = System.currentTimeMillis(),
                )
            )
            scheduleSyncIfCloud(principalId, workspaceId)
        }
        return entity
    }

    data class Draft(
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
        val receiptPath: String = "",
    )

    suspend fun createTransaction(
        principalId: String,
        workspaceId: String,
        accountId: String,
        targetAccountId: String? = null,
        kind: String,
        amountMinor: Long,
        currency: String,
        occurredOn: String,
        merchant: String,
        categoryId: String,
        method: String,
        notes: String = "",
        receiptPath: String = "",
    ): TransactionEntity {
        return saveDrafts(listOf(Draft(principalId, workspaceId, accountId, targetAccountId, kind, amountMinor, currency, occurredOn, merchant, categoryId, method, notes, receiptPath))).single()
    }

    suspend fun saveDrafts(drafts: List<Draft>): List<TransactionEntity> {
        val first = drafts.first()
        require(drafts.all { it.principalId == first.principalId && it.workspaceId == first.workspaceId })
        val prepared = drafts.map { prepare(it) }
        dao.insertBatch(prepared.map { it.first }, prepared.mapNotNull { it.second })
        scheduleSyncIfCloud(first.principalId, first.workspaceId)
        return prepared.map { it.first }
    }

    private fun prepare(draft: Draft): Pair<TransactionEntity, PendingOutboxEntity?> = with(draft) {
        require(amountMinor > 0L) { "Amount must be positive" }
        require(merchant.isNotBlank()) { "Merchant is required" }
        if (kind == "transfer") {
            require(!targetAccountId.isNullOrBlank() && targetAccountId != accountId) {
                "Transfer requires a distinct target account"
            }
        }

        val txId = "tx-${UUID.randomUUID()}"
        val cloud = isCloud(principalId)
        val tx = TransactionEntity(
            id = txId,
            principalId = principalId,
            workspaceId = workspaceId,
            accountId = accountId,
            targetAccountId = targetAccountId,
            kind = kind,
            amountMinor = amountMinor,
            currency = currency,
            occurredOn = occurredOn,
            merchant = merchant.trim(),
            categoryId = categoryId,
            method = method,
            notes = notes.trim(),
            receiptPath = receiptPath,
            revision = 1,
            syncState = if (cloud) "PENDING_SYNC" else "LOCAL_ONLY",
        )
        val outbox = if (cloud) {
            val payload = buildJsonObject {
                put("accountId", accountId)
                if (targetAccountId != null) put("targetAccountId", targetAccountId)
                put("kind", kind)
                put("amountMinor", amountMinor.toString())
                put("occurredOn", occurredOn)
                put("merchant", tx.merchant)
                put("categoryId", categoryId)
                put("method", method)
                put("notes", tx.notes)
            }
            PendingOutboxEntity(
                operationId = "op-${UUID.randomUUID()}",
                principalId = principalId,
                workspaceId = workspaceId,
                entityId = txId,
                kind = "transaction.create",
                baseRevision = 0,
                payloadJson = Json.encodeToString(payload),
                createdAtEpochMs = System.currentTimeMillis(),
            )
        } else null

        tx to outbox
    }

    suspend fun softDeleteTransaction(principalId: String, txId: String) {
        val tx = dao.getTransactionById(principalId, txId) ?: return
        val cloud = isCloud(principalId)
        val updated = tx.copy(
            deletedAtEpochMs = System.currentTimeMillis(),
            revision = tx.revision + 1,
            syncState = if (cloud) "PENDING_SYNC" else "LOCAL_ONLY",
        )
        val outbox = if (cloud) {
            PendingOutboxEntity(
                operationId = "op-${UUID.randomUUID()}",
                principalId = principalId,
                workspaceId = tx.workspaceId,
                entityId = tx.id,
                kind = "transaction.delete",
                baseRevision = tx.revision,
                payloadJson = "{}",
                createdAtEpochMs = System.currentTimeMillis(),
            )
        } else null
        dao.insertTransactionAndOutbox(updated, outbox)
        scheduleSyncIfCloud(principalId, tx.workspaceId)
    }

    suspend fun restoreTransaction(principalId: String, txId: String) {
        val tx = dao.getTransactionById(principalId, txId) ?: return
        val updated = tx.copy(deletedAtEpochMs = null, revision = tx.revision + 1)
        dao.upsertTransactions(listOf(updated))
    }

    suspend fun updateTransaction(
        principalId: String,
        txId: String,
        merchant: String,
        amountMinor: Long,
        categoryId: String,
        method: String,
        notes: String = "",
    ): TransactionEntity? {
        require(amountMinor > 0L) { "Amount must be positive" }
        require(merchant.isNotBlank()) { "Merchant is required" }
        val existing = dao.getTransactionById(principalId, txId) ?: return null
        val cloud = isCloud(principalId)
        val updated = existing.copy(
            merchant = merchant.trim(),
            amountMinor = amountMinor,
            categoryId = categoryId.trim().lowercase().ifBlank { "general" },
            method = method,
            notes = notes.trim(),
            revision = existing.revision + 1,
            syncState = if (cloud) "PENDING_SYNC" else "LOCAL_ONLY",
        )
        val outbox = if (cloud) {
            val payload = buildJsonObject {
                put("merchant", updated.merchant)
                put("amountMinor", updated.amountMinor.toString())
                put("categoryId", updated.categoryId)
                put("method", updated.method)
                put("notes", updated.notes)
            }
            PendingOutboxEntity(
                operationId = "op-${UUID.randomUUID()}",
                principalId = principalId,
                workspaceId = existing.workspaceId,
                entityId = existing.id,
                kind = "transaction.update",
                baseRevision = existing.revision,
                payloadJson = Json.encodeToString(payload),
                createdAtEpochMs = System.currentTimeMillis(),
            )
        } else null
        dao.insertTransactionAndOutbox(updated, outbox)
        scheduleSyncIfCloud(principalId, existing.workspaceId)
        return updated
    }

    suspend fun reconcileAccount(
        principalId: String,
        accountId: String,
        statementBalanceMinor: Long,
        reason: String,
    ): TransactionEntity? {
        val acc = dao.getAccountById(principalId, accountId) ?: return null
        val txs = dao.getActiveTransactions(principalId, acc.workspaceId)
        val current = FinanceEngine.computeAccountBalance(acc.id, acc.openingBalanceMinor, txs)
        val diff = Math.subtractExact(statementBalanceMinor, current)
        if (diff == 0L) return null
        val cloud = isCloud(principalId)
        val txId = "tx-${UUID.randomUUID()}"
        val occurredOn = LocalDate.now().toString()
        val tx = TransactionEntity(
            id = txId,
            principalId = principalId,
            workspaceId = acc.workspaceId,
            accountId = acc.id,
            kind = "adjustment",
            amountMinor = diff,
            currency = acc.currency,
            occurredOn = occurredOn,
            merchant = "Balance reconciliation",
            categoryId = "adjustment",
            method = "other",
            notes = reason.trim().ifBlank { "Manual balance reconciliation" },
            revision = 1,
            syncState = if (cloud) "PENDING_SYNC" else "LOCAL_ONLY",
        )
        val outbox = if (cloud) {
            val payload = buildJsonObject {
                put("accountId", acc.id)
                put("kind", "adjustment")
                put("amountMinor", diff.toString())
                put("occurredOn", occurredOn)
                put("merchant", tx.merchant)
                put("categoryId", tx.categoryId)
                put("method", tx.method)
                put("notes", tx.notes)
            }
            PendingOutboxEntity(
                operationId = "op-${UUID.randomUUID()}",
                principalId = principalId,
                workspaceId = acc.workspaceId,
                entityId = txId,
                kind = "transaction.create",
                baseRevision = 0,
                payloadJson = Json.encodeToString(payload),
                createdAtEpochMs = System.currentTimeMillis(),
            )
        } else null

        dao.insertTransactionAndOutbox(tx, outbox)
        scheduleSyncIfCloud(principalId, acc.workspaceId)
        return tx
    }
}
