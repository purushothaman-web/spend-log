package com.purushothaman.spendlog

import android.content.Context
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import retrofit2.converter.kotlinx.serialization.asConverterFactory
import com.purushothaman.spendlog.core.database.SpendLogDatabase
import com.purushothaman.spendlog.core.database.WorkspaceEntity
import com.purushothaman.spendlog.core.network.SpendLogApi
import com.purushothaman.spendlog.core.preferences.UserPreferences
import com.purushothaman.spendlog.data.intelligence.IntelligenceRepository
import com.purushothaman.spendlog.data.ledger.LedgerRepository
import com.purushothaman.spendlog.data.planning.PlanningRepository
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.Json
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import retrofit2.Retrofit
import java.time.LocalDate

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class IntelligenceAndAssistantTest {
    private lateinit var db: SpendLogDatabase
    private lateinit var server: MockWebServer
    private lateinit var ledger: LedgerRepository
    private lateinit var planning: PlanningRepository
    private lateinit var intelligence: IntelligenceRepository

    @Before
    fun setup() {
        val context = ApplicationProvider.getApplicationContext<Context>()
        db = Room.inMemoryDatabaseBuilder(context, SpendLogDatabase::class.java)
            .allowMainThreadQueries()
            .build()
        server = MockWebServer()
        server.start()
        val json = Json { ignoreUnknownKeys = true }
        val api = Retrofit.Builder()
            .baseUrl(server.url("/"))
            .addConverterFactory(json.asConverterFactory("application/json".toMediaType()))
            .build()
            .create(SpendLogApi::class.java)

        ledger = LedgerRepository(db.spendLogDao())
        planning = PlanningRepository(db.spendLogDao())
        intelligence = IntelligenceRepository(db.spendLogDao(), api)
    }

    @After
    fun teardown() {
        server.shutdown()
        db.close()
    }

    @Test
    fun t14InsightsHealthReplayAndAssistantMetadata() = runBlocking {
        val principalId = UserPreferences.PRINCIPAL_LOCAL
        val workspaceId = "ws-local-personal"
        db.spendLogDao().upsertWorkspace(
            WorkspaceEntity(workspaceId, principalId, "Personal", "INR", "Asia/Kolkata", "calendar_month", 1, "salaried", false, 1)
        )
        val bank = ledger.createAccount(principalId, workspaceId, "bank", "HDFC", "INR", 1_000_000L)
        val today = LocalDate.now().toString()
        ledger.createTransaction(principalId, workspaceId, bank.id, null, "income", 500_000L, "INR", today, "Salary", "income", "bank")
        ledger.createTransaction(principalId, workspaceId, bank.id, null, "expense", 100_000L, "INR", today, "Groceries", "food", "upi")
        planning.createGoal(principalId, workspaceId, "Emergency", 500_000L, initialMinor = 200_000L, protectedReserve = true)

        val insights = intelligence.observeInsights(principalId, workspaceId).first()
        assertEquals(100_000L, insights.totalSpentMinor)
        assertEquals("food", insights.topCategory)

        val health = intelligence.observeFinancialHealth(principalId, workspaceId).first()
        assertTrue(health.score >= 80)
        assertEquals(80, health.savingsRatePercent)

        val replay = intelligence.observeMonthlyReplay(principalId, workspaceId).first()
        assertEquals(400_000L, replay.netSavedMinor)

        // Local assistant deterministic summary
        val localReply = intelligence.askAssistant(principalId, workspaceId, "How much did I spend?", useGemini = false)
        assertEquals("local", localReply.source)
        assertEquals(2, localReply.sampleSize)
        assertEquals(2, localReply.totalEntries)

        // Cloud assistant with sampleSize / totalEntries metadata
        server.enqueue(
            MockResponse()
                .setResponseCode(200)
                .setBody(
                    """
                    {
                      "ok": true,
                      "data": {
                        "intent": "summary",
                        "answer": "Net surplus is +₹4,000.00",
                        "explanation": "Keep saving above 20%.",
                        "citedTransactions": [],
                        "currency": "INR",
                        "sampleSize": 100,
                        "totalEntries": 140,
                        "sampleLimited": true
                      }
                    }
                    """.trimIndent()
                )
        )
        val cloudReply = intelligence.askAssistant("user-cloud-1", "ws-cloud-1", "Summary?", useGemini = true)
        assertEquals("cloud", cloudReply.source)
        assertEquals(100, cloudReply.sampleSize)
        assertEquals(140, cloudReply.totalEntries)
        assertTrue(cloudReply.sampleLimited)
    }
}
