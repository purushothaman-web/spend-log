package com.purushothaman.spendlog.core.database

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import androidx.room.Transaction
import kotlinx.coroutines.flow.Flow

@Dao
interface SpendLogDao {
    @Query("SELECT * FROM workspaces WHERE principalId = :principalId")
    fun observeWorkspaces(principalId: String): Flow<List<WorkspaceEntity>>

    @Query("SELECT * FROM workspaces WHERE principalId = :principalId AND id = :workspaceId LIMIT 1")
    suspend fun getWorkspace(principalId: String, workspaceId: String): WorkspaceEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertWorkspace(workspace: WorkspaceEntity)

    @Query("SELECT * FROM accounts WHERE principalId = :principalId AND workspaceId = :workspaceId AND archivedAtEpochMs IS NULL")
    fun observeActiveAccounts(principalId: String, workspaceId: String): Flow<List<AccountEntity>>

    @Query("SELECT * FROM accounts WHERE principalId = :principalId AND workspaceId = :workspaceId")
    suspend fun getAccounts(principalId: String, workspaceId: String): List<AccountEntity>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertAccounts(accounts: List<AccountEntity>)

    @Query("SELECT * FROM transactions WHERE principalId = :principalId AND workspaceId = :workspaceId AND deletedAtEpochMs IS NULL ORDER BY occurredOn DESC, id DESC")
    fun observeTransactions(principalId: String, workspaceId: String): Flow<List<TransactionEntity>>

    @Query("SELECT * FROM transactions WHERE principalId = :principalId AND workspaceId = :workspaceId AND deletedAtEpochMs IS NOT NULL ORDER BY deletedAtEpochMs DESC")
    fun observeDeletedTransactions(principalId: String, workspaceId: String): Flow<List<TransactionEntity>>

    @Query("SELECT * FROM transactions WHERE principalId = :principalId AND id = :id LIMIT 1")
    suspend fun getTransactionById(principalId: String, id: String): TransactionEntity?

    @Query("SELECT * FROM accounts WHERE principalId = :principalId AND id = :id LIMIT 1")
    suspend fun getAccountById(principalId: String, id: String): AccountEntity?

    @Query("SELECT * FROM transactions WHERE principalId = :principalId AND workspaceId = :workspaceId AND deletedAtEpochMs IS NULL")
    suspend fun getActiveTransactions(principalId: String, workspaceId: String): List<TransactionEntity>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertTransactions(transactions: List<TransactionEntity>)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertBudgets(budgets: List<BudgetEntity>)

    @Query("SELECT * FROM budgets WHERE principalId = :principalId AND workspaceId = :workspaceId")
    fun observeBudgets(principalId: String, workspaceId: String): Flow<List<BudgetEntity>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertGoals(goals: List<GoalEntity>)

    @Query("SELECT * FROM goals WHERE principalId = :principalId AND workspaceId = :workspaceId ORDER BY priority ASC")
    fun observeGoals(principalId: String, workspaceId: String): Flow<List<GoalEntity>>

    @Query("SELECT * FROM goals WHERE principalId = :principalId AND id = :goalId LIMIT 1")
    suspend fun getGoalById(principalId: String, goalId: String): GoalEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertRecurringBills(bills: List<RecurringBillEntity>)

    @Query("SELECT * FROM recurring_bills WHERE principalId = :principalId AND workspaceId = :workspaceId ORDER BY nextDueOn ASC")
    fun observeRecurringBills(principalId: String, workspaceId: String): Flow<List<RecurringBillEntity>>

    @Query("SELECT * FROM recurring_bills WHERE principalId = :principalId AND id = :billId LIMIT 1")
    suspend fun getRecurringBillById(principalId: String, billId: String): RecurringBillEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertSplitCounterparties(items: List<SplitCounterpartyEntity>)

    @Query("SELECT * FROM split_counterparties WHERE principalId = :principalId AND workspaceId = :workspaceId ORDER BY updatedAtEpochMs DESC")
    fun observeSplitCounterparties(principalId: String, workspaceId: String): Flow<List<SplitCounterpartyEntity>>

    @Query("SELECT * FROM split_counterparties WHERE principalId = :principalId AND id = :id LIMIT 1")
    suspend fun getSplitCounterpartyById(principalId: String, id: String): SplitCounterpartyEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertLoans(loans: List<LoanEntity>)

