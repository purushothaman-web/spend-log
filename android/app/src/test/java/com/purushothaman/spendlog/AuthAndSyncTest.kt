package com.purushothaman.spendlog

import android.content.Context
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import com.purushothaman.spendlog.core.database.PendingOutboxEntity
import com.purushothaman.spendlog.core.database.SpendLogDatabase
import com.purushothaman.spendlog.core.database.WorkspaceEntity
import com.purushothaman.spendlog.core.network.AuthHeaderInterceptor
import com.purushothaman.spendlog.core.network.EncryptedCookieJar
import com.purushothaman.spendlog.core.network.SessionTokenStore
import com.purushothaman.spendlog.core.network.SpendLogApi
import com.purushothaman.spendlog.core.network.TokenRefreshAuthenticator
import com.purushothaman.spendlog.core.preferences.UserPreferencesStore
import com.purushothaman.spendlog.core.security.AppLockManager
import com.purushothaman.spendlog.data.auth.AuthRepository
import com.purushothaman.spendlog.data.auth.AuthResult
import com.purushothaman.spendlog.data.auth.AuthState
import com.purushothaman.spendlog.data.demo.DemoSeeder
import com.purushothaman.spendlog.data.sync.SyncOutcome
import com.purushothaman.spendlog.data.sync.SyncRepository
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.Json
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.mockwebserver.Dispatcher
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.RecordedRequest
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import retrofit2.Retrofit
import retrofit2.converter.kotlinx.serialization.asConverterFactory
import java.util.concurrent.atomic.AtomicInteger

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class AuthAndSyncTest {
    private lateinit var server: MockWebServer
    private lateinit var db: SpendLogDatabase
    private lateinit var tokenStore: SessionTokenStore
    private lateinit var api: SpendLogApi
    private val json = Json { ignoreUnknownKeys = true; encodeDefaults = true }

    @Before
    fun setup() {
        server = MockWebServer()
        server.start()
        val context = ApplicationProvider.getApplicationContext<Context>()
        db = Room.inMemoryDatabaseBuilder(context, SpendLogDatabase::class.java)
            .allowMainThreadQueries()
            .build()
        tokenStore = SessionTokenStore()
        val cookieJar = EncryptedCookieJar(context)
        val baseUrl = server.url("/api/v1/").toString()
        val client = OkHttpClient.Builder()
            .cookieJar(cookieJar)
            .addInterceptor(AuthHeaderInterceptor(tokenStore))
            .authenticator(TokenRefreshAuthenticator(baseUrl, tokenStore, cookieJar))
            .build()
        api = Retrofit.Builder()
            .baseUrl(baseUrl)
            .client(client)
            .addConverterFactory(json.asConverterFactory("application/json".toMediaType()))
            .build()
            .create(SpendLogApi::class.java)
    }

    @After
    fun teardown() {
        db.close()
        server.shutdown()
    }

    @Test
    fun concurrent401RequestsTriggerSingleRefreshAndTwoFactorStaysLocked() = runBlocking {
        val refreshCalls = AtomicInteger(0)
        server.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse {
                return when {
                    request.path?.endsWith("/auth/login") == true -> MockResponse()
                        .setResponseCode(200)
                        .setBody("""{"data":{"requiresTwoFactor":true}}""")
                    request.path?.endsWith("/auth/refresh") == true -> {
                        refreshCalls.incrementAndGet()
                        MockResponse().setResponseCode(200).setBody("""{"data":{"token":"fresh-jwt"}}""")
                    }
                    request.path?.endsWith("/workspaces") == true -> {
                        val auth = request.getHeader("Authorization")
                        if (auth == "Bearer fresh-jwt") {
                            MockResponse().setResponseCode(200).setBody("""{"data":{"workspaces":[{"id":"ws-1","name":"Personal","currency":"INR"}]}}""")
                        } else {
                            MockResponse().setResponseCode(401).setBody("""{"error":{"code":"UNAUTHORIZED","message":"Expired"}}""")
                        }
                    }
                    else -> MockResponse().setResponseCode(404)
                }
            }
        }

        val context = ApplicationProvider.getApplicationContext<Context>()
        val authRepo = AuthRepository(
            context, api, json, tokenStore, EncryptedCookieJar(context), db.spendLogDao(),
            UserPreferencesStore(context), DemoSeeder(db.spendLogDao()),
        )

        val loginRes = authRepo.login("user@example.com", "Password123!")
        assertTrue(loginRes is AuthResult.RequiresTwoFactor)
        assertEquals(null, tokenStore.getToken())

        tokenStore.setToken("expired-jwt")
        val results = listOf(
            async { api.getWorkspaces() },
            async { api.getWorkspaces() },
        ).awaitAll()

        assertTrue(results.all { it.isSuccessful })
        assertEquals(1, refreshCalls.get())
    }

    @Test
    fun syncBootstrapOutboxPushConflictAnd410RebootstrapWorkEndToEnd() = runBlocking {
        val dao = db.spendLogDao()
        val syncRepo = SyncRepository(api, dao, json)
        tokenStore.setToken("valid-jwt")

        var pullCount = 0
        server.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse {
                val path = request.path.orEmpty()
                return when {
                    path.contains("/sync/bootstrap") -> MockResponse().setResponseCode(200).setBody(
                        """{"data":{"workspace":{"id":"ws-1","name":"Personal","currency":"INR"},"accounts":[{"id":"acc-1","label":"Bank","type":"bank","currency":"INR","openingBalanceMinor":"100000","openingDate":"2027-01-01","revision":1}],"transactions":[],"budgets":[],"goals":[],"watermarkSeq":1}}"""
                    )
                    path.contains("/sync/pull") -> {
                        pullCount++
                        if (pullCount == 1) {
                            MockResponse().setResponseCode(410).setBody("""{"error":{"code":"VALIDATION_ERROR","message":"Expired"}}""")
                        } else {
                            MockResponse().setResponseCode(200).setBody("""{"data":{"changes":[],"nextSeq":2,"hasMore":false}}""")
                        }
                    }
                    path.contains("/sync/push") -> MockResponse().setResponseCode(200).setBody(
                        """{"data":{"results":[{"operationId":"op-ok","entityId":"srv-tx-1","status":"accepted","revision":1},{"operationId":"op-conf","entityId":"tx-9","status":"conflict","revision":4,"reason":"Revision mismatch"}]}}"""
                    )
                    else -> MockResponse().setResponseCode(404)
                }
            }
        }

        val boot = syncRepo.bootstrap("owner-1", "ws-1")
        assertTrue(boot is SyncOutcome.Success)

        dao.enqueueOutbox(
            PendingOutboxEntity("op-ok", "owner-1", "ws-1", "local-tx-1", "transaction.create", 0, """{"amountMinor":"18000"}""", createdAtEpochMs = 100L)
        )
        dao.enqueueOutbox(
            PendingOutboxEntity("op-conf", "owner-1", "ws-1", "tx-9", "transaction.update", 1, """{"amountMinor":"55000"}""", createdAtEpochMs = 200L)
        )

        val out = syncRepo.syncWorkspace("owner-1", "ws-1") as SyncOutcome.Success
        assertEquals(1, out.pushed)
        assertEquals(1, out.conflicts)
        assertEquals("srv-tx-1", dao.getServerId("owner-1", "transaction", "local-tx-1"))
        assertEquals(0, dao.observePendingCount("owner-1", "ws-1").first())
        assertEquals(1, dao.observeConflicts("owner-1", "ws-1").first().size)
    }

    @Test
    fun syncMapsNewAccountAndPreservesReceiptWhenServerEchoesTransaction() = runBlocking {
        val dao = db.spendLogDao()
        val repo = SyncRepository(api, dao, json)
        val ledger = com.purushothaman.spendlog.data.ledger.LedgerRepository(dao)
        val owner = "owner"
        val ws = "ws"
        dao.upsertSyncCursor(com.purushothaman.spendlog.core.database.SyncCursorEntity(owner, ws, 0, 0))
        val account = ledger.createAccount(owner, ws, "bank", "Test", "INR", 10000)
        val row = ledger.createTransaction(owner, ws, account.id, kind = "expense", amountMinor = 500,
            currency = "INR", occurredOn = "2027-01-10", merchant = "Tea", categoryId = "food",
            method = "cash", receiptPath = "receipt.slr")
        val ops = dao.getReadyOutbox(owner, ws)
        val accOp = ops.single { it.kind == "account.create" }.operationId
        val txOp = ops.single { it.kind == "transaction.create" }.operationId
        fun reply(body: String) = MockResponse().setBody(body).setResponseCode(200)
        val empty = """{"data":{"changes":[],"nextSeq":0,"hasMore":false}}"""
        server.enqueue(reply(empty))
        server.enqueue(reply("""{"data":{"results":[{"operationId":"$accOp","entityId":"srv-bank","status":"accepted","revision":1}]}}"""))
        server.enqueue(reply(empty))
        server.enqueue(reply("""{"data":{"results":[{"operationId":"$txOp","entityId":"srv-entry","status":"accepted","revision":1}]}}"""))
        server.enqueue(reply("""{"data":{"changes":[{"seq":1,"entityType":"transaction","entityId":"srv-entry","operation":"upsert","revision":1,"payload":{"id":"srv-entry","accountId":"srv-bank","kind":"expense","amountMinor":"500","currency":"INR","occurredOn":"2027-01-10","merchant":"Tea","categoryId":"food"}}],"nextSeq":1,"hasMore":false}}"""))
        val result = repo.syncWorkspace(owner, ws)
        assertTrue(result is SyncOutcome.Success)
        assertEquals(5, server.requestCount)
        repeat(3) { server.takeRequest() }
        assertTrue(server.takeRequest().body.readUtf8().contains("srv-bank"))
        val saved = dao.getActiveTransactions(owner, ws).single()
        assertEquals(row.id, saved.id)
        assertEquals(account.id, saved.accountId)
        assertEquals("receipt.slr", saved.receiptPath)
        assertEquals("SYNCED", saved.syncState)
    }

    @Test
    fun authStateMachineEnforcesLoginFirstBoundedOfflineAndSessionExpiry() = runBlocking {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val dao = db.spendLogDao()
        val prefsStore = UserPreferencesStore(context)
        prefsStore.clearAuthenticatedSession()
        val authRepo = AuthRepository(
            appContext = context,
            api = api,
            json = json,
            tokenStore = tokenStore,
            cookieJar = EncryptedCookieJar(context),
            dao = dao,
            prefsStore = prefsStore,
            demoSeeder = DemoSeeder(dao),
        )

        // 1. Fresh install -> Unauthenticated (never offline-authorized on first launch)
        assertEquals(AuthState.Unauthenticated, authRepo.restoreSession(1_000_000L))

        // 2. Returning user within 14-day window on network outage -> OfflineAuthorized
        dao.upsertWorkspace(
            WorkspaceEntity("ws-user-1", "user-1", "Personal", "INR", "Asia/Kolkata", "calendar_month", 1, "salaried", false, 1)
        )
        prefsStore.setActiveIdentity("user-1", "ws-user-1")
        prefsStore.recordAuthenticatedSession("user-1", "u@spendlog.app", 1_000_000L)
        // Simulate unreachable server
        server.shutdown()
        assertEquals(AuthState.OfflineAuthorized, authRepo.restoreSession(1_000_000L + 60_000L))

        // 3. Past 14-day offline window -> SessionExpired
        assertEquals(
            AuthState.SessionExpired,
            authRepo.restoreSession(1_000_000L + AuthRepository.OFFLINE_MAX_AGE_MS + 1_000L),
        )

        // 4. Logout clears session & transitions to Unauthenticated
        authRepo.logout(null)
        assertEquals(AuthState.Unauthenticated, authRepo.authState.value)
        assertEquals("", prefsStore.preferences.first().lastAuthenticatedPrincipalId)

        // 5. AppLockManager enforces background timeout
        val lockMgr = AppLockManager()
        lockMgr.configure(biometricEnabled = true, timeoutSeconds = 60, hideRecents = true, blockScreenshots = true)
        lockMgr.onBackgrounded(10_000L)
        lockMgr.onForegrounded(75_000L)
        assertTrue(lockMgr.state.value.isLocked)
        lockMgr.unlock()
        assertTrue(!lockMgr.state.value.isLocked)
    }

    @Test
    fun deleteAccountAndHttp401RevocationEnforceStrictAuthReset() = runBlocking {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val dao = db.spendLogDao()
        val prefsStore = UserPreferencesStore(context)
        prefsStore.clearAuthenticatedSession()

        var deleteShouldFail = true
        server.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse {
                val path = request.path.orEmpty()
                return when {
                    path.endsWith("/auth/me") -> MockResponse().setResponseCode(401)
                        .setBody("""{"error":{"code":"SESSION_REVOKED","message":"Revoked"}}""")
                    path.endsWith("/auth/refresh") -> MockResponse().setResponseCode(401)
                        .setBody("""{"error":{"code":"SESSION_REVOKED","message":"Revoked"}}""")
                    path.endsWith("/auth/account") -> {
                        if (deleteShouldFail) {
                            MockResponse().setResponseCode(500).setBody("""{"error":{"code":"SERVER_ERROR","message":"DB down"}}""")
                        } else {
                            MockResponse().setResponseCode(200).setBody("""{"data":{"message":"Deleted"}}""")
                        }
                    }
                    else -> MockResponse().setResponseCode(404)
                }
            }
        }

        val authRepo = AuthRepository(
            appContext = context,
            api = api,
            json = json,
            tokenStore = tokenStore,
            cookieJar = EncryptedCookieJar(context),
            dao = dao,
            prefsStore = prefsStore,
            demoSeeder = DemoSeeder(dao),
        )

        dao.upsertWorkspace(
            WorkspaceEntity("ws-del", "user-del", "Personal", "INR", "Asia/Kolkata", "calendar_month", 1, "salaried", false, 1)
        )
        prefsStore.setActiveIdentity("user-del", "ws-del")
        prefsStore.recordAuthenticatedSession("user-del", "del@spendlog.app", System.currentTimeMillis())

        // Confirmed 401 with custom code SESSION_REVOKED -> SessionExpired (never OfflineAuthorized)
        assertEquals(AuthState.SessionExpired, authRepo.restoreSession(System.currentTimeMillis()))

        assertEquals("", prefsStore.preferences.first().lastAuthenticatedPrincipalId)
        assertEquals(0L, prefsStore.preferences.first().lastVerifiedEpochMs)
        assertEquals(AuthState.Unauthenticated, authRepo.restoreSession())
        assertTrue(dao.getWorkspace("user-del", "ws-del") != null)

        // Simulate a new sign-in before testing deletion.
        prefsStore.setActiveIdentity("user-del", "ws-del")
        prefsStore.recordAuthenticatedSession("user-del", "del@spendlog.app", System.currentTimeMillis())
        // Failed backend deleteAccount preserves local data
        val failDel = authRepo.deleteAccount("del@spendlog.app", null)
        assertTrue(failDel is AuthResult.Error)
        assertEquals("user-del", prefsStore.preferences.first().lastAuthenticatedPrincipalId)

        // Successful backend deleteAccount resets to Unauthenticated (never PRINCIPAL_LOCAL)
        deleteShouldFail = false
        val okDel = authRepo.deleteAccount("del@spendlog.app", null)
        assertTrue(okDel is AuthResult.Success)
        assertEquals(AuthState.Unauthenticated, authRepo.authState.value)
        assertEquals("", prefsStore.preferences.first().lastAuthenticatedPrincipalId)
        assertEquals("", prefsStore.preferences.first().activePrincipalId)
    }
}
