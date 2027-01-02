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
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.purushothaman.spendlog.core.database.ConflictEntity
import com.purushothaman.spendlog.core.designsystem.SpendLogCard
import com.purushothaman.spendlog.core.designsystem.SpendLogColors
import com.purushothaman.spendlog.core.preferences.UserPreferences
import com.purushothaman.spendlog.data.sync.SyncOutcome
import com.purushothaman.spendlog.data.sync.SyncRepository
import kotlinx.coroutines.launch

@Composable
fun SyncCenterScreen(
    principalId: String,
    workspaceId: String,
    pendingCount: Int,
    conflicts: List<ConflictEntity>,
    syncRepository: SyncRepository,
    onBack: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val scope = rememberCoroutineScope()
    var syncStatus by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }

    val isCloud = principalId != UserPreferences.PRINCIPAL_LOCAL && principalId != UserPreferences.PRINCIPAL_DEMO

    LazyColumn(
        modifier = modifier
            .fillMaxSize()
            .background(SpendLogColors.Canvas),
        contentPadding = PaddingValues(horizontal = 17.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        item {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                IconButton(onClick = onBack) {
                    Icon(Icons.AutoMirrored.Rounded.ArrowBack, contentDescription = "Back", tint = SpendLogColors.Ink)
                }
                Text("Sync Center", style = MaterialTheme.typography.headlineMedium, color = SpendLogColors.Ink)
            }
        }

        item {
            SpendLogCard {
                Text(
                    text = if (isCloud) "Cloud Synced ($workspaceId)" else "Offline Mode ($principalId)",
                    style = MaterialTheme.typography.titleMedium,
                    color = SpendLogColors.Ink,
                )
                Spacer(modifier = Modifier.height(6.dp))
                Text(
                    text = "Pending outbox operations: $pendingCount · Unresolved conflicts: ${conflicts.size}",
                    style = MaterialTheme.typography.bodyMedium,
                    color = SpendLogColors.InkSecondary,
                )
                if (syncStatus != null) {
                    Spacer(modifier = Modifier.height(8.dp))
                    Text(syncStatus!!, style = MaterialTheme.typography.bodyMedium, color = SpendLogColors.EmeraldAction)
                }
                Spacer(modifier = Modifier.height(12.dp))
                Button(
                    enabled = isCloud && !busy,
                    onClick = {
                        scope.launch {
                            busy = true
                            syncStatus = when (val res = syncRepository.syncWorkspace(principalId, workspaceId)) {
                                is SyncOutcome.Success -> "Synced: pushed ${res.pushed}, pulled ${res.pulled}, conflicts ${res.conflicts}"
                                is SyncOutcome.Error -> res.message
                            }
                            busy = false
                        }
                    },
                    modifier = Modifier.fillMaxWidth(),
                    colors = ButtonDefaults.buttonColors(containerColor = SpendLogColors.EmeraldAction),
                ) {
                    Text(if (isCloud) "Sync Now" else "Sign in to enable Cloud Sync")
                }
            }
        }

        conflicts.forEach { conflict ->
            item {
                SpendLogCard(containerColor = SpendLogColors.AmberSoft) {
                    Text(
                        text = "Conflict: ${conflict.entityType} (${conflict.entityId})",
                        style = MaterialTheme.typography.titleMedium,
                        color = SpendLogColors.Ink,
                    )
                    Spacer(modifier = Modifier.height(6.dp))
                    Text("Base: ${conflict.baseJson}", style = MaterialTheme.typography.bodyMedium, color = SpendLogColors.InkSecondary)
                    Text("This device: ${conflict.localJson}", style = MaterialTheme.typography.bodyMedium, color = SpendLogColors.Ink)
                    Text("Server (rev ${conflict.serverRevision}): ${conflict.serverJson}", style = MaterialTheme.typography.bodyMedium, color = SpendLogColors.Ink)
                    Spacer(modifier = Modifier.height(10.dp))
                    OutlinedButton(
                        onClick = {
                            scope.launch {
                                syncRepository.resolveConflictKeepServer(principalId, workspaceId, conflict.id)
                            }
                        },
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Text("Keep Server Value")
                    }
                }
            }
        }
    }
}
