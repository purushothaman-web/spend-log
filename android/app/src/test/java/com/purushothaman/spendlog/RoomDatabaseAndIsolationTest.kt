package com.purushothaman.spendlog

import android.content.Context
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import com.purushothaman.spendlog.core.database.AccountEntity
import com.purushothaman.spendlog.core.database.PendingOutboxEntity
import com.purushothaman.spendlog.core.database.SpendLogDatabase
import com.purushothaman.spendlog.core.database.TransactionEntity
import com.purushothaman.spendlog.core.database.WorkspaceEntity
import com.purushothaman.spendlog.core.preferences.UserPreferences
import com.purushothaman.spendlog.core.security.AppLockManager
import com.purushothaman.spendlog.data.demo.DemoSeeder
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class RoomDatabaseAndIsolationTest {
    private lateinit var db: SpendLogDatabase

    @Before
    fun setup() {
        val context = ApplicationProvider.getApplicationContext<Context>()
        db = Room.inMemoryDatabaseBuilder(context, SpendLogDatabase::class.java)
            .allowMainThreadQueries()
            .build()
    }

    @After
    fun teardown() {
        db.close()
    }

    @Test
    fun ownerPartitionIsolatesDataAndDemoResetLeavesLocalIntact() = runBlocking {
        val dao = db.spendLogDao()
        val seeder = DemoSeeder(dao)

        dao.upsertWorkspace(
            WorkspaceEntity("ws-a", "owner-a", "Personal A", "INR", "Asia/Kolkata", "calendar_month", 1, "salaried", false, 1)
        )
        dao.upsertAccounts(
            listOf(AccountEntity("acc-a", "owner-a", "ws-a", "bank", "Bank A", "INR", 10000L, "2027-01-01"))
        )
        dao.insertTransactionAndOutbox(
            TransactionEntity("tx-a", "owner-a", "ws-a", "acc-a", null, "expense", 18000L, "INR", "2027-01-15", "Saravana Bhavan", "food", "upi"),
            PendingOutboxEntity("op-1", "owner-a", "ws-a", "tx-a", "transaction.create", 0, "{}", createdAtEpochMs = 1000L),
        )

        seeder.resetDemoWorkspace()

        // Owner B sees zero records from Owner A or Demo
        assertEquals(0, dao.observeWorkspaces("owner-b").first().size)
        assertEquals(0, dao.getActiveTransactions("owner-b", "ws-a").size)

        // Demo reset leaves Owner A intact
        assertEquals(1, dao.getActiveTransactions("owner-a", "ws-a").size)
        assertEquals(1, dao.observePendingCount("owner-a", "ws-a").first())

        // Demo partition has seeded records
        assertEquals(5, dao.getActiveTransactions(UserPreferences.PRINCIPAL_DEMO, DemoSeeder.DEMO_WORKSPACE_ID).size)
    }

    @Test
    fun appLockManagerEnforcesTimeout() {
        val mgr = AppLockManager()
        mgr.configure(biometricEnabled = true, timeoutSeconds = 60, hideRecents = true, blockScreenshots = false)
        mgr.onBackgrounded(10_000L)
        mgr.onForegrounded(40_000L)
        assertFalse(mgr.state.value.isLocked)

        mgr.onForegrounded(75_000L)
        assertTrue(mgr.state.value.isLocked)

        mgr.unlock()
        assertFalse(mgr.state.value.isLocked)
    }
}
