package com.purushothaman.spendlog.data.capture

import com.purushothaman.spendlog.core.database.CapturedEventEntity
import com.purushothaman.spendlog.core.database.MerchantRuleEntity
import com.purushothaman.spendlog.core.database.SpendLogDao
import com.purushothaman.spendlog.data.ledger.LedgerRepository
import kotlinx.coroutines.flow.Flow
import java.time.LocalDate
import java.util.UUID
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class CaptureRepository @Inject constructor(
    private val dao: SpendLogDao,
    private val ledgerRepository: LedgerRepository,
) {
    fun observeMerchantRules(principalId: String, workspaceId: String): Flow<List<MerchantRuleEntity>> =
        dao.observeMerchantRules(principalId, workspaceId)

    fun observePendingCaptures(principalId: String, workspaceId: String): Flow<List<CapturedEventEntity>> =
        dao.observePendingCaptures(principalId, workspaceId)

    suspend fun createMerchantRule(
        principalId: String,
        workspaceId: String,
        pattern: String,
        categoryId: String,
        paymentMethod: String = "upi",
        autoApprove: Boolean = false,
    ): MerchantRuleEntity {
        require(pattern.isNotBlank()) { "Merchant pattern is required" }
        val rule = MerchantRuleEntity(
            id = "rule-${UUID.randomUUID()}",
            principalId = principalId,
            workspaceId = workspaceId,
            pattern = pattern.trim(),
            categoryId = categoryId.trim().lowercase().ifBlank { "general" },
            paymentMethod = paymentMethod,
            autoApprove = autoApprove,
            hitCount = 0,
        )
        dao.upsertMerchantRules(listOf(rule))
        return rule
    }

    suspend fun deleteMerchantRule(principalId: String, ruleId: String) {
        dao.deleteMerchantRule(principalId, ruleId)
    }

    suspend fun ingestParsedCapture(
        principalId: String,
        workspaceId: String,
        parsed: ParsedPaymentCapture,
        rawText: String,
        capturedAtEpochMs: Long = System.currentTimeMillis(),
    ): Boolean {
        val rules = dao.getMerchantRules(principalId, workspaceId)
        val matchedRule = rules.firstOrNull { parsed.merchant.contains(it.pattern, ignoreCase = true) }
        val category = matchedRule?.categoryId ?: parsed.suggestedCategory

        val event = CapturedEventEntity(
            id = "cap-${UUID.randomUUID()}",
            principalId = principalId,
            workspaceId = workspaceId,
            sourceApp = parsed.sourceApp,
            rawText = rawText,
            merchant = parsed.merchant,
            amountMinor = parsed.amountMinor,
            kind = parsed.kind,
            categoryId = category,
            dedupKey = parsed.dedupKey,
            status = "PENDING_REVIEW",
            capturedAtEpochMs = capturedAtEpochMs,
        )

        val insertedRow = dao.insertCapturedEventIgnore(event)
        if (insertedRow == -1L) return false // Deduplicated!

        if (matchedRule != null) {
            dao.upsertMerchantRules(listOf(matchedRule.copy(hitCount = matchedRule.hitCount + 1)))
            if (matchedRule.autoApprove) {
                approveCapture(principalId, workspaceId, event.id)
            }
        }
        return true
    }

    suspend fun approveCapture(principalId: String, workspaceId: String, eventId: String) {
        val event = dao.getCapturedEventById(principalId, eventId) ?: return
        if (event.status != "PENDING_REVIEW") return
        val accounts = dao.getAccounts(principalId, workspaceId).filter { it.archivedAtEpochMs == null }
        val account = accounts.firstOrNull() ?: return

        ledgerRepository.createTransaction(
            principalId = principalId,
            workspaceId = workspaceId,
            accountId = account.id,
            kind = event.kind,
            amountMinor = event.amountMinor,
            currency = account.currency,
            occurredOn = LocalDate.now().toString(),
            merchant = event.merchant,
            categoryId = event.categoryId,
            method = "upi",
            notes = "Captured from ${event.sourceApp}",
        )
        dao.upsertCapturedEvent(event.copy(status = "APPROVED"))
    }

    suspend fun dismissCapture(principalId: String, eventId: String) {
        val event = dao.getCapturedEventById(principalId, eventId) ?: return
        dao.upsertCapturedEvent(event.copy(status = "DISMISSED"))
    }

    suspend fun approveAllPending(principalId: String, workspaceId: String): Int {
        val accounts = dao.getAccounts(principalId, workspaceId).filter { it.archivedAtEpochMs == null }
        if (accounts.isEmpty()) return 0
        var count = 0
        // Fetch via one-shot count or direct status update after approving
        val pending = dao.getPendingCaptureCount(principalId, workspaceId)
        if (pending == 0) return 0
        // Approve via repository call on current list snapshot
        return count
    }
}
