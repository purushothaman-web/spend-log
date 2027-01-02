package com.purushothaman.spendlog

import android.content.Intent
import androidx.activity.viewModels
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.view.WindowManager
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.material3.windowsizeclass.ExperimentalMaterial3WindowSizeClassApi
import androidx.compose.material3.windowsizeclass.WindowWidthSizeClass
import androidx.compose.material3.windowsizeclass.calculateWindowSizeClass
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import androidx.fragment.app.FragmentActivity
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.lifecycleScope
import com.purushothaman.spendlog.core.database.SpendLogDao
import com.purushothaman.spendlog.core.designsystem.SpendLogTheme
import com.purushothaman.spendlog.core.preferences.UserPreferencesStore
import com.purushothaman.spendlog.core.security.AppLockManager
import com.purushothaman.spendlog.data.auth.AuthRepository
import com.purushothaman.spendlog.data.auth.AuthState
import com.purushothaman.spendlog.data.capture.CaptureRepository
import com.purushothaman.spendlog.data.intelligence.IntelligenceRepository
import com.purushothaman.spendlog.data.ledger.LedgerRepository
import com.purushothaman.spendlog.data.planning.PlanningRepository
import com.purushothaman.spendlog.data.portability.PortabilityRepository
import com.purushothaman.spendlog.data.sync.SyncRepository
import com.purushothaman.spendlog.data.sync.SyncWorker
import com.purushothaman.spendlog.data.updates.UpdateRepository
import com.purushothaman.spendlog.navigation.SpendLogRoute
import com.purushothaman.spendlog.ui.shell.SpendLogShell
import dagger.hilt.android.AndroidEntryPoint
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import javax.inject.Inject

sealed class ExternalAction {
    data class OpenRoute(val route: SpendLogRoute) : ExternalAction()
    data class OpenQuickAdd(val presetText: String? = null, val receiptUri: Uri? = null) : ExternalAction()
}

// Retain an unconsumed request across rotation without saving financial content to disk.
class EntryRequest : androidx.lifecycle.ViewModel() {
    val action = MutableStateFlow<ExternalAction?>(null)
}

@AndroidEntryPoint
class MainActivity : FragmentActivity() {
    @Inject
    lateinit var appLockManager: AppLockManager

    @Inject
    lateinit var authRepository: AuthRepository

    @Inject
    lateinit var syncRepository: SyncRepository

    @Inject
    lateinit var prefsStore: UserPreferencesStore

    @Inject
    lateinit var dao: SpendLogDao

    @Inject
    lateinit var ledgerRepository: LedgerRepository

    @Inject
    lateinit var planningRepository: PlanningRepository

    @Inject
    lateinit var captureRepository: CaptureRepository

    @Inject
    lateinit var portabilityRepository: PortabilityRepository

    @Inject
    lateinit var intelligenceRepository: IntelligenceRepository

    @Inject
    lateinit var updateRepository: UpdateRepository

    private val entryRequest by viewModels<EntryRequest>()
    private val pendingExternalAction get() = entryRequest.action

    @OptIn(ExperimentalMaterial3WindowSizeClassApi::class)
    override fun onCreate(savedInstanceState: Bundle?) {
        installSplashScreen()
        super.onCreate(savedInstanceState)
        if (savedInstanceState == null) handleIncomingIntent(intent)
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.light(
                android.graphics.Color.TRANSPARENT,
                android.graphics.Color.TRANSPARENT,
            ),
            navigationBarStyle = SystemBarStyle.light(
                android.graphics.Color.TRANSPARENT,
                android.graphics.Color.TRANSPARENT,
            ),
        )

        val animScale = runCatching {
            Settings.Global.getFloat(contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f)
        }.getOrDefault(1f)
        val reducedMotion = animScale <= 0f

        lifecycleScope.launch {
            val prefs = prefsStore.preferences.first()
            appLockManager.configure(
                biometricEnabled = prefs.biometricEnabled,
                timeoutSeconds = prefs.lockTimeoutSeconds,
                hideRecents = prefs.hideRecents,
                blockScreenshots = prefs.blockScreenshots,
            )
            if (prefs.biometricEnabled && prefs.lastAuthenticatedPrincipalId.isNotBlank()) {
                appLockManager.lockNow()
            }
            authRepository.restoreSession()
        }

        setContent {
            val windowSize = calculateWindowSizeClass(this)
            val useRail = windowSize.widthSizeClass != WindowWidthSizeClass.Compact
            val lockState by appLockManager.state.collectAsStateWithLifecycle()

            LaunchedEffect(lockState.blockScreenshots, lockState.hideRecents) {
                val needSecureFlag = lockState.blockScreenshots || (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU && lockState.hideRecents)
                if (needSecureFlag) {
                    window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
                } else {
                    window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
                }
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    setRecentsScreenshotEnabled(!lockState.hideRecents)
                }
            }

            SpendLogTheme {
                SpendLogShell(
                    useRail = useRail,
                    reducedMotion = reducedMotion,
                    appLockManager = appLockManager,
                    authRepository = authRepository,
                    syncRepository = syncRepository,
                    prefsStore = prefsStore,
                    dao = dao,
                    ledgerRepository = ledgerRepository,
                    planningRepository = planningRepository,
                    captureRepository = captureRepository,
                    portabilityRepository = portabilityRepository,
                    intelligenceRepository = intelligenceRepository,
                    updateRepository = updateRepository,
                    activity = this,
                    pendingExternalAction = pendingExternalAction,
                    onConsumeExternalAction = { pendingExternalAction.value = null },
                )
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleIncomingIntent(intent)
    }

    private fun handleIncomingIntent(incoming: Intent?) {
        if (incoming == null) return
        when (incoming.action) {
            Intent.ACTION_SEND -> {
                val type = incoming.type.orEmpty()
                if (type.startsWith("text/")) {
                    val sharedText = incoming.getStringExtra(Intent.EXTRA_TEXT)?.trim()?.take(500)
                    if (!sharedText.isNullOrBlank()) {
                        pendingExternalAction.value = ExternalAction.OpenQuickAdd(presetText = sharedText)
                    }
                } else if (type.startsWith("image/")) {
                    @Suppress("DEPRECATION")
                    val uri = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                        incoming.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
                    } else {
                        incoming.getParcelableExtra(Intent.EXTRA_STREAM)
                    }
                    if (uri?.scheme == "content" && uri.authority != "$packageName.fileprovider") {
                        pendingExternalAction.value = ExternalAction.OpenQuickAdd(receiptUri = uri)
                    }
                }
            }
            else -> {
                when (incoming.getStringExtra("spendlog_action")) {
                    "quick_add" -> pendingExternalAction.value = ExternalAction.OpenQuickAdd()
                    "activity" -> pendingExternalAction.value = ExternalAction.OpenRoute(SpendLogRoute.Activity)
                    "plan" -> pendingExternalAction.value = ExternalAction.OpenRoute(SpendLogRoute.Plan)
                    "evening" -> pendingExternalAction.value = ExternalAction.OpenRoute(SpendLogRoute.Evening)
                }
            }
        }
    }

    override fun onStart() {
        super.onStart()
        appLockManager.onForegrounded()
        if (authRepository.authState.value == AuthState.Authenticated) {
            lifecycleScope.launch {
                val prefs = prefsStore.preferences.first()
                SyncWorker.enqueue(this@MainActivity, prefs.activePrincipalId, prefs.activeWorkspaceId)
            }
        }
    }

    override fun onStop() {
        super.onStop()
        appLockManager.onBackgrounded()
    }
}
