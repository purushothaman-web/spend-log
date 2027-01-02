package com.purushothaman.spendlog.core.security

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import javax.inject.Inject
import javax.inject.Singleton

data class AppLockState(
    val isLocked: Boolean = false,
    val biometricEnabled: Boolean = false,
    val timeoutSeconds: Int = 60,
    val hideRecents: Boolean = true,
    val blockScreenshots: Boolean = false,
)

@Singleton
class AppLockManager @Inject constructor() {
    private val _state = MutableStateFlow(AppLockState())
    val state: StateFlow<AppLockState> = _state.asStateFlow()

    private var lastBackgroundedEpochMs: Long = 0L

    fun configure(
        biometricEnabled: Boolean,
        timeoutSeconds: Int,
        hideRecents: Boolean,
        blockScreenshots: Boolean,
    ) {
        _state.value = _state.value.copy(
            biometricEnabled = biometricEnabled,
            timeoutSeconds = timeoutSeconds,
            hideRecents = hideRecents,
            blockScreenshots = blockScreenshots,
        )
    }

    fun lockNow() {
        _state.value = _state.value.copy(isLocked = true)
    }

    fun unlock() {
        _state.value = _state.value.copy(isLocked = false)
    }

    fun onBackgrounded(nowMs: Long = System.currentTimeMillis()) {
        lastBackgroundedEpochMs = nowMs
    }

    fun onForegrounded(nowMs: Long = System.currentTimeMillis()) {
        val current = _state.value
        if (!current.biometricEnabled) return
        if (lastBackgroundedEpochMs == 0L) {
            _state.value = current.copy(isLocked = true)
            return
        }
        val elapsedSec = (nowMs - lastBackgroundedEpochMs) / 1000L
        if (elapsedSec >= current.timeoutSeconds) {
            _state.value = current.copy(isLocked = true)
        }
    }
}
