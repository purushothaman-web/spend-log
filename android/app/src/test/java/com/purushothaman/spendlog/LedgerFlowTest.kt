package com.purushothaman.spendlog

import android.content.Context
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import com.purushothaman.spendlog.core.database.SpendLogDatabase
import com.purushothaman.spendlog.core.database.WorkspaceEntity
import com.purushothaman.spendlog.core.preferences.UserPreferences
import com.purushothaman.spendlog.data.ledger.LedgerRepository
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class LedgerFlowTest {
    private lateinit var db: SpendLogDatabase
    private lateinit var ledger: LedgerRepository

    @Before
    fun setup() {
        val context = ApplicationProvider.getApplicationContext<Context>()
        db = Room.inMemoryDatabaseBuilder(context, SpendLogDatabase::class.java)
            .allowMainThreadQueries()
            .build()
        ledger = LedgerRepository(db.spendLogDao())
    }

    @Test
    fun invalidBatchWritesNeitherMoneyNorCommands() = runBlocking {
        val draft = com.purushothaman.spendlog.data.ledger.LedgerRepository.Draft(
            "cloud", "ws", "account", kind = "expense", amountMinor = 1200, currency = "INR",
            occurredOn = "2027-01-01", merchant = "Tea", categoryId = "food", method = "cash"
        )
        val dao = db.spendLogDao()
        assertEquals(true, runCatching { ledger.saveDrafts(listOf(draft, draft.copy(amountMinor = 0))) }.isFailure)
        assertEquals(0, dao.getActiveTransactions("cloud", "ws").size)
        assertEquals(0, dao.getReadyOutbox("cloud", "ws").size)
        ledger.saveDrafts(listOf(draft, draft.copy(merchant = "Coffee")))
        assertEquals(2, dao.getActiveTransactions("cloud", "ws").size)
        assertEquals(2, dao.getReadyOutbox("cloud", "ws").size)
    }

    @After
    fun teardown() {
        db.close()
    }

    @Test
    fun t07AddSaravanaBhavanSoftDeleteRestoreTransferAndReconcile() = runBlocking {
        val principalId = UserPreferences.PRINCIPAL_LOCAL
        val workspaceId = "ws-local-personal"
        db.spendLogDao().upsertWorkspace(
            WorkspaceEntity(workspaceId, principalId, "Personal", "INR", "Asia/Kolkata", "calendar_month", 1, "salaried", false, 1)
        )

        val hdfc = ledger.createAccount(
            principalId = principalId,
            workspaceId = workspaceId,
            type = "bank",
            label = "HDFC Bank",
            currency = "INR",
            openingBalanceMinor = 2_820_000L, // ₹28,200
        )

        val tx = ledger.createTransaction(
            principalId = principalId,
            workspaceId = workspaceId,
            accountId = hdfc.id,
            kind = "expense",
            amountMinor = 18_000L, // ₹180
            currency = "INR",
            occurredOn = "2027-01-18",
            merchant = "Saravana Bhavan",
            categoryId = "food",
            method = "upi",
        )

        val afterExpense = ledger.observeHomeDashboard(principalId, workspaceId).first()
        assertEquals(2_802_000L, afterExpense.totalBalanceMinor) // ₹28,020
        assertEquals(18_000L, afterExpense.spentThisMonthMinor)

        // Soft delete + Undo restore
        ledger.softDeleteTransaction(principalId, tx.id)
        val afterDelete = ledger.observeHomeDashboard(principalId, workspaceId).first()
        assertEquals(2_820_000L, afterDelete.totalBalanceMinor)
        assertEquals(1, ledger.observeDeletedTransactions(principalId, workspaceId).first().size)

        ledger.restoreTransaction(principalId, tx.id)
        val afterRestore = ledger.observeHomeDashboard(principalId, workspaceId).first()
        assertEquals(2_802_000L, afterRestore.totalBalanceMinor)
        assertEquals(0, ledger.observeDeletedTransactions(principalId, workspaceId).first().size)

        // Own-account transfer preserves total liquid balance
        val cash = ledger.createAccount(principalId, workspaceId, "cash", "Cash Wallet", "INR", 0L)
        ledger.createTransaction(
            principalId = principalId,
            workspaceId = workspaceId,
            accountId = hdfc.id,
            targetAccountId = cash.id,
            kind = "transfer",
            amountMinor = 50_000L,
            currency = "INR",
            occurredOn = "2027-01-18",
            merchant = "ATM Withdrawal",
            categoryId = "transfer",
            method = "transfer",
        )
        val balancesAfterTransfer = ledger.observeAccountsWithBalances(principalId, workspaceId).first()
        assertEquals(2_752_000L, balancesAfterTransfer.first { it.account.id == hdfc.id }.currentBalanceMinor)
        assertEquals(50_000L, balancesAfterTransfer.first { it.account.id == cash.id }.currentBalanceMinor)
        assertEquals(2_802_000L, ledger.observeHomeDashboard(principalId, workspaceId).first().totalBalanceMinor)

        // Reconcile Cash Wallet to ₹600
        ledger.reconcileAccount(principalId, cash.id, 60_000L, "Physical count")
        val balancesAfterReconcile = ledger.observeAccountsWithBalances(principalId, workspaceId).first()
        assertEquals(60_000L, balancesAfterReconcile.first { it.account.id == cash.id }.currentBalanceMinor)

        // Update transaction merchant & amount (from 18,000 -> 20,000 minor after +10,000 reconcile)
        ledger.updateTransaction(principalId, tx.id, "Saravana Bhavan Tiffin", 20_000L, "food", "upi")
        val afterUpdate = ledger.observeHomeDashboard(principalId, workspaceId).first()
        assertEquals(2_810_000L, afterUpdate.totalBalanceMinor)
    }

    @Test
    fun cloudLedgerMutationsAndReconciliationEnqueuePendingOutbox() = runBlocking {
        val principalId = "user-cloud-1"
        val workspaceId = "ws-cloud-1"
        db.spendLogDao().upsertWorkspace(
            WorkspaceEntity(workspaceId, principalId, "Cloud", "INR", "Asia/Kolkata", "calendar_month", 1, "salaried", false, 1)
        )

        val acc = ledger.createAccount(principalId, workspaceId, "bank", "ICICI", "INR", 1_000_000L) // ₹10,000
        ledger.createTransaction(
            principalId = principalId,
            workspaceId = workspaceId,
            accountId = acc.id,
            kind = "expense",
            amountMinor = 5_000L,
            currency = "INR",
            occurredOn = "2027-01-19",
            merchant = "Tea",
            categoryId = "food",
            method = "upi",
        )

        // Positive reconciliation (+₹500 -> ₹10,450 -> ₹10,500)
        ledger.reconcileAccount(principalId, acc.id, 1_050_000L, "Statement match")
        // Negative reconciliation (-₹1,000 -> ₹9,500)
        ledger.reconcileAccount(principalId, acc.id, 950_000L, "Fee adjustment")
        // Zero-diff reconciliation creates no adjustment
        val noOp = ledger.reconcileAccount(principalId, acc.id, 950_000L, "Already matched")
        assertEquals(null, noOp)

        val bal = ledger.observeAccountsWithBalances(principalId, workspaceId).first().first().currentBalanceMinor
        assertEquals(950_000L, bal)
        // 1 account.create + 1 tx.create + 2 adjustment tx.create = 4 outbox ops
        assertEquals(4, db.spendLogDao().observePendingCount(principalId, workspaceId).first())
    }
}
