package com.purushothaman.spendlog.ui.screens

import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.purushothaman.spendlog.BuildConfig
import com.purushothaman.spendlog.core.designsystem.SpendLogCard
import com.purushothaman.spendlog.core.designsystem.SpendLogColors
import com.purushothaman.spendlog.data.updates.UpdateCheckResult
import com.purushothaman.spendlog.data.updates.UpdateRepository
import kotlinx.coroutines.launch

@Composable
fun UpdatesScreen(
    updateRepository: UpdateRepository,
    onBack: () -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var checking by remember { mutableStateOf(false) }
    var result by remember { mutableStateOf<UpdateCheckResult?>(null) }
    var errorMsg by remember { mutableStateOf<String?>(null) }

    LazyColumn(
        modifier = Modifier.fillMaxSize().background(SpendLogColors.Canvas),
        contentPadding = PaddingValues(horizontal = 17.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item { ScreenHeader(title = "Application Updates", onBack = onBack) }
        item {
            SpendLogCard {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Installed Version: ${BuildConfig.VERSION_NAME}", fontWeight = FontWeight.SemiBold)
                    Text("Channel: GitHub Releases (purushothaman-web/spend-log)", style = MaterialTheme.typography.bodySmall, color = SpendLogColors.InkSecondary)
                    Button(
                        onClick = {
                            if (checking) return@Button
                            checking = true
                            errorMsg = null
                            scope.launch {
                                updateRepository.checkLatestRelease()
                                    .onSuccess { result = it }
                                    .onFailure { errorMsg = it.message ?: "Unable to check updates" }
                                checking = false
                            }
                        },
                        colors = ButtonDefaults.buttonColors(containerColor = SpendLogColors.EmeraldAction),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Text(if (checking) "Checking GitHub Releases..." else "Check for Updates")
                    }
                    errorMsg?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = SpendLogColors.Rose) }
                }
            }
        }
        result?.let { r ->
            item {
                SpendLogCard {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text(
                            if (r.hasUpdate) "Update Available: ${r.latestVersion}" else "Up to date (${r.latestVersion})",
                            fontWeight = FontWeight.Bold,
                            color = if (r.hasUpdate) SpendLogColors.EmeraldAction else SpendLogColors.Ink,
                        )
                        if (r.releaseNotes.isNotBlank()) {
                            Text(r.releaseNotes, style = MaterialTheme.typography.bodySmall, color = SpendLogColors.InkSecondary)
                        }
                        r.sha256Hint?.let {
                            Text("SHA-256: $it", style = MaterialTheme.typography.bodySmall, color = SpendLogColors.InkSecondary)
                        }
                        val targetUrl = r.apkDownloadUrl ?: r.releaseUrl
                        if (targetUrl.isNotBlank()) {
                            OutlinedButton(
                                onClick = {
                                    context.startActivity(
                                        Intent(Intent.ACTION_VIEW, Uri.parse(targetUrl))
                                            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                                    )
                                },
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Text(if (r.apkDownloadUrl != null) "Download APK" else "Open Release Page")
                            }
                        }
                    }
                }
            }
        }
    }
}
