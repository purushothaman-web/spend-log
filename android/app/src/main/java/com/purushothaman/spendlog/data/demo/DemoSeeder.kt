package com.purushothaman.spendlog.data.demo

import com.purushothaman.spendlog.core.database.AccountEntity
import com.purushothaman.spendlog.core.database.BudgetEntity
import com.purushothaman.spendlog.core.database.GoalEntity
import com.purushothaman.spendlog.core.database.SpendLogDao
import com.purushothaman.spendlog.core.database.TransactionEntity
import com.purushothaman.spendlog.core.database.WorkspaceEntity
import com.purushothaman.spendlog.core.preferences.UserPreferences
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class DemoSeeder @Inject constructor(
    private val dao: SpendLogDao,
) {
    suspend fun resetDemoWorkspace() {
        val principal = UserPreferences.PRINCIPAL_DEMO
        val wsId = DEMO_WORKSPACE_ID

        dao.clearPrincipalPartition(principal)
        dao.upsertWorkspace(
            WorkspaceEntity(
                id = wsId,
                principalId = principal,
                name = "Personal (Demo)",
                currency = "INR",
                timezone = "Asia/Kolkata",
                cycleType = "salary_cycle",
                cycleAnchorDay = 1,
                persona = "salaried",
                isDemo = true,
                revision = 1,
            )
        )

        dao.upsertAccounts(
            listOf(
                AccountEntity(
                    id = "demo-acc-bank",
                    principalId = principal,
                    workspaceId = wsId,
                    type = "bank",
                    label = "Primary Bank",
                    currency = "INR",
                    openingBalanceMinor = 0L,
                    openingDate = "2027-01-01",
                    syncState = "LOCAL_ONLY",
                ),
                AccountEntity(
                    id = "demo-acc-cash",
                    principalId = principal,
                    workspaceId = wsId,
                    type = "cash",
                    label = "Cash Wallet",
                    currency = "INR",
                    openingBalanceMinor = 0L,
                    openingDate = "2027-01-01",
                    syncState = "LOCAL_ONLY",
                ),
            )
        )

        // ₹52,000 income - ₹23,800 expenses = ₹28,200 liquid balance
        dao.upsertTransactions(
            listOf(
                TransactionEntity(
                    id = "demo-tx-salary",
                    principalId = principal,
                    workspaceId = wsId,
                    accountId = "demo-acc-bank",
                    kind = "income",
                    amountMinor = 5200000L,
                    currency = "INR",
                    occurredOn = "2027-01-01",
                    merchant = "Monthly Salary",
                    categoryId = "salary",
                    method = "bank_transfer",
                    syncState = "LOCAL_ONLY",
                ),
                TransactionEntity(
                    id = "demo-tx-1",
                    principalId = principal,
                    workspaceId = wsId,
                    accountId = "demo-acc-bank",
                    kind = "expense",
                    amountMinor = 28000L,
                    currency = "INR",
                    occurredOn = "2027-01-15",
                    merchant = "A2B Restaurant",
                    categoryId = "food",
                    method = "upi",
                    syncState = "LOCAL_ONLY",
                ),
                TransactionEntity(
                    id = "demo-tx-2",
                    principalId = principal,
                    workspaceId = wsId,
                    accountId = "demo-acc-bank",
                    kind = "expense",
                    amountMinor = 50000L,
                    currency = "INR",
                    occurredOn = "2027-01-15",
                    merchant = "Metro recharge",
                    categoryId = "transport",
                    method = "upi",
                    syncState = "LOCAL_ONLY",
                ),
                TransactionEntity(
                    id = "demo-tx-3",
                    principalId = principal,
                    workspaceId = wsId,
                    accountId = "demo-acc-bank",
                    kind = "expense",
                    amountMinor = 145000L,
                    currency = "INR",
                    occurredOn = "2027-01-14",
                    merchant = "Fresh Mart",
                    categoryId = "groceries",
                    method = "upi",
                    syncState = "LOCAL_ONLY",
                ),
                TransactionEntity(
                    id = "demo-tx-4",
                    principalId = principal,
                    workspaceId = wsId,
                    accountId = "demo-acc-bank",
                    kind = "expense",
                    amountMinor = 2157000L,
                    currency = "INR",
                    occurredOn = "2027-01-05",
                    merchant = "Rent & Utilities",
                    categoryId = "housing",
                    method = "bank_transfer",
                    syncState = "LOCAL_ONLY",
                ),
            )
        )

        dao.upsertBudgets(
            listOf(
                BudgetEntity(
                    id = "demo-budget-food",
                    principalId = principal,
                    workspaceId = wsId,
                    cycleKey = "2027-01",
                    cycleType = "monthly",
                    categoryId = "food",
                    limitMinor = 600000L,
                )
            )
        )

        dao.upsertGoals(
            listOf(
                GoalEntity(
                    id = "demo-goal-emergency",
                    principalId = principal,
                    workspaceId = wsId,
                    name = "Emergency Reserve",
                    priority = 1,
                    targetMinor = 10000000L,
                    currentMinor = 500000L,
                    deadlineOn = "2027-12-31",
                    isEmergencyFund = true,
                    protectedReserve = true,
                )
            )
        )
    }

    companion object {
        const val DEMO_WORKSPACE_ID = "ws-demo-personal"
    }
}
