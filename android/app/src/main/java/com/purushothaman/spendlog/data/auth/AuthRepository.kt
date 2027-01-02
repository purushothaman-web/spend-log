package com.purushothaman.spendlog.data.auth

import android.content.Context
import androidx.work.WorkManager
import com.purushothaman.spendlog.core.database.SpendLogDao
import com.purushothaman.spendlog.core.database.WorkspaceEntity
import com.purushothaman.spendlog.core.network.ApiErrorEnvelope
import com.purushothaman.spendlog.core.network.AuthLoginRequest
import com.purushothaman.spendlog.core.network.AuthRegisterRequest
import com.purushothaman.spendlog.core.network.CreateWorkspaceRequest
import com.purushothaman.spendlog.core.network.EncryptedCookieJar
import com.purushothaman.spendlog.core.network.GoogleTokenRequest
import com.purushothaman.spendlog.core.network.SessionDto
import com.purushothaman.spendlog.core.network.SessionTokenStore
import com.purushothaman.spendlog.core.network.SpendLogApi
import com.purushothaman.spendlog.core.network.UserDto
import com.purushothaman.spendlog.core.network.WorkspaceDto
import com.purushothaman.spendlog.core.preferences.UserPreferences
import com.purushothaman.spendlog.core.preferences.UserPreferencesStore
import com.purushothaman.spendlog.data.demo.DemoSeeder
import com.purushothaman.spendlog.data.sync.SyncWorker
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.serialization.json.Json
import retrofit2.Response
import javax.inject.Inject
import javax.inject.Singleton

enum class AuthState {
    Initializing,
    Unauthenticated,
    VerificationRequired,
    TwoFactorRequired,
    Authenticated,
    OfflineAuthorized,
    SessionExpired,
}

sealed class AuthResult<out T> {
    data class Success<T>(val data: T) : AuthResult<T>()
    data object RequiresTwoFactor : AuthResult<Nothing>()
    data class Error(val code: String, val message: String, val httpStatus: Int = 0) : AuthResult<Nothing>()
}

