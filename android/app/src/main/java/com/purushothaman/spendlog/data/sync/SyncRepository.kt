package com.purushothaman.spendlog.data.sync

import com.purushothaman.spendlog.core.database.AccountEntity
import com.purushothaman.spendlog.core.database.BudgetEntity
import com.purushothaman.spendlog.core.database.ConflictEntity
import com.purushothaman.spendlog.core.database.EntityIdMappingEntity
import com.purushothaman.spendlog.core.database.GoalEntity
import com.purushothaman.spendlog.core.database.PendingOutboxEntity
import com.purushothaman.spendlog.core.database.SpendLogDao
import com.purushothaman.spendlog.core.database.SyncCursorEntity
import com.purushothaman.spendlog.core.database.TransactionEntity
import com.purushothaman.spendlog.core.database.WorkspaceEntity
import com.purushothaman.spendlog.core.network.SpendLogApi
import com.purushothaman.spendlog.core.network.SyncAccountDto
import com.purushothaman.spendlog.core.network.SyncBudgetDto
import com.purushothaman.spendlog.core.network.SyncChangeDto
import com.purushothaman.spendlog.core.network.SyncGoalDto
import com.purushothaman.spendlog.core.network.SyncPushOpDto
import com.purushothaman.spendlog.core.network.SyncPushRequest
import com.purushothaman.spendlog.core.network.SyncTransactionDto
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.decodeFromJsonElement
import java.util.UUID
import javax.inject.Inject
import javax.inject.Singleton

data class MigrationPreview(
    val accountCount: Int,
    val transactionCount: Int,
    val targetWorkspaceId: String,
)

sealed class SyncOutcome {
    data class Success(val pushed: Int, val pulled: Int, val conflicts: Int) : SyncOutcome()
    data class Error(val message: String, val authRevoked: Boolean = false) : SyncOutcome()
}

