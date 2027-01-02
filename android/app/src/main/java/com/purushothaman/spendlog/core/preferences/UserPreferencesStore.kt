package com.purushothaman.spendlog.core.preferences

import android.content.Context
import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.intPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map
import javax.inject.Inject
import javax.inject.Singleton

private val Context.dataStore: DataStore<Preferences> by preferencesDataStore(name = "spendlog_prefs")

data class UserPreferences(
    val activePrincipalId: String = PRINCIPAL_LOCAL,
    val activeWorkspaceId: String = "ws-local-personal",
    val maskAmounts: Boolean = false,
    val reducedMotion: Boolean = false,
    val biometricEnabled: Boolean = false,
    val lockTimeoutSeconds: Int = 60,
    val hideRecents: Boolean = true,
    val blockScreenshots: Boolean = false,
    val hasCompletedOnboarding: Boolean = false,
    val lastAuthenticatedPrincipalId: String = "",
    val lastAuthenticatedEmail: String = "",
    val lastVerifiedEpochMs: Long = 0L,
) {
    companion object {
        const val PRINCIPAL_LOCAL = "local"
        const val PRINCIPAL_DEMO = "demo"
    }
}

@Singleton
class UserPreferencesStore @Inject constructor(
    @ApplicationContext private val context: Context,
) {
    private object Keys {
        val PRINCIPAL_ID = stringPreferencesKey("active_principal_id")
        val WORKSPACE_ID = stringPreferencesKey("active_workspace_id")
        val MASK_AMOUNTS = booleanPreferencesKey("mask_amounts")
        val REDUCED_MOTION = booleanPreferencesKey("reduced_motion")
        val BIOMETRIC_ENABLED = booleanPreferencesKey("biometric_enabled")
        val LOCK_TIMEOUT_SEC = intPreferencesKey("lock_timeout_seconds")
        val HIDE_RECENTS = booleanPreferencesKey("hide_recents")
        val BLOCK_SCREENSHOTS = booleanPreferencesKey("block_screenshots")
        val ONBOARDING_DONE = booleanPreferencesKey("onboarding_done")
        val LAST_PRINCIPAL_ID = stringPreferencesKey("last_auth_principal_id")
        val LAST_EMAIL = stringPreferencesKey("last_auth_email")
        val LAST_VERIFIED_MS = androidx.datastore.preferences.core.longPreferencesKey("last_verified_epoch_ms")
    }

    val preferences: Flow<UserPreferences> = context.dataStore.data.map { prefs ->
        UserPreferences(
            activePrincipalId = prefs[Keys.PRINCIPAL_ID] ?: UserPreferences.PRINCIPAL_LOCAL,
            activeWorkspaceId = prefs[Keys.WORKSPACE_ID] ?: "ws-local-personal",
            maskAmounts = prefs[Keys.MASK_AMOUNTS] ?: false,
            reducedMotion = prefs[Keys.REDUCED_MOTION] ?: false,
            biometricEnabled = prefs[Keys.BIOMETRIC_ENABLED] ?: false,
            lockTimeoutSeconds = prefs[Keys.LOCK_TIMEOUT_SEC] ?: 60,
            hideRecents = prefs[Keys.HIDE_RECENTS] ?: true,
            blockScreenshots = prefs[Keys.BLOCK_SCREENSHOTS] ?: false,
            hasCompletedOnboarding = prefs[Keys.ONBOARDING_DONE] ?: false,
            lastAuthenticatedPrincipalId = prefs[Keys.LAST_PRINCIPAL_ID] ?: "",
            lastAuthenticatedEmail = prefs[Keys.LAST_EMAIL] ?: "",
            lastVerifiedEpochMs = prefs[Keys.LAST_VERIFIED_MS] ?: 0L,
        )
    }

    suspend fun setActiveIdentity(principalId: String, workspaceId: String) {
        context.dataStore.edit {
            it[Keys.PRINCIPAL_ID] = principalId
            it[Keys.WORKSPACE_ID] = workspaceId
        }
    }

    suspend fun setMaskAmounts(masked: Boolean) {
        context.dataStore.edit { it[Keys.MASK_AMOUNTS] = masked }
    }

    suspend fun setOnboardingCompleted(completed: Boolean) {
        context.dataStore.edit { it[Keys.ONBOARDING_DONE] = completed }
    }

    suspend fun recordAuthenticatedSession(principalId: String, email: String, verifiedAtEpochMs: Long) {
        context.dataStore.edit {
            it[Keys.LAST_PRINCIPAL_ID] = principalId
            it[Keys.LAST_EMAIL] = email
            it[Keys.LAST_VERIFIED_MS] = verifiedAtEpochMs
            it[Keys.ONBOARDING_DONE] = true
        }
    }

    suspend fun clearAuthenticatedSession() {
        context.dataStore.edit {
            it[Keys.LAST_PRINCIPAL_ID] = ""
            it[Keys.LAST_EMAIL] = ""
            it[Keys.LAST_VERIFIED_MS] = 0L
            it[Keys.ONBOARDING_DONE] = false
        }
    }

    suspend fun setSecuritySettings(
        biometricEnabled: Boolean,
        lockTimeoutSeconds: Int,
        hideRecents: Boolean,
        blockScreenshots: Boolean,
    ) {
        context.dataStore.edit {
            it[Keys.BIOMETRIC_ENABLED] = biometricEnabled
            it[Keys.LOCK_TIMEOUT_SEC] = lockTimeoutSeconds
            it[Keys.HIDE_RECENTS] = hideRecents
            it[Keys.BLOCK_SCREENSHOTS] = blockScreenshots
        }
    }
}