@Singleton
class AuthRepository @Inject constructor(
    @ApplicationContext private val appContext: Context,
    private val api: SpendLogApi,
    private val json: Json,
    private val tokenStore: SessionTokenStore,
    private val cookieJar: EncryptedCookieJar,
    private val dao: SpendLogDao,
    private val prefsStore: UserPreferencesStore,
    private val demoSeeder: DemoSeeder,
) {
    private val _currentUser = MutableStateFlow<UserDto?>(null)
    val currentUser: StateFlow<UserDto?> = _currentUser.asStateFlow()

    private val _authState = MutableStateFlow(AuthState.Initializing)
    val authState: StateFlow<AuthState> = _authState.asStateFlow()

    companion object {
        const val OFFLINE_MAX_AGE_MS: Long = 14L * 24 * 60 * 60 * 1000L
    }

    init {
        tokenStore.onSessionRevoked = {
            // OkHttp's authenticator runs off the main thread. Persist before it returns.
            kotlinx.coroutines.runBlocking { expireSession() }
        }
    }

    private suspend fun expireSession(): AuthState {
        _authState.value = AuthState.SessionExpired
        _currentUser.value = null
        tokenStore.clear()
        cookieJar.clearAll()
        prefsStore.clearAuthenticatedSession()
        prefsStore.setActiveIdentity("", "")
        runCatching { WorkManager.getInstance(appContext).cancelAllWorkByTag("spendlog_account_sync") }
        return AuthState.SessionExpired
    }

    suspend fun restoreSession(nowMs: Long = System.currentTimeMillis()): AuthState {
        val prefs = prefsStore.preferences.first()
        val lastPrincipal = prefs.lastAuthenticatedPrincipalId
        if (lastPrincipal.isBlank()) {
            _authState.value = AuthState.Unauthenticated
            return AuthState.Unauthenticated
        }

        if (tokenStore.getToken().isNullOrBlank()) {
            val refreshed = runApi { api.refresh() }
            if (refreshed is AuthResult.Error && refreshed.httpStatus in listOf(401, 403)) {
                return expireSession()
            }
            if (refreshed is AuthResult.Success) {
                tokenStore.setToken(refreshed.data.token)
            }
        }

        val meResult = runApi { api.me() }
        when (meResult) {
            is AuthResult.Success -> {
                val user = meResult.data["user"]
                if (user != null) {
                    _currentUser.value = user
                    prefsStore.recordAuthenticatedSession(user.id, user.email, nowMs)
                    _authState.value = AuthState.Authenticated
                    SyncWorker.enqueue(appContext, user.id, prefs.activeWorkspaceId)
                    return AuthState.Authenticated
                }
            }
            is AuthResult.Error -> {
                if (meResult.httpStatus == 401 || meResult.httpStatus == 403 ||
                    meResult.code == "HTTP_401" || meResult.code == "HTTP_403" || meResult.code == "UNAUTHORIZED"
                ) {
                    return expireSession()
                }
                if (meResult.code == "NETWORK_ERROR") {
                    val wsExists = dao.getWorkspace(lastPrincipal, prefs.activeWorkspaceId) != null
                    val withinWindow = (nowMs - prefs.lastVerifiedEpochMs) in 0..OFFLINE_MAX_AGE_MS
                    if (wsExists && withinWindow && prefs.activePrincipalId == lastPrincipal &&
                        prefsStore.preferences.first().lastAuthenticatedPrincipalId == lastPrincipal) {
                        _authState.value = AuthState.OfflineAuthorized
                        return AuthState.OfflineAuthorized
                    }
                    _authState.value = AuthState.SessionExpired
                    return AuthState.SessionExpired
                }
            }
            AuthResult.RequiresTwoFactor -> Unit
        }
        _authState.value = AuthState.SessionExpired
        return AuthState.SessionExpired
    }

    suspend fun hasLegacyLocalData(): Boolean {
        val accounts = dao.getAccounts(UserPreferences.PRINCIPAL_LOCAL, "ws-local-personal")
        val txs = dao.getActiveTransactions(UserPreferences.PRINCIPAL_LOCAL, "ws-local-personal")
        return accounts.isNotEmpty() || txs.isNotEmpty()
    }

    suspend fun login(
        email: String,
        password: String,
        totpCode: String? = null,
        recoveryCode: String? = null,
    ): AuthResult<UserDto> {
        return handleAuthResponse {
            api.login(AuthLoginRequest(email.trim(), password, totpCode, recoveryCode))
        }
    }

    suspend fun loginWithGoogle(
        idToken: String,
        totpCode: String? = null,
        recoveryCode: String? = null,
    ): AuthResult<UserDto> {
        return handleAuthResponse {
            api.loginWithGoogle(GoogleTokenRequest(idToken, totpCode, recoveryCode))
        }
    }

    suspend fun register(email: String, password: String, name: String?): AuthResult<String> {
        return runApi { api.register(AuthRegisterRequest(email.trim(), password, name?.trim())) }
            .let { res ->
                when (res) {
                    is AuthResult.Success -> AuthResult.Success(res.data.message)
                    is AuthResult.Error -> res
                    AuthResult.RequiresTwoFactor -> AuthResult.Error("UNEXPECTED", "Unexpected 2FA")
                }
            }
    }

    suspend fun resendVerification(email: String): AuthResult<String> =
        when (val r = runApi { api.resendVerification(mapOf("email" to email.trim())) }) {
            is AuthResult.Success -> AuthResult.Success(r.data.message)
            is AuthResult.Error -> r
            AuthResult.RequiresTwoFactor -> AuthResult.Error("UNEXPECTED", "Unexpected 2FA")
        }

    suspend fun forgotPassword(email: String): AuthResult<String> =
        when (val r = runApi { api.forgotPassword(mapOf("email" to email.trim())) }) {
            is AuthResult.Success -> AuthResult.Success(r.data.message)
            is AuthResult.Error -> r
            AuthResult.RequiresTwoFactor -> AuthResult.Error("UNEXPECTED", "Unexpected 2FA")
        }

    suspend fun setupLocalOnlyMode(
        name: String = "Personal",
        currency: String = "INR",
        timezone: String = "Asia/Kolkata",
        persona: String = "salaried",
    ) {
        tokenStore.clear()
        cookieJar.clearAll()
        _currentUser.value = null
        val wsId = "ws-local-personal"
        dao.upsertWorkspace(
            WorkspaceEntity(
                id = wsId,
                principalId = UserPreferences.PRINCIPAL_LOCAL,
                name = name,
                currency = currency,
                timezone = timezone,
                cycleType = "calendar_month",
                cycleAnchorDay = 1,
                persona = persona,
                isDemo = false,
                revision = 1,
            )
        )
        prefsStore.setActiveIdentity(UserPreferences.PRINCIPAL_LOCAL, wsId)
        _authState.value = AuthState.OfflineAuthorized
    }

    suspend fun enterDemoMode() {
        tokenStore.clear()
        _currentUser.value = null
        demoSeeder.resetDemoWorkspace()
        prefsStore.setActiveIdentity(UserPreferences.PRINCIPAL_DEMO, DemoSeeder.DEMO_WORKSPACE_ID)
        _authState.value = AuthState.OfflineAuthorized
    }

    suspend fun listSessions(): AuthResult<List<SessionDto>> =
        when (val r = runApi { api.getSessions() }) {
            is AuthResult.Success -> AuthResult.Success(r.data.sessions)
            is AuthResult.Error -> r
            AuthResult.RequiresTwoFactor -> AuthResult.Error("UNEXPECTED", "Unexpected 2FA")
        }

    suspend fun revokeSession(sessionId: String): AuthResult<String> =
        when (val r = runApi { api.revokeSession(sessionId) }) {
            is AuthResult.Success -> AuthResult.Success(r.data.message)
            is AuthResult.Error -> r
            AuthResult.RequiresTwoFactor -> AuthResult.Error("UNEXPECTED", "Unexpected 2FA")
        }

    suspend fun listWorkspaces(): AuthResult<List<WorkspaceDto>> =
        when (val r = runApi { api.getWorkspaces() }) {
            is AuthResult.Success -> AuthResult.Success(r.data.workspaces)
            is AuthResult.Error -> r
            AuthResult.RequiresTwoFactor -> AuthResult.Error("UNEXPECTED", "Unexpected 2FA")
        }

    suspend fun createWorkspace(req: CreateWorkspaceRequest): AuthResult<WorkspaceDto> =
        when (val r = runApi { api.createWorkspace(req) }) {
            is AuthResult.Success -> AuthResult.Success(r.data.workspace)
            is AuthResult.Error -> r
            AuthResult.RequiresTwoFactor -> AuthResult.Error("UNEXPECTED", "Unexpected 2FA")
        }

    suspend fun logout(context: Context? = null) {
        runCatching { api.logout() }
        if (context != null) {
            runCatching { WorkManager.getInstance(context).cancelAllWorkByTag("spendlog_account_sync") }
        }
        tokenStore.clear()
        cookieJar.clearAll()
        _currentUser.value = null
        prefsStore.clearAuthenticatedSession()
        prefsStore.setActiveIdentity("", "")
        _authState.value = AuthState.Unauthenticated
    }

    suspend fun deleteAccount(confirmEmail: String, context: Context? = null): AuthResult<String> {
        val principal = _currentUser.value?.id
        return when (val r = runApi { api.deleteAccount(mapOf("confirmEmail" to confirmEmail.trim())) }) {
            is AuthResult.Success -> {
                if (context != null) {
                    runCatching { WorkManager.getInstance(context).cancelAllWorkByTag("spendlog_account_sync") }
                }
                if (principal != null) dao.clearPrincipalPartition(principal)
                tokenStore.clear()
                cookieJar.clearAll()
                _currentUser.value = null
                prefsStore.clearAuthenticatedSession()
                prefsStore.setActiveIdentity("", "")
                _authState.value = AuthState.Unauthenticated
                AuthResult.Success(r.data.message)
            }
            is AuthResult.Error -> r
            AuthResult.RequiresTwoFactor -> AuthResult.Error("UNEXPECTED", "Unexpected 2FA")
        }
    }

    private suspend fun handleAuthResponse(
        call: suspend () -> Response<com.purushothaman.spendlog.core.network.ApiSuccessEnvelope<com.purushothaman.spendlog.core.network.AuthLoginData>>,
    ): AuthResult<UserDto> {
        return when (val r = runApi(call)) {
            is AuthResult.Success -> {
                val data = r.data
                if (data.requiresTwoFactor) {
                    tokenStore.clear()
                    _currentUser.value = null
                    _authState.value = AuthState.TwoFactorRequired
                    AuthResult.RequiresTwoFactor
                } else if (data.token != null && data.user != null) {
                    tokenStore.setToken(data.token)
                    _currentUser.value = data.user
                    prefsStore.recordAuthenticatedSession(data.user.id, data.user.email, System.currentTimeMillis())
                    val workspaces = (listWorkspaces() as? AuthResult.Success)?.data.orEmpty()
                    val firstWs = workspaces.firstOrNull { !it.isDemo } ?: workspaces.firstOrNull()
                    if (firstWs != null) {
                        dao.upsertWorkspace(
                            WorkspaceEntity(
                                id = firstWs.id,
                                principalId = data.user.id,
                                name = firstWs.name,
                                currency = firstWs.currency,
                                timezone = firstWs.timezone,
                                cycleType = firstWs.cycleType,
                                cycleAnchorDay = firstWs.cycleAnchorDay,
                                persona = firstWs.persona,
                                isDemo = firstWs.isDemo,
                                revision = firstWs.revision,
                            )
                        )
                        prefsStore.setActiveIdentity(data.user.id, firstWs.id)
                        SyncWorker.enqueue(appContext, data.user.id, firstWs.id)
                    }
                    _authState.value = AuthState.Authenticated
                    AuthResult.Success(data.user)
                } else {
                    AuthResult.Error("INVALID_RESPONSE", "Malformed login response")
                }
            }
            is AuthResult.Error -> r
            AuthResult.RequiresTwoFactor -> AuthResult.RequiresTwoFactor
        }
    }

    private suspend fun <T> runApi(
        call: suspend () -> Response<com.purushothaman.spendlog.core.network.ApiSuccessEnvelope<T>>,
    ): AuthResult<T> {
        return try {
            val resp = call()
            if (resp.isSuccessful) {
                val body = resp.body()?.data
                if (body != null) AuthResult.Success(body)
                else AuthResult.Error("EMPTY_BODY", "Empty server response")
            } else {
                val errBody = resp.errorBody()?.string().orEmpty()
                val parsed = runCatching { json.decodeFromString<ApiErrorEnvelope>(errBody) }.getOrNull()
                val code = parsed?.error?.code ?: "HTTP_${resp.code()}"
                if (code == "EMAIL_NOT_VERIFIED") {
                    _authState.value = AuthState.VerificationRequired
                }
                AuthResult.Error(
                    code = code,
                    message = parsed?.error?.message ?: "Request failed (${resp.code()})",
                    httpStatus = resp.code(),
                )
            }
        } catch (e: java.io.IOException) {
            AuthResult.Error("NETWORK_ERROR", e.message ?: "Network error")
        } catch (e: Exception) {
            AuthResult.Error("CLIENT_ERROR", e.message ?: "Unexpected client error")
        }
    }
}
