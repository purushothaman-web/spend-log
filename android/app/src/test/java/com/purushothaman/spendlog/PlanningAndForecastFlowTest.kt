package com.purushothaman.spendlog

import android.content.Context
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import com.purushothaman.spendlog.core.database.SpendLogDatabase
import com.purushothaman.spendlog.core.database.WorkspaceEntity
import com.purushothaman.spendlog.core.preferences.UserPreferences
import com.purushothaman.spendlog.data.ledger.LedgerRepository
import com.purushothaman.spendlog.data.planning.PlanningRepository
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.time.LocalDate

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class PlanningAndForecastFlowTest {
    private lateinit var db: SpendLogDatabase
    private lateinit var ledger: LedgerRepository
    private lateinit var planning: PlanningRepository

    @Before
    fun setup() {
        val context = ApplicationProvider.getApplicationContext<Context>()
        db = Room.inMemoryDatabaseBuilder(context, SpendLogDatabase::class.java)
            .allowMainThreadQueries()
            .build()
        ledger = LedgerRepository(db.spendLogDao())
        planning = PlanningRepository(db.spendLogDao())
    }

    @After
    fun teardown() {
        db.close()
    }

    @Test
    fun t09BudgetsProtectedGoalsAndRecurringEndOfMonthClamping() = runBlocking {
        val principalId = UserPreferences.PRINCIPAL_LOCAL
        val workspaceId = "ws-local-personal"
        db.spendLogDao().upsertWorkspace(
            WorkspaceEntity(workspaceId, principalId, "Personal", "INR", "Asia/Kolkata", "calendar_month", 1, "salaried", false, 1)
        )

        val bank = ledger.createAccount(principalId, workspaceId, "bank", "HDFC", "INR", 1_000_000L) // ₹10,000
        val today = LocalDate.now().toString()
        ledger.createTransaction(principalId, workspaceId, bank.id, null, "expense", 150_000L, "INR", today, "Lunch", "food", "upi")

        // Budget spend tracking
        planning.upsertBudget(principalId, workspaceId, "food", 200_000L)
        val budgets = planning.observeBudgetsWithSpend(principalId, workspaceId).first()
        assertEquals(1, budgets.size)
        assertEquals(150_000L, budgets[0].spentMinor)
        assertEquals(50_000L, budgets[0].remainingMinor)

        // Protected goal reserve reduces spendable allowance
        val beforeGoal = planning.observePlanOverview(principalId, workspaceId).first()
        val goal = planning.createGoal(principalId, workspaceId, "Emergency", 500_000L, initialMinor = 200_000L, protectedReserve = true)
        val withGoal = planning.observePlanOverview(principalId, workspaceId).first()
        assertEquals(beforeGoal.allowance.spendableMinor - 200_000L, withGoal.allowance.spendableMinor)

        planning.toggleGoalProtected(principalId, goal.id)
        val afterUnprotect = planning.observePlanOverview(principalId, workspaceId).first()
        assertEquals(beforeGoal.allowance.spendableMinor, afterUnprotect.allowance.spendableMinor)

        // Recurring bill payment posts transaction and clamps Jan 31 -> Feb 28
        val bill = planning.createRecurringBill(principalId, workspaceId, "Rent", "bills", bank.id, 100_000L, "INR", "2026-01-31")
        planning.markRecurringPaid(principalId, bill.id)
        val updatedBill = planning.observeRecurringBills(principalId, workspaceId).first().first()
        assertEquals("2026-02-28", updatedBill.nextDueOn)
    }

    @Test
    fun t08ForecastWhatIfSplitsLoansAndNetWorth() = runBlocking {
        val principalId = UserPreferences.PRINCIPAL_LOCAL
        val workspaceId = "ws-local-personal"
        db.spendLogDao().upsertWorkspace(
            WorkspaceEntity(workspaceId, principalId, "Personal", "INR", "Asia/Kolkata", "calendar_month", 1, "salaried", false, 1)
        )

        val bank = ledger.createAccount(principalId, workspaceId, "bank", "Axis", "INR", 1_000_000L) // ₹10,000
        val bill = planning.createRecurringBill(principalId, workspaceId, "Fiber", "bills", bank.id, 200_000L, "INR", "2027-01-25")

        val forecast = planning.observeForecast(principalId, workspaceId).first()
        assertEquals(800_000L, forecast.projected30DayCloseMinor)

        val whatIf = planning.computeWhatIfForecast(forecast.currentLiquidMinor, listOf(bill), extraPurchaseMinor = 900_000L)
        assertEquals(-100_000L, whatIf.scenarioCloseMinor)
        assertTrue(whatIf.minimumMinor < 0L)

        // Equal split + settle
        val cp = planning.recordEqualSplit(principalId, workspaceId, bank.id, "Arjun", "Dinner", 10_000L, 2)
        assertEquals(5_000L, cp.netBalanceMinor)

        // Loan creation + EMI payment + Net Worth
        val loan = planning.createLoanOrCard(principalId, workspaceId, "Bike Loan", "loan", 500_000L, 12.0, 12)
        planning.recordLoanPayment(principalId, workspaceId, bank.id, loan.id, 100_000L)

        val nw = planning.observeNetWorth(principalId, workspaceId).first()
        // Bank: 1,000,000 - 10,000 (split) - 100,000 (EMI) = 890,000; receivable = 5,000; loan remaining = 400,000
        assertEquals(895_000L, nw.assetsMinor)
        assertEquals(400_000L, nw.liabilitiesMinor)
        assertEquals(495_000L, nw.netWorthMinor)
    }
}