    @Query("SELECT * FROM loans WHERE principalId = :principalId AND workspaceId = :workspaceId")
    fun observeLoans(principalId: String, workspaceId: String): Flow<List<LoanEntity>>

    @Query("SELECT * FROM loans WHERE principalId = :principalId AND id = :id LIMIT 1")
    suspend fun getLoanById(principalId: String, id: String): LoanEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertChallenges(challenges: List<ChallengeEntity>)

    @Query("SELECT * FROM challenges WHERE principalId = :principalId AND workspaceId = :workspaceId")
    fun observeChallenges(principalId: String, workspaceId: String): Flow<List<ChallengeEntity>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertMerchantRules(rules: List<MerchantRuleEntity>)

    @Query("SELECT * FROM merchant_rules WHERE principalId = :principalId AND workspaceId = :workspaceId ORDER BY hitCount DESC")
    fun observeMerchantRules(principalId: String, workspaceId: String): Flow<List<MerchantRuleEntity>>

    @Query("SELECT * FROM merchant_rules WHERE principalId = :principalId AND workspaceId = :workspaceId")
    suspend fun getMerchantRules(principalId: String, workspaceId: String): List<MerchantRuleEntity>

    @Query("DELETE FROM merchant_rules WHERE principalId = :principalId AND id = :ruleId")
    suspend fun deleteMerchantRule(principalId: String, ruleId: String)

    @Insert(onConflict = OnConflictStrategy.IGNORE)
    suspend fun insertCapturedEventIgnore(event: CapturedEventEntity): Long

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertCapturedEvent(event: CapturedEventEntity)

    @Query("SELECT * FROM captured_events WHERE principalId = :principalId AND workspaceId = :workspaceId AND status = 'PENDING_REVIEW' ORDER BY capturedAtEpochMs DESC")
    fun observePendingCaptures(principalId: String, workspaceId: String): Flow<List<CapturedEventEntity>>

    @Query("SELECT COUNT(*) FROM captured_events WHERE principalId = :principalId AND workspaceId = :workspaceId AND status = 'PENDING_REVIEW'")
    suspend fun getPendingCaptureCount(principalId: String, workspaceId: String): Int

    @Query("SELECT * FROM captured_events WHERE principalId = :principalId AND id = :eventId LIMIT 1")
    suspend fun getCapturedEventById(principalId: String, eventId: String): CapturedEventEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertImportBatch(batch: ImportBatchEntity)

    @Query("SELECT * FROM import_batches WHERE principalId = :principalId AND workspaceId = :workspaceId ORDER BY createdAtEpochMs DESC")
    fun observeImportBatches(principalId: String, workspaceId: String): Flow<List<ImportBatchEntity>>

    @Query("SELECT * FROM import_batches WHERE principalId = :principalId AND id = :batchId LIMIT 1")
    suspend fun getImportBatchById(principalId: String, batchId: String): ImportBatchEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun enqueueOutbox(op: PendingOutboxEntity)

    @Query("SELECT * FROM pending_outbox WHERE principalId = :principalId AND workspaceId = :workspaceId AND status IN ('PENDING', 'FAILED') ORDER BY createdAtEpochMs ASC")
    suspend fun getReadyOutbox(principalId: String, workspaceId: String): List<PendingOutboxEntity>

    @Query("SELECT COUNT(*) FROM pending_outbox WHERE principalId = :principalId AND workspaceId = :workspaceId AND status != 'ACKED'")
    fun observePendingCount(principalId: String, workspaceId: String): Flow<Int>

    @Query("DELETE FROM pending_outbox WHERE principalId = :principalId AND operationId = :operationId")
    suspend fun deleteOutboxOp(principalId: String, operationId: String)

    @Query("SELECT * FROM sync_cursors WHERE principalId = :principalId AND workspaceId = :workspaceId LIMIT 1")
    suspend fun getSyncCursor(principalId: String, workspaceId: String): SyncCursorEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertSyncCursor(cursor: SyncCursorEntity)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertIdMapping(mapping: EntityIdMappingEntity)

    @Query("SELECT serverId FROM entity_id_mappings WHERE principalId = :principalId AND entityType = :entityType AND localId = :localId LIMIT 1")
    suspend fun getServerId(principalId: String, entityType: String, localId: String): String?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertConflict(conflict: ConflictEntity)

    @Query("SELECT * FROM sync_conflicts WHERE principalId = :principalId AND workspaceId = :workspaceId")
    fun observeConflicts(principalId: String, workspaceId: String): Flow<List<ConflictEntity>>

