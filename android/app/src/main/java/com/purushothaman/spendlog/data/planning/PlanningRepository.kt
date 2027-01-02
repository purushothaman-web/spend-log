package com.purushothaman.spendlog.data.planning

import android.content.Context
import com.purushothaman.spendlog.core.database.BudgetEntity
import com.purushothaman.spendlog.core.database.ChallengeEntity
import com.purushothaman.spendlog.core.database.GoalEntity
import com.purushothaman.spendlog.core.database.LoanEntity
import com.purushothaman.spendlog.core.database.PendingOutboxEntity
import com.purushothaman.spendlog.core.database.RecurringBillEntity
import com.purushothaman.spendlog.core.database.SpendLogDao
import com.purushothaman.spendlog.core.database.SplitCounterpartyEntity
import com.purushothaman.spendlog.core.database.TransactionEntity
import com.purushothaman.spendlog.core.finance.AllowanceResult
import com.purushothaman.spendlog.core.finance.FinanceEngine
import com.purushothaman.spendlog.core.finance.WhatIfResult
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
import java.time.YearMonth
import java.util.UUID
import javax.inject.Inject
import javax.inject.Singleton

data class BudgetWithSpend(
    val budget: BudgetEntity,
    val spentMinor: Long,
    val remainingMinor: Long,
    val overspent: Boolean,
)

data class PlanOverviewState(
    val cycleKey: String,
    val allowance: AllowanceResult,
    val liquidMinor: Long,
    val upcomingBillsMinor: Long,
    val protectedReserveMinor: Long,
    val daysRemaining: Int,
    val totalBudgetMinor: Long,
    val totalBudgetSpentMinor: Long,
)

data class ForecastState(
    val currentLiquidMinor: Long,
    val projected30DayCloseMinor: Long,
    val scenarioCloseMinor: Long,
    val minimumProjectedMinor: Long,
    val recurringDue30DaysMinor: Long,
)

data class NetWorthState(
    val assetsMinor: Long,
    val liabilitiesMinor: Long,
    val netWorthMinor: Long,
    val receivablesMinor: Long,
)

