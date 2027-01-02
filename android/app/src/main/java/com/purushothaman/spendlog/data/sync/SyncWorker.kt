package com.purushothaman.spendlog.data.sync

import android.content.Context
import androidx.hilt.work.HiltWorker
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import com.purushothaman.spendlog.core.preferences.UserPreferences
import com.purushothaman.spendlog.core.preferences.UserPreferencesStore
import dagger.assisted.Assisted
import dagger.assisted.AssistedInject
import kotlinx.coroutines.flow.first

@HiltWorker
class SyncWorker @AssistedInject constructor(
    @Assisted appContext: Context,
    @Assisted workerParams: WorkerParameters,
    private val syncRepository: SyncRepository,
    private val prefsStore: UserPreferencesStore,
) : CoroutineWorker(appContext, workerParams) {

    override suspend fun doWork(): Result {
        val prefs = prefsStore.preferences.first()
        val principal = prefs.activePrincipalId
        val expectedPrincipal = inputData.getString(KEY_PRINCIPAL_ID).orEmpty()
        val targetWorkspace = inputData.getString(KEY_WORKSPACE_ID).orEmpty().ifBlank { prefs.activeWorkspaceId }

        if (principal.isBlank() ||
            principal == UserPreferences.PRINCIPAL_LOCAL ||
            principal == UserPreferences.PRINCIPAL_DEMO ||
            (expectedPrincipal.isNotBlank() && expectedPrincipal != principal)
        ) {
            return Result.success()
        }

        return when (val out = syncRepository.syncWorkspace(principal, targetWorkspace)) {
            is SyncOutcome.Success -> Result.success()
            is SyncOutcome.Error -> if (out.authRevoked) Result.failure() else Result.retry()
        }
    }

    companion object {
        const val KEY_PRINCIPAL_ID = "principalId"
        const val KEY_WORKSPACE_ID = "workspaceId"
        const val TAG_ACCOUNT_SYNC = "spendlog_account_sync"

        fun enqueue(context: Context, principalId: String, workspaceId: String) {
            if (principalId.isBlank() ||
                workspaceId.isBlank() ||
                principalId == UserPreferences.PRINCIPAL_LOCAL ||
                principalId == UserPreferences.PRINCIPAL_DEMO
            ) return
            runCatching {
                val req = OneTimeWorkRequestBuilder<SyncWorker>()
                    .setConstraints(
                        Constraints.Builder()
                            .setRequiredNetworkType(NetworkType.CONNECTED)
                            .build()
                    )
                    .addTag(TAG_ACCOUNT_SYNC)
                    .addTag("ws_${principalId}_${workspaceId}")
                    .setInputData(
                        workDataOf(
                            KEY_PRINCIPAL_ID to principalId,
                            KEY_WORKSPACE_ID to workspaceId,
                        )
                    )
                    .build()

                WorkManager.getInstance(context).enqueueUniqueWork(
                    "spendlog_sync_${principalId}_${workspaceId}",
                    ExistingWorkPolicy.REPLACE,
                    req,
                )
            }
        }
    }
}