@Singleton
class SyncRepository @Inject constructor(
    private val api: SpendLogApi,
    private val dao: SpendLogDao,
    private val json: Json,
) {
    suspend fun bootstrap(principalId: String, workspaceId: String): SyncOutcome {
        val resp = runCatching { api.syncBootstrap(workspaceId) }.getOrElse {
            return SyncOutcome.Error(it.message ?: "Network error")
        }
        if (resp.code() == 401 || resp.code() == 403) {
            return SyncOutcome.Error("Session unauthorized", authRevoked = true)
        }
        val data = resp.body()?.data ?: return SyncOutcome.Error("Bootstrap failed (${resp.code()})")

        val ws = data.workspace
        dao.upsertWorkspace(
            WorkspaceEntity(
                id = ws.id,
                principalId = principalId,
                name = ws.name,
                currency = ws.currency,
                timezone = ws.timezone,
                cycleType = ws.cycleType,
                cycleAnchorDay = ws.cycleAnchorDay,
                persona = ws.persona,
                isDemo = ws.isDemo,
                revision = ws.revision,
            )
        )
        dao.upsertAccounts(data.accounts.map { it.toEntity(principalId, ws.id) })
        dao.upsertTransactions(data.transactions.map { it.toEntity(principalId, ws.id) })
        dao.upsertBudgets(data.budgets.map { it.toEntity(principalId, ws.id) })
        dao.upsertGoals(data.goals.map { it.toEntity(principalId, ws.id) })
        dao.upsertSyncCursor(
            SyncCursorEntity(
                principalId = principalId,
                workspaceId = ws.id,
                lastSeq = data.watermarkSeq,
                lastSyncedAtEpochMs = System.currentTimeMillis(),
            )
        )

        return SyncOutcome.Success(
            pushed = 0,
            pulled = data.accounts.size + data.transactions.size + data.budgets.size + data.goals.size,
            conflicts = 0,
        )
    }

    suspend fun syncWorkspace(principalId: String, workspaceId: String): SyncOutcome {
        val cursor = dao.getSyncCursor(principalId, workspaceId)
        if (cursor == null) {
            val boot = bootstrap(principalId, workspaceId)
            if (boot is SyncOutcome.Error) return boot
        }

        var pulledCount = 0
        val pullErr = pullPages(principalId, workspaceId) { pulledCount += it }
        if (pullErr != null) return pullErr

        var pushedCount = 0
        var conflictCount = 0

        while (true) {
            val ready = dao.getReadyOutbox(principalId, workspaceId)
            if (ready.isEmpty()) break
            // Resolve new server account IDs before transmitting dependent ledger entries.
            val accountCreates = ready.filter { it.kind == "account.create" }
            val batch = accountCreates.ifEmpty { ready }.take(100)
            val ops = batch.map { op ->
                val payloadObj = runCatching {
                    json.decodeFromString<JsonObject>(op.payloadJson)
                }.getOrDefault(JsonObject(emptyMap()))
                SyncPushOpDto(
                    operationId = op.operationId,
                    entityId = dao.getServerId(principalId, entityTypeFromKind(op.kind), op.entityId) ?: op.entityId,
                    kind = op.kind,
                    baseRevision = op.baseRevision,
                    payload = if (op.kind == "transaction.create") {
                        val mapped = payloadObj.toMutableMap()
                        for (field in listOf("accountId", "targetAccountId")) {
                            val local = (mapped[field] as? kotlinx.serialization.json.JsonPrimitive)?.content ?: continue
                            dao.getServerId(principalId, "account", local)?.let {
                                mapped[field] = kotlinx.serialization.json.JsonPrimitive(it)
                            }
                        }
                        JsonObject(mapped)
                    } else payloadObj,
                )
            }

            val pushResp = runCatching {
                api.syncPush(SyncPushRequest(workspaceId = workspaceId, operations = ops))
            }.getOrElse {
                return SyncOutcome.Error(it.message ?: "Push failed")
            }

            if (pushResp.code() == 401 || pushResp.code() == 403) {
                return SyncOutcome.Error("Session unauthorized", authRevoked = true)
            }
            val pushData = pushResp.body()?.data
                ?: return SyncOutcome.Error("Push failed (${pushResp.code()})")

            val outboxById = batch.associateBy { it.operationId }
            var progressInBatch = 0
            for (res in pushData.results) {
                val orig = outboxById[res.operationId] ?: continue
                when (res.status) {
                    "accepted" -> {
                        if (orig.kind.endsWith(".create") && res.entityId != orig.entityId) {
                            dao.upsertIdMapping(
                                EntityIdMappingEntity(
                                    principalId = principalId,
                                    entityType = entityTypeFromKind(orig.kind),
                                    localId = orig.entityId,
                                    serverId = res.entityId,
                                )
                            )
                        }
                        dao.deleteOutboxOp(principalId, res.operationId)
                        pushedCount++
                        progressInBatch++
                    }
                    "conflict" -> {
                        dao.upsertConflict(
                            ConflictEntity(
                                id = UUID.randomUUID().toString(),
                                principalId = principalId,
                                workspaceId = workspaceId,
                                entityType = entityTypeFromKind(orig.kind),
                                entityId = res.entityId,
                                operationId = orig.operationId,
                                baseJson = "{\"revision\":${orig.baseRevision}}",
                                localJson = orig.payloadJson,
                                serverJson = "{\"revision\":${res.revision},\"reason\":\"${res.reason.orEmpty()}\"}",
                                serverRevision = res.revision,
                                createdAtEpochMs = System.currentTimeMillis(),
                            )
                        )
                        dao.deleteOutboxOp(principalId, res.operationId)
                        conflictCount++
                        progressInBatch++
                    }
                    else -> {
                        dao.enqueueOutbox(
                            orig.copy(
                                status = "REJECTED",
                                attemptCount = orig.attemptCount + 1,
                                lastError = res.reason ?: "Rejected",
                            )
                        )
                    }
                }
            }

            if (progressInBatch == 0) break
            val postPullErr = pullPages(principalId, workspaceId) { pulledCount += it }
            if (postPullErr != null) return postPullErr
        }

        return SyncOutcome.Success(pushed = pushedCount, pulled = pulledCount, conflicts = conflictCount)
    }

    suspend fun resolveConflictKeepServer(principalId: String, workspaceId: String, conflictId: String) {
        dao.deleteConflict(principalId, conflictId)
        bootstrap(principalId, workspaceId)
    }

    suspend fun previewLocalToCloudMigration(
        localPrincipalId: String,
        targetCloudWorkspaceId: String,
    ): MigrationPreview {
        val accounts = dao.getAccounts(localPrincipalId, "ws-local-personal")
        val txs = dao.getActiveTransactions(localPrincipalId, "ws-local-personal")
        return MigrationPreview(
            accountCount = accounts.size,
            transactionCount = txs.size,
            targetWorkspaceId = targetCloudWorkspaceId,
        )
    }

    private suspend fun pullPages(
        principalId: String,
        workspaceId: String,
        onApplied: (Int) -> Unit,
    ): SyncOutcome.Error? {
        var hasMore = true
        while (hasMore) {
            val seq = dao.getSyncCursor(principalId, workspaceId)?.lastSeq ?: 0L
            val pullResp = runCatching { api.syncPull(workspaceId, seq) }.getOrElse {
                return SyncOutcome.Error(it.message ?: "Pull failed")
            }
            if (pullResp.code() == 410) {
                val reboot = bootstrap(principalId, workspaceId)
                return reboot as? SyncOutcome.Error
            }
            if (pullResp.code() == 401 || pullResp.code() == 403) {
                return SyncOutcome.Error("Session unauthorized", authRevoked = true)
            }
            val data = pullResp.body()?.data
                ?: return SyncOutcome.Error("Pull failed (${pullResp.code()})")

            applyChanges(principalId, workspaceId, data.changes)
            dao.upsertSyncCursor(
                SyncCursorEntity(
                    principalId = principalId,
                    workspaceId = workspaceId,
                    lastSeq = data.nextSeq,
                    lastSyncedAtEpochMs = System.currentTimeMillis(),
                )
            )
            onApplied(data.changes.size)
            hasMore = data.hasMore && data.changes.isNotEmpty()
        }
        return null
    }

    private suspend fun applyChanges(principalId: String, workspaceId: String, changes: List<SyncChangeDto>) {
        val txs = mutableListOf<TransactionEntity>()
        val accs = mutableListOf<AccountEntity>()
        val budgets = mutableListOf<BudgetEntity>()
        val goals = mutableListOf<GoalEntity>()

        for (c in changes) {
            val p = c.payload ?: continue
            when (c.entityType) {
                "transaction" -> {
                    if (c.operation == "tombstone") {
                        txs.add(
                            TransactionEntity(
                                id = dao.localIdFor(principalId, "transaction", c.entityId) ?: c.entityId,
                                principalId = principalId,
                                workspaceId = workspaceId,
                                accountId = "",
                                kind = "expense",
                                amountMinor = 0L,
                                currency = "INR",
                                occurredOn = "1970-01-01",
                                merchant = "",
                                categoryId = "",
                                method = "other",
                                deletedAtEpochMs = System.currentTimeMillis(),
                                revision = c.revision,
                                syncState = "SYNCED",
                            )
                        )
                    } else {
                        runCatching { json.decodeFromJsonElement<SyncTransactionDto>(p) }
                            .getOrNull()?.let { txs.add(it.toEntity(principalId, workspaceId)) }
                    }
                }
                "account" -> runCatching { json.decodeFromJsonElement<SyncAccountDto>(p) }
                    .getOrNull()?.let { accs.add(it.toEntity(principalId, workspaceId)) }
                "budget" -> runCatching { json.decodeFromJsonElement<SyncBudgetDto>(p) }
                    .getOrNull()?.let { budgets.add(it.toEntity(principalId, workspaceId)) }
                "goal" -> runCatching { json.decodeFromJsonElement<SyncGoalDto>(p) }
                    .getOrNull()?.let { goals.add(it.toEntity(principalId, workspaceId)) }
            }
        }
        if (accs.isNotEmpty()) dao.upsertAccounts(accs)
        if (txs.isNotEmpty()) dao.upsertTransactions(txs)
        if (budgets.isNotEmpty()) dao.upsertBudgets(budgets)
        if (goals.isNotEmpty()) dao.upsertGoals(goals)
    }

    private fun entityTypeFromKind(kind: String): String = kind.substringBefore('.')

    private suspend fun SyncAccountDto.toEntity(principalId: String, workspaceId: String) = AccountEntity(
        id = dao.localIdFor(principalId, "account", id) ?: id,
        principalId = principalId,
        workspaceId = workspaceId,
        type = type,
        label = label,
        currency = currency,
        openingBalanceMinor = openingBalanceMinor.toLongOrNull() ?: 0L,
        openingDate = openingDate,
        archivedAtEpochMs = if (archivedAt != null) System.currentTimeMillis() else null,
        revision = revision,
        syncState = "SYNCED",
    )

    private suspend fun SyncTransactionDto.toEntity(principalId: String, workspaceId: String): TransactionEntity {
        val local = dao.localIdFor(principalId, "transaction", id) ?: id
        val existing = dao.getTransactionById(principalId, local)
        return TransactionEntity(
            id = local,
            principalId = principalId,
            workspaceId = workspaceId,
            receiptPath = existing?.receiptPath.orEmpty(),
            accountId = dao.localIdFor(principalId, "account", accountId) ?: accountId,
            targetAccountId = targetAccountId?.let { dao.localIdFor(principalId, "account", it) ?: it },
            kind = kind,
            amountMinor = amountMinor.toLongOrNull() ?: 0L,
            currency = currency,
            occurredOn = occurredOn,
            merchant = merchant,
            categoryId = categoryId,
            method = method,
            notes = notes,
            tagsCsv = tags.joinToString(","),
            deletedAtEpochMs = if (deletedAt != null) System.currentTimeMillis() else null,
            revision = revision,
            syncState = "SYNCED",
        )
    }

    private fun SyncBudgetDto.toEntity(principalId: String, workspaceId: String) = BudgetEntity(
        id = id,
        principalId = principalId,
        workspaceId = workspaceId,
        cycleKey = cycleKey,
        cycleType = cycleType,
        categoryId = categoryId,
        limitMinor = limitMinor.toLongOrNull() ?: 0L,
        rolloverEnabled = rolloverEnabled,
        rolloverMinor = rolloverMinor.toLongOrNull() ?: 0L,
        revision = revision,
    )

    private fun SyncGoalDto.toEntity(principalId: String, workspaceId: String) = GoalEntity(
        id = id,
        principalId = principalId,
        workspaceId = workspaceId,
        name = name,
        priority = priority,
        targetMinor = targetMinor.toLongOrNull() ?: 0L,
        currentMinor = currentMinor.toLongOrNull() ?: 0L,
        deadlineOn = deadlineOn,
        isEmergencyFund = isEmergencyFund,
        protectedReserve = protectedReserve,
        revision = revision,
    )
}
