package com.purushothaman.spendlog.ui.screens

import android.content.ComponentName
import android.content.Intent
import android.provider.Settings
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.purushothaman.spendlog.core.database.CapturedEventEntity
import com.purushothaman.spendlog.core.database.MerchantRuleEntity
import com.purushothaman.spendlog.core.designsystem.EmptyStateView
import com.purushothaman.spendlog.core.designsystem.SpendLogCard
import com.purushothaman.spendlog.core.designsystem.SpendLogColors
import com.purushothaman.spendlog.core.finance.FinanceEngine
import com.purushothaman.spendlog.data.capture.CaptureRepository
import com.purushothaman.spendlog.data.capture.EveningReviewWorker
import com.purushothaman.spendlog.data.capture.PaymentNotificationParser
import com.purushothaman.spendlog.data.capture.SpendLogNotificationListenerService
import kotlinx.coroutines.launch

@Composable
fun RulesScreen(
    principalId: String,
    workspaceId: String,
    rules: List<MerchantRuleEntity>,
    captureRepository: CaptureRepository,
    onBack: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    var pattern by remember { mutableStateOf("") }
    var category by remember { mutableStateOf("food") }
    var autoApprove by remember { mutableStateOf(false) }
    var errorMsg by remember { mutableStateOf<String?>(null) }

    LazyColumn(
        modifier = Modifier.fillMaxSize().background(SpendLogColors.Canvas),
        contentPadding = PaddingValues(horizontal = 17.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item { ScreenHeader(title = "Merchant Rules", onBack = onBack) }
        item {
            SpendLogCard {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Create Categorization Rule", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold)
                    OutlinedTextField(value = pattern, onValueChange = { pattern = it }, label = { Text("Merchant contains (e.g., Swiggy)") }, modifier = Modifier.fillMaxWidth(), singleLine = true)
                    OutlinedTextField(value = category, onValueChange = { category = it }, label = { Text("Category (food, travel, bills)") }, modifier = Modifier.fillMaxWidth(), singleLine = true)
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                        Text("Auto-approve UPI captures", style = MaterialTheme.typography.bodyMedium)
                        Switch(checked = autoApprove, onCheckedChange = { autoApprove = it })
                    }
                    errorMsg?.let { Text(it, color = SpendLogColors.Rose, style = MaterialTheme.typography.bodySmall) }
                    Button(
                        onClick = {
                            scope.launch {
                                runCatching {
                                    captureRepository.createMerchantRule(principalId, workspaceId, pattern, category, autoApprove = autoApprove)
                                    pattern = ""
                                    errorMsg = null
                                }.onFailure { errorMsg = it.message }
                            }
                        },
                        colors = ButtonDefaults.buttonColors(containerColor = SpendLogColors.EmeraldAction),
                        modifier = Modifier.fillMaxWidth(),
                    ) { Text("Save Rule") }
                }
            }
        }
        if (rules.isEmpty()) {
            item { EmptyStateView(title = "No merchant rules", description = "Add rules to auto-tag UPI notifications.") }
        } else {
            items(rules, key = { it.id }) { rule ->
                SpendLogCard {
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(rule.pattern, fontWeight = FontWeight.SemiBold)
                            Text("-> ${rule.categoryId} · ${rule.hitCount} matches${if (rule.autoApprove) " · Auto" else ""}", style = MaterialTheme.typography.bodySmall, color = SpendLogColors.InkSecondary)
                        }
                        OutlinedButton(onClick = { scope.launch { captureRepository.deleteMerchantRule(principalId, rule.id) } }) {
                            Text("Remove")
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun DetectionScreen(
    principalId: String,
    workspaceId: String,
    pendingCount: Int,
    captureRepository: CaptureRepository,
    onBack: () -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var statusNote by remember { mutableStateOf<String?>(null) }

    val listenerEnabled = remember {
        val enabled = Settings.Secure.getString(context.contentResolver, "enabled_notification_listeners").orEmpty()
        val cn = ComponentName(context, SpendLogNotificationListenerService::class.java).flattenToString()
        enabled.contains(cn)
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize().background(SpendLogColors.Canvas),
        contentPadding = PaddingValues(horizontal = 17.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item { ScreenHeader(title = "Payment Applications", onBack = onBack) }
        item {
            SpendLogCard {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Notification Listener Status", fontWeight = FontWeight.SemiBold)
                    Text(
                        if (listenerEnabled) "Active for Google Pay & PhonePe" else "Permission not granted yet",
                        color = if (listenerEnabled) SpendLogColors.EmeraldAction else SpendLogColors.InkSecondary,
                    )
                    Text("Pending review queue: $pendingCount", style = MaterialTheme.typography.bodySmall, color = SpendLogColors.InkSecondary)
                    Button(
                        onClick = {
                            context.startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                        },
                        colors = ButtonDefaults.buttonColors(containerColor = SpendLogColors.EmeraldAction),
                        modifier = Modifier.fillMaxWidth(),
                    ) { Text("Open Notification Access Settings") }
                }
            }
        }
        item {
            SpendLogCard {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Test GPay / PhonePe Parser", fontWeight = FontWeight.SemiBold)
                    OutlinedButton(
                        onClick = {
                            scope.launch {
                                val parsed = PaymentNotificationParser.parseNotification(
                                    PaymentNotificationParser.PKG_GPAY,
                                    "Google Pay",
                                    "Paid ₹180 to Saravana Bhavan via UPI",
                                    System.currentTimeMillis(),
                                )
                                if (parsed != null) {
                                    val added = captureRepository.ingestParsedCapture(principalId, workspaceId, parsed, "Simulated GPay")
                                    statusNote = if (added) "Queued ₹180 Saravana Bhavan in Evening Review" else "Deduplicated duplicate GPay alert"
                                }
                            }
                        },
                        modifier = Modifier.fillMaxWidth(),
                    ) { Text("Simulate GPay ₹180 Capture") }
                    statusNote?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = SpendLogColors.EmeraldAction) }
                }
            }
        }
    }
}

@Composable
fun EveningReviewScreen(
    principalId: String,
    workspaceId: String,
    captures: List<CapturedEventEntity>,
    masked: Boolean,
    captureRepository: CaptureRepository,
    onBack: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    fun fmt(m: Long) = if (masked) "₹••••" else FinanceEngine.formatMoneyDisplay(m)

    LazyColumn(
        modifier = Modifier.fillMaxSize().background(SpendLogColors.Canvas),
        contentPadding = PaddingValues(horizontal = 17.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item { ScreenHeader(title = "Evening Review (${captures.size})", onBack = onBack) }
        if (captures.isEmpty()) {
            item { EmptyStateView(title = "Inbox clear", description = "Captured GPay, PhonePe, voice, and QR entries awaiting approval appear here.") }
        } else {
            items(captures, key = { it.id }) { item ->
                SpendLogCard {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(item.merchant, fontWeight = FontWeight.SemiBold)
                                Text("${item.sourceApp.uppercase()} · ${item.categoryId}", style = MaterialTheme.typography.bodySmall, color = SpendLogColors.InkSecondary)
                            }
                            Text(fmt(item.amountMinor), fontWeight = FontWeight.Bold, color = SpendLogColors.EmeraldAction)
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            OutlinedButton(
                                onClick = { scope.launch { captureRepository.dismissCapture(principalId, item.id) } },
                                modifier = Modifier.weight(1f),
                            ) { Text("Dismiss") }
                            Button(
                                onClick = { scope.launch { captureRepository.approveCapture(principalId, workspaceId, item.id) } },
                                colors = ButtonDefaults.buttonColors(containerColor = SpendLogColors.EmeraldAction),
                                modifier = Modifier.weight(1f),
                            ) { Text("Approve") }
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun RemindersScreen(onBack: () -> Unit) {
    val context = LocalContext.current
    var enabled by remember { mutableStateOf(false) }

    LazyColumn(
        modifier = Modifier.fillMaxSize().background(SpendLogColors.Canvas),
        contentPadding = PaddingValues(horizontal = 17.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item { ScreenHeader(title = "Reminders", onBack = onBack) }
        item {
            SpendLogCard {
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text("Daily Evening Review", fontWeight = FontWeight.SemiBold)
                        Text("Reminds you when captured UPI entries are waiting", style = MaterialTheme.typography.bodySmall, color = SpendLogColors.InkSecondary)
                    }
                    Switch(
                        checked = enabled,
                        onCheckedChange = { checked ->
                            enabled = checked
                            if (checked) EveningReviewWorker.scheduleDaily(context) else EveningReviewWorker.cancel(context)
                        },
                    )
                }
            }
        }
    }
}

@Composable
fun WidgetsScreen(masked: Boolean, onToggleMask: () -> Unit, onBack: () -> Unit) {
    LazyColumn(
        modifier = Modifier.fillMaxSize().background(SpendLogColors.Canvas),
        contentPadding = PaddingValues(horizontal = 17.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item { ScreenHeader(title = "Home Screen Widgets", onBack = onBack) }
        item {
            SpendLogCard {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("SpendLog Glance Widget", fontWeight = FontWeight.SemiBold)
                    Text("Pin SpendLog from your launcher widget picker to view safe daily allowance at a glance.", style = MaterialTheme.typography.bodySmall, color = SpendLogColors.InkSecondary)
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                        Text("Mask amounts on widget", style = MaterialTheme.typography.bodyMedium)
                        Switch(checked = masked, onCheckedChange = { onToggleMask() })
                    }
                }
            }
        }
    }
}
