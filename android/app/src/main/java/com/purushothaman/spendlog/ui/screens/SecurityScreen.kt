package com.purushothaman.spendlog.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.purushothaman.spendlog.core.designsystem.SpendLogCard
import com.purushothaman.spendlog.core.designsystem.SpendLogColors
import com.purushothaman.spendlog.core.security.AppLockState

@Composable
fun SecurityScreen(
    lockState: AppLockState,
    onBack: () -> Unit,
    onUpdateSettings: (biometric: Boolean, timeoutSec: Int, hideRecents: Boolean, blockScreenshots: Boolean) -> Unit,
    onLockNow: () -> Unit,
    modifier: Modifier = Modifier,
) {
    LazyColumn(
        modifier = modifier
            .fillMaxSize()
            .background(SpendLogColors.Canvas),
        contentPadding = PaddingValues(horizontal = 17.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        item {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                IconButton(onClick = onBack) {
                    Icon(Icons.AutoMirrored.Rounded.ArrowBack, contentDescription = "Back", tint = SpendLogColors.Ink)
                }
                Text("Security & Privacy", style = MaterialTheme.typography.headlineMedium, color = SpendLogColors.Ink)
            }
        }

        item {
            SpendLogCard(containerColor = SpendLogColors.SoftMint) {
                Text("Local Database Encryption", style = MaterialTheme.typography.titleMedium, color = SpendLogColors.Ink)
                Spacer(modifier = Modifier.height(4.dp))
                Text(
                    "SQLCipher AES-256 active · Keystore-wrapped per-device key · Excluded from Android OS cloud backups.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = SpendLogColors.InkSecondary,
                )
            }
        }

        item {
            SpendLogCard {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text("Biometric / Device Lock", style = MaterialTheme.typography.titleMedium, color = SpendLogColors.Ink)
                        Text("Require unlock after background timeout", style = MaterialTheme.typography.bodyMedium, color = SpendLogColors.InkSecondary)
                    }
                    Switch(
                        checked = lockState.biometricEnabled,
                        onCheckedChange = {
                            onUpdateSettings(it, lockState.timeoutSeconds, lockState.hideRecents, lockState.blockScreenshots)
                        },
                    )
                }

                Spacer(modifier = Modifier.height(12.dp))
                Text("Auto-lock timeout", style = MaterialTheme.typography.labelLarge, color = SpendLogColors.Ink)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    listOf(0 to "Immediate", 60 to "1 min", 300 to "5 min").forEach { (sec, label) ->
                        FilterChip(
                            selected = lockState.timeoutSeconds == sec,
                            onClick = {
                                onUpdateSettings(lockState.biometricEnabled, sec, lockState.hideRecents, lockState.blockScreenshots)
                            },
                            label = { Text(label) },
                        )
                    }
                }

                Spacer(modifier = Modifier.height(12.dp))
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text("Block Screenshots", style = MaterialTheme.typography.titleMedium, color = SpendLogColors.Ink)
                        Text("Apply FLAG_SECURE on sensitive screens", style = MaterialTheme.typography.bodyMedium, color = SpendLogColors.InkSecondary)
                    }
                    Switch(
                        checked = lockState.blockScreenshots,
                        onCheckedChange = {
                            onUpdateSettings(lockState.biometricEnabled, lockState.timeoutSeconds, lockState.hideRecents, it)
                        },
                    )
                }

                Spacer(modifier = Modifier.height(14.dp))
                Button(
                    onClick = onLockNow,
                    modifier = Modifier.fillMaxWidth(),
                    colors = ButtonDefaults.buttonColors(containerColor = SpendLogColors.EmeraldAction),
                ) {
                    Icon(Icons.Rounded.Lock, contentDescription = null)
                    Text("  Lock App Now")
                }
            }
        }
    }
}