    @Query("DELETE FROM sync_conflicts WHERE principalId = :principalId AND id = :conflictId")
    suspend fun deleteConflict(principalId: String, conflictId: String)

    @Transaction
    suspend fun insertTransactionAndOutbox(
        transaction: TransactionEntity,
        outbox: PendingOutboxEntity?,
    ) {
        upsertTransactions(listOf(transaction))
        if (outbox != null) {
            enqueueOutbox(outbox)
        }
    }

    @Query("SELECT localId FROM entity_id_mappings WHERE principalId = :principal AND entityType = :type AND serverId = :server LIMIT 1")
    suspend fun localIdFor(principal: String, type: String, server: String): String?

    @Query("DELETE FROM captured_events WHERE principalId = :principal AND workspaceId = :workspace AND status = 'PENDING_REVIEW'")
    suspend fun deletePendingCaptures(principal: String, workspace: String)

    @Transaction
    suspend fun insertBatch(rows: List<TransactionEntity>, commands: List<PendingOutboxEntity>) {
        upsertTransactions(rows)
        commands.forEach { enqueueOutbox(it) }
    }

    @Insert(onConflict = OnConflictStrategy.IGNORE)
    suspend fun restoreAccount(rows: List<AccountEntity>)

    @Query("SELECT * FROM accounts WHERE id = :id")
    suspend fun checkAccount(id: String): AccountEntity?

    @Insert(onConflict = OnConflictStrategy.IGNORE)
    suspend fun restoreTransaction(rows: List<TransactionEntity>)

    @Query("SELECT * FROM transactions WHERE id = :id")
    suspend fun checkTransaction(id: String): TransactionEntity?

    @Insert(onConflict = OnConflictStrategy.IGNORE)
    suspend fun restoreBudget(rows: List<BudgetEntity>)

    @Query("SELECT * FROM budgets WHERE id = :id")
    suspend fun checkBudget(id: String): BudgetEntity?

    @Insert(onConflict = OnConflictStrategy.IGNORE)
    suspend fun restoreGoal(rows: List<GoalEntity>)

    @Query("SELECT * FROM goals WHERE id = :id")
    suspend fun checkGoal(id: String): GoalEntity?

    @Insert(onConflict = OnConflictStrategy.IGNORE)
    suspend fun restoreRecurringBill(rows: List<RecurringBillEntity>)

    @Query("SELECT * FROM recurring_bills WHERE id = :id")
    suspend fun checkRecurringBill(id: String): RecurringBillEntity?

    @Insert(onConflict = OnConflictStrategy.IGNORE)
    suspend fun restoreMerchantRule(rows: List<MerchantRuleEntity>)

    @Query("SELECT * FROM merchant_rules WHERE id = :id")
    suspend fun checkMerchantRule(id: String): MerchantRuleEntity?

    @Insert(onConflict = OnConflictStrategy.IGNORE)
    suspend fun restoreLoan(rows: List<LoanEntity>)

    @Query("SELECT * FROM loans WHERE id = :id")
    suspend fun checkLoan(id: String): LoanEntity?

    @Transaction
    suspend fun restoreWorkspaceEntities(
        accounts: List<AccountEntity>,
        transactions: List<TransactionEntity>,
        budgets: List<BudgetEntity>,
        goals: List<GoalEntity>,
        bills: List<RecurringBillEntity>,
        rules: List<MerchantRuleEntity>,
        loans: List<LoanEntity>,
        expectedLiquid: Long,
    ) {
        restoreAccount(accounts)
        restoreTransaction(transactions)
        restoreBudget(budgets)
        restoreGoal(goals)
        restoreRecurringBill(bills)
        restoreMerchantRule(rules)
        restoreLoan(loans)
        verifyRestored(accounts, transactions, budgets, goals, bills, rules, loans, expectedLiquid)
    }

