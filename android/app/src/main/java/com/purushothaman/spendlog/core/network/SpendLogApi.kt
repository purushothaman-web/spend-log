package com.purushothaman.spendlog.core.network

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonObject
import retrofit2.Response
import retrofit2.http.Body
import retrofit2.http.DELETE
import retrofit2.http.GET
import retrofit2.http.HTTP
import retrofit2.http.POST
import retrofit2.http.Path
import retrofit2.http.Query

interface SpendLogApi {
    @GET("auth/providers")
    suspend fun getAuthProviders(): Response<ApiSuccessEnvelope<ProvidersData>>

    @POST("auth/register")
    suspend fun register(@Body body: AuthRegisterRequest): Response<ApiSuccessEnvelope<MessageData>>

    @POST("auth/resend-verification")
    suspend fun resendVerification(@Body body: Map<String, String>): Response<ApiSuccessEnvelope<MessageData>>

    @POST("auth/login")
    suspend fun login(@Body body: AuthLoginRequest): Response<ApiSuccessEnvelope<AuthLoginData>>

    @POST("auth/google")
    suspend fun loginWithGoogle(@Body body: GoogleTokenRequest): Response<ApiSuccessEnvelope<AuthLoginData>>

    @POST("auth/google/link")
    suspend fun linkGoogle(@Body body: GoogleTokenRequest): Response<ApiSuccessEnvelope<MessageData>>

    @POST("auth/google/unlink")
    suspend fun unlinkGoogle(): Response<ApiSuccessEnvelope<MessageData>>

    @POST("auth/refresh")
    suspend fun refresh(): Response<ApiSuccessEnvelope<RefreshTokenData>>

    @POST("auth/logout")
    suspend fun logout(): Response<ApiSuccessEnvelope<MessageData>>

    @POST("auth/forgot-password")
    suspend fun forgotPassword(@Body body: Map<String, String>): Response<ApiSuccessEnvelope<MessageData>>

    @GET("auth/me")
    suspend fun me(): Response<ApiSuccessEnvelope<Map<String, UserDto>>>

    @POST("auth/2fa/setup")
    suspend fun setup2fa(): Response<ApiSuccessEnvelope<TwoFactorSetupData>>

    @POST("auth/2fa/verify")
    suspend fun verify2fa(@Body body: Map<String, String>): Response<ApiSuccessEnvelope<TwoFactorVerifyData>>

    @POST("auth/2fa/disable")
    suspend fun disable2fa(@Body body: Map<String, String>): Response<ApiSuccessEnvelope<MessageData>>

    @GET("auth/sessions")
    suspend fun getSessions(): Response<ApiSuccessEnvelope<SessionsListData>>

    @DELETE("auth/sessions/{id}")
    suspend fun revokeSession(@Path("id") id: String): Response<ApiSuccessEnvelope<MessageData>>

    @HTTP(method = "DELETE", path = "auth/account", hasBody = true)
    suspend fun deleteAccount(@Body body: Map<String, String>): Response<ApiSuccessEnvelope<MessageData>>

    @GET("workspaces")
    suspend fun getWorkspaces(): Response<ApiSuccessEnvelope<WorkspacesListData>>

    @POST("workspaces")
    suspend fun createWorkspace(@Body body: CreateWorkspaceRequest): Response<ApiSuccessEnvelope<WorkspaceSingleData>>

    @GET("sync/bootstrap")
    suspend fun syncBootstrap(@Query("workspaceId") workspaceId: String): Response<ApiSuccessEnvelope<SyncBootstrapData>>

    @POST("sync/push")
    suspend fun syncPush(@Body body: SyncPushRequest): Response<ApiSuccessEnvelope<SyncPushData>>

    @GET("sync/pull")
    suspend fun syncPull(
        @Query("workspaceId") workspaceId: String,
        @Query("sinceSeq") sinceSeq: Long,
    ): Response<ApiSuccessEnvelope<SyncPullData>>

    @GET("backups/export")
    suspend fun exportBackup(@Query("workspaceId") workspaceId: String): Response<ApiSuccessEnvelope<JsonObject>>

    @POST("backups/restore")
    suspend fun restoreBackup(@Body body: JsonObject): Response<ApiSuccessEnvelope<JsonObject>>

    @POST("backups/selective-delete")
    suspend fun selectiveDelete(@Body body: JsonObject): Response<ApiSuccessEnvelope<JsonObject>>

    @POST("assistant/query")
    suspend fun queryAssistant(@Body body: AssistantQueryRequest): Response<ApiSuccessEnvelope<AssistantQueryData>>
}

@Serializable
data class AssistantQueryRequest(
    val workspaceId: String,
    val useGemini: Boolean = false,
    val question: String,
)

@Serializable
data class CitedTransactionDto(
    val id: String,
    val merchant: String,
    val occurredOn: String,
    val amountMinor: String,
    val categoryId: String,
)

@Serializable
data class AssistantQueryData(
    val intent: String = "summary",
    val answer: String,
    val explanation: String? = null,
    val citedTransactions: List<CitedTransactionDto> = emptyList(),
    val currency: String = "INR",
    val sampleSize: Int = 0,
    val totalEntries: Int = 0,
    val sampleLimited: Boolean = false,
)
