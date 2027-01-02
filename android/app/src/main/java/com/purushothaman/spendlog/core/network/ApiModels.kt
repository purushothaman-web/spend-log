package com.purushothaman.spendlog.core.network

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonObject

@Serializable
data class ApiMeta(
    val requestId: String? = null,
    val watermark: String? = null,
)

@Serializable
data class ApiSuccessEnvelope<T>(
    val data: T,
    val meta: ApiMeta? = null,
)

@Serializable
data class ApiErrorBody(
    val code: String = "INTERNAL_ERROR",
    val message: String = "Request failed",
    val retryable: Boolean = false,
    val currentRevision: Int? = null,
)

@Serializable
data class ApiErrorEnvelope(
    val error: ApiErrorBody,
    val meta: ApiMeta? = null,
)

@Serializable
data class UserDto(
    val id: String,
    val email: String,
    val name: String = "",
    val avatar: String = "",
    val isVerified: Boolean = false,
    val totpEnabled: Boolean = false,
    val hasGoogleLinked: Boolean = false,
    val hasPassword: Boolean = true,
    val onboardingCompleted: Boolean = false,
    val onboardingSkipped: Boolean = false,
)

@Serializable
data class AuthLoginRequest(
    val email: String,
    val password: String,
    val totpCode: String? = null,
    val recoveryCode: String? = null,
)

@Serializable
data class AuthRegisterRequest(
    val email: String,
    val password: String,
    val name: String? = null,
)

@Serializable
data class GoogleTokenRequest(
    val idToken: String,
    val totpCode: String? = null,
    val recoveryCode: String? = null,
)

@Serializable
data class AuthLoginData(
    val token: String? = null,
    val user: UserDto? = null,
    val requiresTwoFactor: Boolean = false,
)

@Serializable
data class RefreshTokenData(
    val token: String,
)

@Serializable
data class MessageData(
    val message: String,
)

@Serializable
data class ProvidersData(
    val email: Boolean = true,
    val google: Boolean = false,
)

@Serializable
data class SessionDto(
    val id: String,
    val deviceLabel: String = "",
    val ipMasked: String = "",
    val lastActiveAt: String = "",
    val expiresAt: String = "",
)

@Serializable
data class SessionsListData(
    val sessions: List<SessionDto> = emptyList(),
)

@Serializable
data class TwoFactorSetupData(
    val secret: String,
    val otpauthUrl: String,
)

@Serializable
data class TwoFactorVerifyData(
    val totpEnabled: Boolean,
    val recoveryCodes: List<String> = emptyList(),
)

@Serializable
data class WorkspaceDto(
    val id: String,
    val name: String = "Personal",
    val currency: String = "INR",
    val timezone: String = "Asia/Kolkata",
    val cycleType: String = "calendar_month",
    val cycleAnchorDay: Int = 1,
    val persona: String = "salaried",
    val isDemo: Boolean = false,
    val revision: Int = 1,
)

@Serializable
data class WorkspacesListData(
    val workspaces: List<WorkspaceDto> = emptyList(),
)

@Serializable
data class CreateWorkspaceRequest(
    val name: String,
    val currency: String = "INR",
    val timezone: String = "Asia/Kolkata",
    val cycleType: String = "calendar_month",
    val cycleAnchorDay: Int = 1,
    val persona: String = "salaried",
)

@Serializable
data class WorkspaceSingleData(
    val workspace: WorkspaceDto,
)

@Serializable
data class SyncAccountDto(
    val id: String,
    val label: String,
    val type: String,
    val currency: String = "INR",
    val openingBalanceMinor: String,
    val openingDate: String = "2027-01-01",
    val archivedAt: String? = null,
    val revision: Int = 1,
)

@Serializable
data class SyncTransactionDto(
    val id: String,
    val accountId: String,
    val targetAccountId: String? = null,
    val kind: String,
    val amountMinor: String,
    val currency: String,
    val occurredOn: String,
    val merchant: String,
    val categoryId: String,
    val method: String = "other",
    val notes: String = "",
    val tags: List<String> = emptyList(),
    val deletedAt: String? = null,
    val revision: Int = 1,
)

@Serializable
data class SyncBudgetDto(
    val id: String,
    val cycleKey: String,
    val cycleType: String,
    val categoryId: String,
    val limitMinor: String,
    val rolloverEnabled: Boolean = false,
    val rolloverMinor: String = "0",
    val revision: Int = 1,
)

@Serializable
data class SyncGoalDto(
    val id: String,
    val name: String,
    val priority: Int = 1,
    val targetMinor: String,
    val currentMinor: String = "0",
    val deadlineOn: String,
    val isEmergencyFund: Boolean = false,
    val protectedReserve: Boolean = true,
    val revision: Int = 1,
)

@Serializable
data class SyncBootstrapData(
    val workspace: WorkspaceDto,
    val accounts: List<SyncAccountDto> = emptyList(),
    val transactions: List<SyncTransactionDto> = emptyList(),
    val budgets: List<SyncBudgetDto> = emptyList(),
    val goals: List<SyncGoalDto> = emptyList(),
    val watermarkSeq: Long = 0L,
)

@Serializable
data class SyncPushOpDto(
    val operationId: String,
    val entityId: String,
    val kind: String,
    val baseRevision: Int,
    val payload: JsonObject,
)

@Serializable
data class SyncPushRequest(
    val workspaceId: String,
    val operations: List<SyncPushOpDto>,
)

@Serializable
data class SyncPushResultDto(
    val operationId: String,
    val entityId: String,
    val status: String,
    val revision: Int,
    val reason: String? = null,
)

@Serializable
data class SyncPushData(
    val results: List<SyncPushResultDto> = emptyList(),
)

@Serializable
data class SyncChangeDto(
    val seq: Long,
    val entityType: String,
    val entityId: String,
    val operation: String,
    val revision: Int,
    val payload: JsonObject? = null,
)

@Serializable
data class SyncPullData(
    val changes: List<SyncChangeDto> = emptyList(),
    val nextSeq: Long = 0L,
    val hasMore: Boolean = false,
)
