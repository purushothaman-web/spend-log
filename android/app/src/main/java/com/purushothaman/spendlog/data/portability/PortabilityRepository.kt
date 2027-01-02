package com.purushothaman.spendlog.data.portability

import android.util.Base64
import com.purushothaman.spendlog.core.database.AccountEntity
import com.purushothaman.spendlog.core.database.BudgetEntity
import com.purushothaman.spendlog.core.database.GoalEntity
import com.purushothaman.spendlog.core.database.ImportBatchEntity
import com.purushothaman.spendlog.core.database.LoanEntity
import com.purushothaman.spendlog.core.database.MerchantRuleEntity
import com.purushothaman.spendlog.core.database.RecurringBillEntity
import com.purushothaman.spendlog.core.database.SpendLogDao
import com.purushothaman.spendlog.core.database.TransactionEntity
import com.purushothaman.spendlog.core.finance.FinanceEngine
import com.purushothaman.spendlog.data.ledger.LedgerRepository
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.first
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import java.security.MessageDigest
import java.security.SecureRandom
import java.time.LocalDate
import java.util.UUID
import javax.crypto.Cipher
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.PBEKeySpec
import javax.crypto.spec.SecretKeySpec
import javax.inject.Inject
import javax.inject.Singleton

data class CsvPreviewRow(
    val occurredOn: String,
    val merchant: String,
    val amountMinor: Long,
    val kind: String,
    val categoryId: String,
)

@Serializable
data class BackupAccountDto(
    val id: String,
    val type: String,
    val label: String,
    val currency: String,
    val openingBalanceMinor: Long,
    val openingDate: String,
)

@Serializable
data class BackupTransactionDto(
    val id: String,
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
)

@Serializable
data class BackupBudgetDto(
    val id: String,
    val cycleKey: String,
    val cycleType: String,
    val categoryId: String,
    val limitMinor: Long,
)

@Serializable
data class BackupGoalDto(
    val id: String,
    val name: String,
    val targetMinor: Long,
    val currentMinor: Long,
    val deadlineOn: String,
    val protectedReserve: Boolean,
)

@Serializable
data class BackupBillDto(
    val id: String,
    val title: String,
    val categoryId: String,
    val accountId: String,
    val amountMinor: Long,
    val currency: String,
    val anchorDate: String,
    val nextDueOn: String,
    val frequency: String,
    val paused: Boolean,
)

@Serializable
data class BackupRuleDto(
    val id: String,
    val pattern: String,
    val categoryId: String,
    val paymentMethod: String,
    val autoApprove: Boolean,
)

@Serializable
data class BackupLoanDto(
    val id: String,
    val name: String,
    val kind: String,
    val principalMinor: Long,
    val remainingMinor: Long,
    val annualRatePercent: Double,
    val tenureMonths: Int,
    val creditLimitMinor: Long,
    val dueDayOfMonth: Int,
)

@Serializable
data class SpendLogBackupBundle(
    val version: Int = 2,
    val exportedAtEpochMs: Long,
    val workspaceId: String,
    val accounts: List<BackupAccountDto>,
    val transactions: List<BackupTransactionDto>,
    val budgets: List<BackupBudgetDto>,
    val goals: List<BackupGoalDto>,
    val bills: List<BackupBillDto> = emptyList(),
    val rules: List<BackupRuleDto> = emptyList(),
    val loans: List<BackupLoanDto> = emptyList(),
)

@Serializable
data class SpendLogVerifiedPayload(
    val payloadSha256: String,
    val bundleJson: String,
)

@Serializable
data class SpendLogEncryptedBackupEnvelope(
    val format: String = "spendlog-encrypted-backup",
    val version: Int = 2,
    val kdf: String = "PBKDF2WithHmacSHA256",
    val iterations: Int = 120_000,
    val cipher: String = "AES/GCM/NoPadding",
    val saltB64: String,
    val ivB64: String,
    val ciphertextB64: String,
)