@Singleton
class PlanningRepository private constructor(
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

    fun currentCycleKey(): String = YearMonth.now().toString()

    fun observePlanOverview(principalId: String, workspaceId: String): Flow<PlanOverviewState> {
        val cycleKey = currentCycleKey()
        return combine(
            dao.observeActiveAccounts(principalId, workspaceId),
            dao.observeTransactions(principalId, workspaceId),
            dao.observeBudgets(principalId, workspaceId),
            dao.observeGoals(principalId, workspaceId),
            dao.observeRecurringBills(principalId, workspaceId),
        ) { accounts, txs, budgets, goals, bills ->
            var liquidMinor = 0L
            for (acc in accounts) {
                if (acc.type != "credit_card" && acc.type != "loan") {
                    liquidMinor += FinanceEngine.computeAccountBalance(acc.id, acc.openingBalanceMinor, txs)
                }
            }
            val protectedReserve = goals.filter { it.protectedReserve }.sumOf { it.currentMinor }
            val upcomingBills = bills.filter { !it.paused }.sumOf { it.amountMinor }
            val today = LocalDate.now()
            val daysLeft = (today.lengthOfMonth() - today.dayOfMonth + 1).coerceAtLeast(1)
            val allowance = FinanceEngine.computeAllowance(
                liquidMinor = liquidMinor,
                dueMinor = upcomingBills,
                reserveMinor = protectedReserve,
                days = daysLeft,
            )
            val cycleBudgets = budgets.filter { it.cycleKey == cycleKey }
            val totalBudgetMinor = cycleBudgets.sumOf { it.limitMinor + it.rolloverMinor }
            val cycleTxs = txs.filter { it.occurredOn.startsWith(cycleKey) && (it.kind == "expense" || it.kind == "split") }
            val totalBudgetSpent = cycleBudgets.sumOf { b ->
                cycleTxs.filter { it.categoryId == b.categoryId }.sumOf { it.amountMinor }
            }
            PlanOverviewState(
                cycleKey = cycleKey,
                allowance = allowance,
                liquidMinor = liquidMinor,
                upcomingBillsMinor = upcomingBills,
                protectedReserveMinor = protectedReserve,
                daysRemaining = daysLeft,
                totalBudgetMinor = totalBudgetMinor,
                totalBudgetSpentMinor = totalBudgetSpent,
            )
        }
    }

    fun observeBudgetsWithSpend(
        principalId: String,
        workspaceId: String,
        cycleKey: String = currentCycleKey(),
    ): Flow<List<BudgetWithSpend>> {
        return combine(
            dao.observeBudgets(principalId, workspaceId),
            dao.observeTransactions(principalId, workspaceId),
        ) { budgets, txs ->
            val cycleTxs = txs.filter {
                it.occurredOn.startsWith(cycleKey) && (it.kind == "expense" || it.kind == "split")
            }
            budgets.filter { it.cycleKey == cycleKey }.map { b ->
                val spent = cycleTxs.filter { it.categoryId == b.categoryId }.sumOf { it.amountMinor }
                val cap = b.limitMinor + b.rolloverMinor
                BudgetWithSpend(
                    budget = b,
                    spentMinor = spent,
                    remainingMinor = (cap - spent).coerceAtLeast(0L),
                    overspent = spent > cap,
                )
            }
        }
    }

    suspend fun upsertBudget(
        principalId: String,
        workspaceId: String,
        categoryId: String,
        limitMinor: Long,
        rolloverEnabled: Boolean = false,
        cycleKey: String = currentCycleKey(),
    ): BudgetEntity {
        require(limitMinor > 0L) { "Budget limit must be positive" }
        val budget = BudgetEntity(
            id = "bgt-${cycleKey}-${categoryId.lowercase()}",
            principalId = principalId,
            workspaceId = workspaceId,
            cycleKey = cycleKey,
            cycleType = "calendar_month",
            categoryId = categoryId,
            limitMinor = limitMinor,
            rolloverEnabled = rolloverEnabled,
            rolloverMinor = 0L,
            revision = 1,
        )
        dao.upsertBudgets(listOf(budget))
        if (isCloud(principalId)) {
            val payload = buildJsonObject {
                put("cycleKey", budget.cycleKey)
                put("categoryId", budget.categoryId)
                put("limitMinor", budget.limitMinor.toString())
                put("rolloverEnabled", budget.rolloverEnabled)
            }
            dao.enqueueOutbox(
                PendingOutboxEntity(
                    operationId = "op-${UUID.randomUUID()}",
                    principalId = principalId,
                    workspaceId = workspaceId,
                    entityId = budget.id,
                    kind = "budget.upsert",
                    baseRevision = 0,
                    payloadJson = Json.encodeToString(payload),
                    createdAtEpochMs = System.currentTimeMillis(),
                )
            )
            appContext?.let { SyncWorker.enqueue(it, principalId, workspaceId) }
        }
        return budget
    }

    fun observeGoals(principalId: String, workspaceId: String): Flow<List<GoalEntity>> =
        dao.observeGoals(principalId, workspaceId)

    suspend fun createGoal(
        principalId: String,
        workspaceId: String,
        name: String,
        targetMinor: Long,
        initialMinor: Long = 0L,
        deadlineOn: String = LocalDate.now().plusMonths(6).toString(),
        protectedReserve: Boolean = true,
    ): GoalEntity {
        require(name.isNotBlank()) { "Goal name is required" }
        require(targetMinor > 0L) { "Target must be positive" }
        val goal = GoalEntity(
            id = "goal-${UUID.randomUUID()}",
            principalId = principalId,
            workspaceId = workspaceId,
            name = name.trim(),
            priority = 1,
            targetMinor = targetMinor,
            currentMinor = initialMinor.coerceAtLeast(0L),
            deadlineOn = deadlineOn,
            isEmergencyFund = false,
            protectedReserve = protectedReserve,
            revision = 1,
        )
        dao.upsertGoals(listOf(goal))
        enqueueGoalOutbox(goal)
        return goal
    }

    suspend fun contributeGoal(principalId: String, goalId: String, deltaMinor: Long) {
        val goal = dao.getGoalById(principalId, goalId) ?: return
        val updated = goal.copy(
            currentMinor = (goal.currentMinor + deltaMinor).coerceAtLeast(0L),
            revision = goal.revision + 1,
        )
        dao.upsertGoals(listOf(updated))
        enqueueGoalOutbox(updated)
    }

    suspend fun toggleGoalProtected(principalId: String, goalId: String) {
        val goal = dao.getGoalById(principalId, goalId) ?: return
        val updated = goal.copy(
            protectedReserve = !goal.protectedReserve,
            revision = goal.revision + 1,
        )
        dao.upsertGoals(listOf(updated))
        enqueueGoalOutbox(updated)
    }

    private suspend fun enqueueGoalOutbox(goal: GoalEntity) {
        if (!isCloud(goal.principalId)) return
        val payload = buildJsonObject {
            put("name", goal.name)
            put("targetMinor", goal.targetMinor.toString())
            put("currentMinor", goal.currentMinor.toString())
            put("deadlineOn", goal.deadlineOn)
            put("protectedReserve", goal.protectedReserve)
        }
        dao.enqueueOutbox(
            PendingOutboxEntity(
                operationId = "op-${UUID.randomUUID()}",
                principalId = goal.principalId,
                workspaceId = goal.workspaceId,
                entityId = goal.id,
                kind = "goal.upsert",
                baseRevision = goal.revision - 1,
                payloadJson = Json.encodeToString(payload),
                createdAtEpochMs = System.currentTimeMillis(),
            )
        )
        appContext?.let { SyncWorker.enqueue(it, goal.principalId, goal.workspaceId) }
    }

    fun observeRecurringBills(principalId: String, workspaceId: String): Flow<List<RecurringBillEntity>> =
        dao.observeRecurringBills(principalId, workspaceId)

    suspend fun createRecurringBill(
        principalId: String,
        workspaceId: String,
        title: String,
        categoryId: String,
        accountId: String,
        amountMinor: Long,
        currency: String,
        anchorDate: String,
        frequency: String = "monthly",
    ): RecurringBillEntity {
        require(title.isNotBlank()) { "Bill title is required" }
        require(amountMinor > 0L) { "Amount must be positive" }
        val bill = RecurringBillEntity(
            id = "bill-${UUID.randomUUID()}",
            principalId = principalId,
            workspaceId = workspaceId,
            title = title.trim(),
            categoryId = categoryId,
            accountId = accountId,
            amountMinor = amountMinor,
            currency = currency,
            anchorDate = anchorDate,
            nextDueOn = anchorDate,
            frequency = frequency,
            paused = false,
            revision = 1,
        )
        dao.upsertRecurringBills(listOf(bill))
        return bill
    }

    suspend fun toggleRecurringPaused(principalId: String, billId: String) {
        val bill = dao.getRecurringBillById(principalId, billId) ?: return
        dao.upsertRecurringBills(listOf(bill.copy(paused = !bill.paused, revision = bill.revision + 1)))
    }

    suspend fun markRecurringPaid(principalId: String, billId: String) {
        val bill = dao.getRecurringBillById(principalId, billId) ?: return
        val tx = TransactionEntity(
            id = "tx-${UUID.randomUUID()}",
            principalId = principalId,
            workspaceId = bill.workspaceId,
            accountId = bill.accountId,
            kind = "expense",
            amountMinor = bill.amountMinor,
            currency = bill.currency,
            occurredOn = bill.nextDueOn,
            merchant = bill.title,
            categoryId = bill.categoryId,
            method = "upi",
            notes = "Recurring bill payment",
            revision = 1,
            syncState = if (isCloud(principalId)) "PENDING_SYNC" else "LOCAL_ONLY",
        )
        dao.insertTransactionAndOutbox(tx, null)
        val nextDue = when (bill.frequency) {
            "weekly" -> LocalDate.parse(bill.nextDueOn).plusWeeks(1).toString()
            "yearly" -> LocalDate.parse(bill.nextDueOn).plusYears(1).toString()
            else -> FinanceEngine.monthlyOccurrenceFromAnchor(bill.nextDueOn, 1)
        }
        dao.upsertRecurringBills(listOf(bill.copy(nextDueOn = nextDue, revision = bill.revision + 1)))
    }

    fun observeChallenges(principalId: String, workspaceId: String): Flow<List<ChallengeEntity>> =
        dao.observeChallenges(principalId, workspaceId)

    suspend fun createChallenge(
        principalId: String,
        workspaceId: String,
        title: String,
        categoryId: String,
        targetDays: Int,
        dailyCapMinor: Long,
    ): ChallengeEntity {
        val item = ChallengeEntity(
            id = "chl-${UUID.randomUUID()}",
            principalId = principalId,
            workspaceId = workspaceId,
            title = title.trim(),
            categoryId = categoryId,
            targetDays = targetDays.coerceAtLeast(1),
            completedDays = 0,
            dailyCapMinor = dailyCapMinor,
            active = true,
            lastCheckedOn = "",
        )
        dao.upsertChallenges(listOf(item))
        return item
    }

    suspend fun checkInChallenge(principalId: String, challenge: ChallengeEntity) {
        val today = LocalDate.now().toString()
        if (challenge.lastCheckedOn == today || challenge.completedDays >= challenge.targetDays) return
        val updated = challenge.copy(
            completedDays = (challenge.completedDays + 1).coerceAtMost(challenge.targetDays),
            lastCheckedOn = today,
        )
        dao.upsertChallenges(listOf(updated))
    }

    fun observeSplitCounterparties(principalId: String, workspaceId: String): Flow<List<SplitCounterpartyEntity>> =
        dao.observeSplitCounterparties(principalId, workspaceId)

    suspend fun recordEqualSplit(
        principalId: String,
        workspaceId: String,
        accountId: String,
        counterpartyName: String,
        merchant: String,
        totalAmountMinor: Long,
        participants: Int,
        currency: String = "INR",
    ): SplitCounterpartyEntity {
        val split = FinanceEngine.computeEqualSplit(totalAmountMinor, participants)
        val tx = TransactionEntity(
            id = "tx-${UUID.randomUUID()}",
            principalId = principalId,
            workspaceId = workspaceId,
            accountId = accountId,
            kind = "split",
            amountMinor = totalAmountMinor,
            currency = currency,
            occurredOn = LocalDate.now().toString(),
            merchant = merchant.trim(),
            categoryId = "split",
            method = "upi",
            notes = "Split with ${counterpartyName.trim()} ($participants ways)",
            revision = 1,
            syncState = if (isCloud(principalId)) "PENDING_SYNC" else "LOCAL_ONLY",
        )
        dao.insertTransactionAndOutbox(tx, null)
        val cp = SplitCounterpartyEntity(
            id = "cp-${UUID.randomUUID()}",
            principalId = principalId,
            workspaceId = workspaceId,
            name = counterpartyName.trim(),
            note = merchant.trim(),
            netBalanceMinor = split.receivableMinor,
            updatedAtEpochMs = System.currentTimeMillis(),
            revision = 1,
        )
        dao.upsertSplitCounterparties(listOf(cp))
        return cp
    }

    suspend fun settleSplitCounterparty(
        principalId: String,
        workspaceId: String,
        accountId: String,
        counterpartyId: String,
        currency: String = "INR",
    ) {
        val cp = dao.getSplitCounterpartyById(principalId, counterpartyId) ?: return
        if (cp.netBalanceMinor == 0L) return
        val tx = TransactionEntity(
            id = "tx-${UUID.randomUUID()}",
            principalId = principalId,
            workspaceId = workspaceId,
            accountId = accountId,
            kind = if (cp.netBalanceMinor > 0L) "reimbursement" else "repayment",
            amountMinor = kotlin.math.abs(cp.netBalanceMinor),
            currency = currency,
            occurredOn = LocalDate.now().toString(),
            merchant = "Settlement: ${cp.name}",
            categoryId = "split",
            method = "upi",
            notes = "Settled balance with ${cp.name}",
            revision = 1,
            syncState = if (isCloud(principalId)) "PENDING_SYNC" else "LOCAL_ONLY",
        )
        dao.insertTransactionAndOutbox(tx, null)
        dao.upsertSplitCounterparties(
            listOf(cp.copy(netBalanceMinor = 0L, updatedAtEpochMs = System.currentTimeMillis(), revision = cp.revision + 1))
        )
    }

    fun observeLoans(principalId: String, workspaceId: String): Flow<List<LoanEntity>> =
        dao.observeLoans(principalId, workspaceId)

    suspend fun createLoanOrCard(
        principalId: String,
        workspaceId: String,
        name: String,
        kind: String,
        principalMinor: Long,
        annualRatePercent: Double,
        tenureMonths: Int,
        creditLimitMinor: Long = 0L,
        dueDayOfMonth: Int = 5,
    ): LoanEntity {
        val loan = LoanEntity(
            id = "loan-${UUID.randomUUID()}",
            principalId = principalId,
            workspaceId = workspaceId,
            name = name.trim(),
            kind = kind,
            principalMinor = principalMinor,
            remainingMinor = principalMinor,
            annualRatePercent = annualRatePercent,
            tenureMonths = tenureMonths.coerceAtLeast(1),
            creditLimitMinor = creditLimitMinor,
            dueDayOfMonth = dueDayOfMonth.coerceIn(1, 28),
            revision = 1,
        )
        dao.upsertLoans(listOf(loan))
        return loan
    }

    suspend fun recordLoanPayment(
        principalId: String,
        workspaceId: String,
        accountId: String,
        loanId: String,
        paymentMinor: Long,
        currency: String = "INR",
    ) {
        val loan = dao.getLoanById(principalId, loanId) ?: return
        require(paymentMinor > 0L) { "Payment must be positive" }
        val tx = TransactionEntity(
            id = "tx-${UUID.randomUUID()}",
            principalId = principalId,
            workspaceId = workspaceId,
            accountId = accountId,
            kind = "repayment",
            amountMinor = paymentMinor,
            currency = currency,
            occurredOn = LocalDate.now().toString(),
            merchant = "Payment: ${loan.name}",
            categoryId = "debt",
            method = "bank",
            notes = "Loan/Card payment",
            revision = 1,
            syncState = if (isCloud(principalId)) "PENDING_SYNC" else "LOCAL_ONLY",
        )
        dao.insertTransactionAndOutbox(tx, null)
        val updated = loan.copy(
            remainingMinor = (loan.remainingMinor - paymentMinor).coerceAtLeast(0L),
            revision = loan.revision + 1,
        )
        dao.upsertLoans(listOf(updated))
    }

    fun computeWhatIfForecast(
        liquidMinor: Long,
        bills: List<RecurringBillEntity>,
        extraPurchaseMinor: Long,
        afterBillIndex: Int = 0,
    ): WhatIfResult {
        val flows = bills.filter { !it.paused }.map { -it.amountMinor }
        return FinanceEngine.simulateWhatIf(
            openingMinor = liquidMinor,
            datedFlowsMinor = if (flows.isEmpty()) listOf(0L) else flows,
            extraAfterIndex = afterBillIndex.coerceIn(0, (flows.size - 1).coerceAtLeast(0)),
            purchaseMinor = extraPurchaseMinor.coerceAtLeast(0L),
        )
    }

    fun observeForecast(
        principalId: String,
        workspaceId: String,
        extraPurchaseMinor: Long = 0L,
    ): Flow<ForecastState> {
        return combine(
            dao.observeActiveAccounts(principalId, workspaceId),
            dao.observeTransactions(principalId, workspaceId),
            dao.observeRecurringBills(principalId, workspaceId),
        ) { accounts, txs, bills ->
            var liquidMinor = 0L
            for (acc in accounts) {
                if (acc.type != "credit_card" && acc.type != "loan") {
                    liquidMinor += FinanceEngine.computeAccountBalance(acc.id, acc.openingBalanceMinor, txs)
                }
            }
            val activeBills = bills.filter { !it.paused }
            val due30 = activeBills.sumOf { it.amountMinor }
            val sim = computeWhatIfForecast(liquidMinor, activeBills, extraPurchaseMinor)
            ForecastState(
                currentLiquidMinor = liquidMinor,
                projected30DayCloseMinor = sim.baselineCloseMinor,
                scenarioCloseMinor = sim.scenarioCloseMinor,
                minimumProjectedMinor = sim.minimumMinor,
                recurringDue30DaysMinor = due30,
            )
        }
    }

    fun observeNetWorth(principalId: String, workspaceId: String): Flow<NetWorthState> {
        return combine(
            dao.observeActiveAccounts(principalId, workspaceId),
            dao.observeTransactions(principalId, workspaceId),
            dao.observeLoans(principalId, workspaceId),
            dao.observeSplitCounterparties(principalId, workspaceId),
        ) { accounts, txs, loans, splits ->
            var assets = 0L
            var liabilities = loans.sumOf { it.remainingMinor }
            for (acc in accounts) {
                val bal = FinanceEngine.computeAccountBalance(acc.id, acc.openingBalanceMinor, txs)
                if (acc.type == "credit_card" || acc.type == "loan") {
                    if (bal < 0L) liabilities += -bal else assets += bal
                } else {
                    if (bal >= 0L) assets += bal else liabilities += -bal
                }
            }
            val receivables = splits.filter { it.netBalanceMinor > 0L }.sumOf { it.netBalanceMinor }
            val payables = splits.filter { it.netBalanceMinor < 0L }.sumOf { -it.netBalanceMinor }
            liabilities += payables
            NetWorthState(
                assetsMinor = assets + receivables,
                liabilitiesMinor = liabilities,
                netWorthMinor = (assets + receivables) - liabilities,
                receivablesMinor = receivables,
            )
        }
    }
}