    suspend fun verifyRestored(
        accounts: List<AccountEntity>,
        transactions: List<TransactionEntity>,
        budgets: List<BudgetEntity>,
        goals: List<GoalEntity>,
        bills: List<RecurringBillEntity>,
        rules: List<MerchantRuleEntity>,
        loans: List<LoanEntity>,
        expectedLiquid: Long,
    ) {
        for (row in accounts) check(checkAccount(row.id) == row) { "Conflicting accounts record. Existing data was preserved." }
        for (row in transactions) check(checkTransaction(row.id) == row) { "Conflicting transactions record. Existing data was preserved." }
        for (row in budgets) check(checkBudget(row.id) == row) { "Conflicting budgets record. Existing data was preserved." }
        for (row in goals) check(checkGoal(row.id) == row) { "Conflicting goals record. Existing data was preserved." }
        for (row in bills) check(checkRecurringBill(row.id) == row) { "Conflicting bills record. Existing data was preserved." }
        for (row in rules) check(checkMerchantRule(row.id) == row) { "Conflicting rules record. Existing data was preserved." }
        for (row in loans) check(checkLoan(row.id) == row) { "Conflicting loans record. Existing data was preserved." }
        val loaded = transactions.map { checkNotNull(checkTransaction(it.id)) }
        val total = accounts.filterNot { it.type in setOf("credit_card", "loan") }.fold(0L) { sum, acc ->
            Math.addExact(sum, com.purushothaman.spendlog.core.finance.FinanceEngine.computeAccountBalance(
                acc.id, acc.openingBalanceMinor, loaded
            ))
        }
        check(total == expectedLiquid) { "Restored balance mismatch" }
    }

    @Transaction
    suspend fun clearPrincipalPartition(principalId: String) {
        deleteWorkspacesForPrincipal(principalId)
        deleteAccountsForPrincipal(principalId)
        deleteTransactionsForPrincipal(principalId)
        deleteBudgetsForPrincipal(principalId)
        deleteGoalsForPrincipal(principalId)
        deleteOutboxForPrincipal(principalId)
        deleteCursorsForPrincipal(principalId)
        deleteMappingsForPrincipal(principalId)
        deleteConflictsForPrincipal(principalId)
        deleteRecurringBillsForPrincipal(principalId)
        deleteSplitCounterpartiesForPrincipal(principalId)
        deleteLoansForPrincipal(principalId)
        deleteChallengesForPrincipal(principalId)
        deleteMerchantRulesForPrincipal(principalId)
        deleteCapturedEventsForPrincipal(principalId)
        deleteImportBatchesForPrincipal(principalId)
    }

    @Query("DELETE FROM merchant_rules WHERE principalId = :principalId")
    suspend fun deleteMerchantRulesForPrincipal(principalId: String)

    @Query("DELETE FROM captured_events WHERE principalId = :principalId")
    suspend fun deleteCapturedEventsForPrincipal(principalId: String)

    @Query("DELETE FROM import_batches WHERE principalId = :principalId")
    suspend fun deleteImportBatchesForPrincipal(principalId: String)

    @Query("DELETE FROM recurring_bills WHERE principalId = :principalId")
    suspend fun deleteRecurringBillsForPrincipal(principalId: String)

    @Query("DELETE FROM split_counterparties WHERE principalId = :principalId")
    suspend fun deleteSplitCounterpartiesForPrincipal(principalId: String)

    @Query("DELETE FROM loans WHERE principalId = :principalId")
    suspend fun deleteLoansForPrincipal(principalId: String)

    @Query("DELETE FROM challenges WHERE principalId = :principalId")
    suspend fun deleteChallengesForPrincipal(principalId: String)

    @Query("DELETE FROM workspaces WHERE principalId = :principalId")
    suspend fun deleteWorkspacesForPrincipal(principalId: String)

    @Query("DELETE FROM accounts WHERE principalId = :principalId")
    suspend fun deleteAccountsForPrincipal(principalId: String)

    @Query("DELETE FROM transactions WHERE principalId = :principalId")
    suspend fun deleteTransactionsForPrincipal(principalId: String)

    @Query("DELETE FROM budgets WHERE principalId = :principalId")
    suspend fun deleteBudgetsForPrincipal(principalId: String)

    @Query("DELETE FROM goals WHERE principalId = :principalId")
    suspend fun deleteGoalsForPrincipal(principalId: String)

    @Query("DELETE FROM pending_outbox WHERE principalId = :principalId")
    suspend fun deleteOutboxForPrincipal(principalId: String)

    @Query("DELETE FROM sync_cursors WHERE principalId = :principalId")
    suspend fun deleteCursorsForPrincipal(principalId: String)

    @Query("DELETE FROM entity_id_mappings WHERE principalId = :principalId")
    suspend fun deleteMappingsForPrincipal(principalId: String)

    @Query("DELETE FROM sync_conflicts WHERE principalId = :principalId")
    suspend fun deleteConflictsForPrincipal(principalId: String)
}