data class BackupPreviewSummary(
    val workspaceId: String,
    val exportedAtEpochMs: Long,
    val accountCount: Int,
    val transactionCount: Int,
    val budgetCount: Int,
    val goalCount: Int,
    val billCount: Int,
    val ruleCount: Int,
    val loanCount: Int,
    val expectedLiquidMinor: Long,
    val bundle: SpendLogBackupBundle,
)

data class RestoreVerificationSummary(
    val verifiedAccounts: Int,
    val verifiedTransactions: Int,
    val verifiedBudgets: Int,
    val verifiedGoals: Int,
    val verifiedBills: Int,
    val verifiedRules: Int,
    val verifiedLoans: Int,
    val verifiedLiquidMinor: Long,
)

@Singleton
class PortabilityRepository @Inject constructor(
    private val dao: SpendLogDao,
    private val ledgerRepository: LedgerRepository,
) {
    private val json = Json { ignoreUnknownKeys = true; encodeDefaults = true }

    fun observeImportBatches(principalId: String, workspaceId: String): Flow<List<ImportBatchEntity>> =
        dao.observeImportBatches(principalId, workspaceId)

    fun parseCsvPreview(csvContent: String): List<CsvPreviewRow> {
        val lines = csvContent.lines()
            .map { it.trim() }
            .filter { it.isNotEmpty() }
        if (lines.isEmpty()) return emptyList()

        val rows = mutableListOf<CsvPreviewRow>()
        for ((index, line) in lines.withIndex()) {
            val cols = line.split(",").map { it.trim() }
            if (index == 0 && cols.firstOrNull()?.contains("date", ignoreCase = true) == true) continue
            if (cols.size < 3) continue
            val date = cols[0].ifBlank { LocalDate.now().toString() }
            val merchant = cols[1].ifBlank { "Imported Entry" }
            val amountMinor = runCatching { FinanceEngine.parseDecimalToMinor(cols[2]) }.getOrNull() ?: continue
            if (amountMinor == 0L) continue
            val kind = cols.getOrNull(3)?.lowercase()?.takeIf { it in setOf("expense", "income", "transfer") }
                ?: "expense"
            val category = cols.getOrNull(4)?.lowercase()?.ifBlank { "general" } ?: "general"
            rows.add(
                CsvPreviewRow(
                    occurredOn = date,
                    merchant = merchant,
                    amountMinor = kotlin.math.abs(amountMinor),
                    kind = kind,
                    categoryId = category,
                )
            )
        }
        return rows
    }

    suspend fun commitCsvImport(
        principalId: String,
        workspaceId: String,
        accountId: String,
        currency: String,
        fileName: String,
        rows: List<CsvPreviewRow>,
    ): ImportBatchEntity {
        require(rows.isNotEmpty()) { "No valid CSV rows to import" }
        val txIds = mutableListOf<String>()
        for (row in rows) {
            val tx = ledgerRepository.createTransaction(
                principalId = principalId,
                workspaceId = workspaceId,
                accountId = accountId,
                kind = row.kind,
                amountMinor = row.amountMinor,
                currency = currency,
                occurredOn = row.occurredOn,
                merchant = row.merchant,
                categoryId = row.categoryId,
                method = "import",
                notes = "Imported from $fileName",
            )
            txIds.add(tx.id)
        }
        val batch = ImportBatchEntity(
            id = "imp-${UUID.randomUUID()}",
            principalId = principalId,
            workspaceId = workspaceId,
            fileName = fileName,
            rowCount = txIds.size,
            importedTxIdsJson = json.encodeToString(txIds),
            rolledBack = false,
            createdAtEpochMs = System.currentTimeMillis(),
        )
        dao.upsertImportBatch(batch)
        return batch
    }

    suspend fun rollbackImportBatch(principalId: String, batchId: String) {
        val batch = dao.getImportBatchById(principalId, batchId) ?: return
        if (batch.rolledBack) return
        val txIds = runCatching { json.decodeFromString<List<String>>(batch.importedTxIdsJson) }.getOrDefault(emptyList())
        for (txId in txIds) {
            ledgerRepository.softDeleteTransaction(principalId, txId)
        }
        dao.upsertImportBatch(batch.copy(rolledBack = true))
    }

    suspend fun exportEncryptedBackup(
        principalId: String,
        workspaceId: String,
        passphrase: String,
    ): String {
        require(passphrase.length >= 8) { "Backup passphrase must be at least 8 characters" }
        val accounts = dao.getAccounts(principalId, workspaceId).map {
            BackupAccountDto(it.id, it.type, it.label, it.currency, it.openingBalanceMinor, it.openingDate)
        }
        val txs = dao.getActiveTransactions(principalId, workspaceId).map {
            BackupTransactionDto(it.id, it.accountId, it.targetAccountId, it.kind, it.amountMinor, it.currency, it.occurredOn, it.merchant, it.categoryId, it.method, it.notes)
        }
        val budgets = dao.observeBudgets(principalId, workspaceId).first().map {
            BackupBudgetDto(it.id, it.cycleKey, it.cycleType, it.categoryId, it.limitMinor)
        }
        val goals = dao.observeGoals(principalId, workspaceId).first().map {
            BackupGoalDto(it.id, it.name, it.targetMinor, it.currentMinor, it.deadlineOn, it.protectedReserve)
        }
        val bills = dao.observeRecurringBills(principalId, workspaceId).first().map {
            BackupBillDto(it.id, it.title, it.categoryId, it.accountId, it.amountMinor, it.currency, it.anchorDate, it.nextDueOn, it.frequency, it.paused)
        }
        val rules = dao.observeMerchantRules(principalId, workspaceId).first().map {
            BackupRuleDto(it.id, it.pattern, it.categoryId, it.paymentMethod, it.autoApprove)
        }
        val loans = dao.observeLoans(principalId, workspaceId).first().map {
            BackupLoanDto(it.id, it.name, it.kind, it.principalMinor, it.remainingMinor, it.annualRatePercent, it.tenureMonths, it.creditLimitMinor, it.dueDayOfMonth)
        }

        val bundle = SpendLogBackupBundle(
            exportedAtEpochMs = System.currentTimeMillis(),
            workspaceId = workspaceId,
            accounts = accounts,
            transactions = txs,
            budgets = budgets,
            goals = goals,
            bills = bills,
            rules = rules,
            loans = loans,
        )
        val bundleJson = json.encodeToString(bundle)
        val verified = SpendLogVerifiedPayload(
            payloadSha256 = sha256Hex(bundleJson),
            bundleJson = bundleJson,
        )
        val plaintextBytes = json.encodeToString(verified).toByteArray(Charsets.UTF_8)

        val salt = ByteArray(16).also { SecureRandom().nextBytes(it) }
        val iv = ByteArray(12).also { SecureRandom().nextBytes(it) }
        val key = deriveAesKey(passphrase, salt, 120_000)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, key, GCMParameterSpec(128, iv))
        val ciphertext = cipher.doFinal(plaintextBytes)

        val envelope = SpendLogEncryptedBackupEnvelope(
            saltB64 = Base64.encodeToString(salt, Base64.NO_WRAP),
            ivB64 = Base64.encodeToString(iv, Base64.NO_WRAP),
            ciphertextB64 = Base64.encodeToString(ciphertext, Base64.NO_WRAP),
        )
        return json.encodeToString(envelope)
    }

    fun previewEncryptedBackup(
        encryptedJson: String,
        passphrase: String,
    ): BackupPreviewSummary {
        require(passphrase.isNotEmpty()) { "Passphrase is required" }
        require(encryptedJson.length <= 10_000_000) { "Backup file exceeds 10 MB safety limit" }
        val envelope = json.decodeFromString<SpendLogEncryptedBackupEnvelope>(encryptedJson)
        require(envelope.format == "spendlog-encrypted-backup") { "Unsupported backup format" }
        require(envelope.version in 1..2) { "Unsupported backup envelope version ${envelope.version}" }
        require(envelope.cipher == "AES/GCM/NoPadding" && envelope.kdf == "PBKDF2WithHmacSHA256") {
            "Unsupported encryption parameters"
        }

        val salt = Base64.decode(envelope.saltB64, Base64.NO_WRAP)
        val iv = Base64.decode(envelope.ivB64, Base64.NO_WRAP)
        val ciphertext = Base64.decode(envelope.ciphertextB64, Base64.NO_WRAP)
        require(envelope.iterations == 120_000 && salt.size == 16 && iv.size == 12) { "Unsupported backup parameters" }
        val key = deriveAesKey(passphrase, salt, envelope.iterations)

        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128, iv))
        val plaintext = String(cipher.doFinal(ciphertext), Charsets.UTF_8)

        val verified = json.decodeFromString<SpendLogVerifiedPayload>(plaintext)
        require(sha256Hex(verified.bundleJson) == verified.payloadSha256) {
            "Backup integrity check failed"
        }
        val bundle = json.decodeFromString<SpendLogBackupBundle>(verified.bundleJson)
        validateBundleContents(bundle)

        val accountEntities = bundle.accounts.map {
            AccountEntity(it.id, "preview", bundle.workspaceId, it.type, it.label, it.currency, it.openingBalanceMinor, it.openingDate)
        }
        val txEntities = bundle.transactions.map {
            TransactionEntity(it.id, "preview", bundle.workspaceId, it.accountId, it.targetAccountId, it.kind, it.amountMinor, it.currency, it.occurredOn, it.merchant, it.categoryId, it.method, it.notes)
        }
        var expectedLiquid = 0L
        for (acc in accountEntities) {
            if (acc.type != "credit_card" && acc.type != "loan") {
                expectedLiquid += FinanceEngine.computeAccountBalance(acc.id, acc.openingBalanceMinor, txEntities)
            }
        }

        return BackupPreviewSummary(
            workspaceId = bundle.workspaceId,
            exportedAtEpochMs = bundle.exportedAtEpochMs,
            accountCount = bundle.accounts.size,
            transactionCount = bundle.transactions.size,
            budgetCount = bundle.budgets.size,
            goalCount = bundle.goals.size,
            billCount = bundle.bills.size,
            ruleCount = bundle.rules.size,
            loanCount = bundle.loans.size,
            expectedLiquidMinor = expectedLiquid,
            bundle = bundle,
        )
    }

    private fun validateBundleContents(bundle: SpendLogBackupBundle) {
        require(bundle.version in 1..2) { "Unsupported backup schema version ${bundle.version}" }
        for (ids in listOf(bundle.budgets.map { it.id }, bundle.goals.map { it.id }, bundle.bills.map { it.id },
            bundle.rules.map { it.id }, bundle.loans.map { it.id })) {
            require(ids.none { it.isBlank() } && ids.distinct().size == ids.size) { "Duplicate or empty record ID" }
        }
        val accIds = linkedSetOf<String>()
        for (acc in bundle.accounts) {
            require(acc.id.isNotBlank() && accIds.add(acc.id)) { "Duplicate or blank account ID: ${acc.id}" }
            require(acc.currency.length == 3) { "Invalid account currency: ${acc.currency}" }
            LocalDate.parse(acc.openingDate)
        }
        val txIds = linkedSetOf<String>()
        for (tx in bundle.transactions) {
            require(tx.id.isNotBlank() && txIds.add(tx.id)) { "Duplicate or blank transaction ID: ${tx.id}" }
            require(tx.accountId in accIds) { "Transaction ${tx.id} references missing account ${tx.accountId}" }
            if (tx.targetAccountId != null) {
                require(tx.targetAccountId in accIds) { "Transfer ${tx.id} references missing target account ${tx.targetAccountId}" }
            }
            if (tx.kind != "adjustment") {
                require(tx.amountMinor > 0L) { "Transaction ${tx.id} has non-positive amount" }
            }
            LocalDate.parse(tx.occurredOn)
        }
        for (bill in bundle.bills) {
            require(bill.accountId in accIds) { "Bill ${bill.id} references missing account ${bill.accountId}" }
            LocalDate.parse(bill.nextDueOn)
        }
    }

    suspend fun restoreEncryptedBackup(
        principalId: String,
        targetWorkspaceId: String,
        encryptedJson: String,
        passphrase: String,
    ): RestoreVerificationSummary {
        val preview = previewEncryptedBackup(encryptedJson, passphrase)
        val source = preview.bundle
        val target = requireNotNull(dao.getWorkspace(principalId, targetWorkspaceId)) { "Unknown destination workspace" }
        require(source.accounts.all { it.currency == target.currency }) { "Destination currency differs" }
        // Stable remapping preserves links and makes repeated imports idempotent.
        fun mapped(type: String, id: String): String {
            if (source.workspaceId == targetWorkspaceId) return id
            val key = listOf(principalId, targetWorkspaceId, source.workspaceId, type, id)
            return "restore-" + sha256Hex(json.encodeToString(key))
        }
        val bundle = source.copy(
            accounts = source.accounts.map { it.copy(id = mapped("account", it.id)) },
            transactions = source.transactions.map { tx -> tx.copy(
                id = mapped("transaction", tx.id), accountId = mapped("account", tx.accountId),
                targetAccountId = tx.targetAccountId?.let { mapped("account", it) }
            ) },
            budgets = source.budgets.map { it.copy(id = mapped("budget", it.id)) },
            goals = source.goals.map { it.copy(id = mapped("goal", it.id)) },
            bills = source.bills.map { it.copy(id = mapped("bill", it.id), accountId = mapped("account", it.accountId)) },
            rules = source.rules.map { it.copy(id = mapped("rule", it.id)) },
            loans = source.loans.map { it.copy(id = mapped("loan", it.id)) }
        )

        val accountEntities = bundle.accounts.map {
            AccountEntity(it.id, principalId, targetWorkspaceId, it.type, it.label, it.currency, it.openingBalanceMinor, it.openingDate)
        }
        val txEntities = bundle.transactions.map {
            TransactionEntity(it.id, principalId, targetWorkspaceId, it.accountId, it.targetAccountId, it.kind, it.amountMinor, it.currency, it.occurredOn, it.merchant, it.categoryId, it.method, it.notes)
        }
        val budgetEntities = bundle.budgets.map {
            BudgetEntity(it.id, principalId, targetWorkspaceId, it.cycleKey, it.cycleType, it.categoryId, it.limitMinor)
        }
        val goalEntities = bundle.goals.map {
            GoalEntity(it.id, principalId, targetWorkspaceId, it.name, 1, it.targetMinor, it.currentMinor, it.deadlineOn, false, it.protectedReserve)
        }
        val billEntities = bundle.bills.map {
            RecurringBillEntity(it.id, principalId, targetWorkspaceId, it.title, it.categoryId, it.accountId, it.amountMinor, it.currency, it.anchorDate, it.nextDueOn, it.frequency, it.paused)
        }
        val ruleEntities = bundle.rules.map {
            MerchantRuleEntity(it.id, principalId, targetWorkspaceId, it.pattern, it.categoryId, it.paymentMethod, it.autoApprove)
        }
        val loanEntities = bundle.loans.map {
            LoanEntity(it.id, principalId, targetWorkspaceId, it.name, it.kind, it.principalMinor, it.remainingMinor, it.annualRatePercent, it.tenureMonths, it.creditLimitMinor, it.dueDayOfMonth)
        }

        // Single atomic Room @Transaction
        dao.restoreWorkspaceEntities(
            accounts = accountEntities,
            transactions = txEntities,
            budgets = budgetEntities,
            goals = goalEntities,
            bills = billEntities,
            rules = ruleEntities,
            loans = loanEntities,
            expectedLiquid = preview.expectedLiquidMinor,
        )

        dao.verifyRestored(accountEntities, txEntities, budgetEntities, goalEntities, billEntities,
            ruleEntities, loanEntities, preview.expectedLiquidMinor)
        // Independent post-restore Room verification
        val verifiedAccounts = dao.getAccounts(principalId, targetWorkspaceId)
        val verifiedTxs = dao.getActiveTransactions(principalId, targetWorkspaceId)
        val verifiedBudgets = dao.observeBudgets(principalId, targetWorkspaceId).first()
        val verifiedGoals = dao.observeGoals(principalId, targetWorkspaceId).first()
        val verifiedBills = dao.observeRecurringBills(principalId, targetWorkspaceId).first()
        val verifiedRules = dao.observeMerchantRules(principalId, targetWorkspaceId).first()
        val verifiedLoans = dao.observeLoans(principalId, targetWorkspaceId).first()

        var liquidMinor = 0L
        for (acc in verifiedAccounts) {
            if (acc.type != "credit_card" && acc.type != "loan") {
                liquidMinor += FinanceEngine.computeAccountBalance(acc.id, acc.openingBalanceMinor, verifiedTxs)
            }
        }

        val accIdSet = verifiedAccounts.map { it.id }.toSet()
        val txIdSet = verifiedTxs.map { it.id }.toSet()
        require(bundle.accounts.all { it.id in accIdSet }) { "Post-restore verification failed: missing accounts" }
        require(bundle.transactions.all { it.id in txIdSet }) { "Post-restore verification failed: missing transactions" }

        return RestoreVerificationSummary(
            verifiedAccounts = verifiedAccounts.size,
            verifiedTransactions = verifiedTxs.size,
            verifiedBudgets = verifiedBudgets.size,
            verifiedGoals = verifiedGoals.size,
            verifiedBills = verifiedBills.size,
            verifiedRules = verifiedRules.size,
            verifiedLoans = verifiedLoans.size,
            verifiedLiquidMinor = liquidMinor,
        )
    }

    suspend fun clearCapturedDraftsOnly(principalId: String, workspaceId: String) {
        dao.deletePendingCaptures(principalId, workspaceId)
    }

    suspend fun exportFormulaSafeCsv(principalId: String, workspaceId: String): String {
        val txs = dao.getActiveTransactions(principalId, workspaceId)
        val sb = StringBuilder("date,merchant,amount,kind,category,method\n")
        for (tx in txs) {
            val safeMerchant = sanitizeCsvCell(tx.merchant)
            val safeCat = sanitizeCsvCell(tx.categoryId)
            val amountStr = FinanceEngine.formatMinorToDecimal(tx.amountMinor)
            sb.append("${tx.occurredOn},$safeMerchant,$amountStr,${tx.kind},$safeCat,${tx.method}\n")
        }
        return sb.toString()
    }

    fun sanitizeCsvCell(raw: String): String {
        val trimmed = raw.trim().replace("\"", "\"\"")
        val neutralized = if (trimmed.isNotEmpty() && trimmed[0] in charArrayOf('=', '+', '-', '@', '\t', '\r')) {
            "'$trimmed"
        } else {
            trimmed
        }
        return if (neutralized.contains(',') || neutralized.contains('"')) "\"$neutralized\"" else neutralized
    }

    suspend fun selectiveDeleteLocalPartition(principalId: String) {
        dao.clearPrincipalPartition(principalId)
    }

    private fun deriveAesKey(passphrase: String, salt: ByteArray, iterations: Int): SecretKeySpec {
        val spec = PBEKeySpec(passphrase.toCharArray(), salt, iterations, 256)
        val bytes = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).encoded
        return SecretKeySpec(bytes, "AES")
    }

    private fun sha256Hex(input: String): String {
        val digest = MessageDigest.getInstance("SHA-256").digest(input.toByteArray(Charsets.UTF_8))
        return digest.joinToString("") { "%02x".format(it) }
    }
}
