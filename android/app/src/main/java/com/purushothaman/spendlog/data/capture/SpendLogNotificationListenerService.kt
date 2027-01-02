package com.purushothaman.spendlog.data.capture

import android.app.Notification
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import com.purushothaman.spendlog.core.preferences.UserPreferencesStore
import dagger.hilt.android.AndroidEntryPoint
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import javax.inject.Inject

@AndroidEntryPoint
class SpendLogNotificationListenerService : NotificationListenerService() {
    @Inject
    lateinit var captureRepository: CaptureRepository

    @Inject
    lateinit var prefsStore: UserPreferencesStore

    private val serviceScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    override fun onNotificationPosted(sbn: StatusBarNotification?) {
        val notification = sbn?.notification ?: return
        val pkg = sbn.packageName ?: return
        if (!PaymentNotificationParser.isSupportedPackage(pkg)) return

        val extras = notification.extras ?: return
        val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString().orEmpty()
        val text = extras.getCharSequence(Notification.EXTRA_TEXT)?.toString().orEmpty()
        val parsed = PaymentNotificationParser.parseNotification(pkg, title, text, sbn.postTime) ?: return

        serviceScope.launch {
            val prefs = prefsStore.preferences.first()
            captureRepository.ingestParsedCapture(
                principalId = prefs.activePrincipalId,
                workspaceId = prefs.activeWorkspaceId,
                parsed = parsed,
                rawText = "$title: $text",
                capturedAtEpochMs = sbn.postTime,
            )
        }
    }

    override fun onDestroy() {
        super.onDestroy()
        serviceScope.cancel()
    }
}
