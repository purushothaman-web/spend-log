package com.purushothaman.spendlog.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.purushothaman.spendlog.core.designsystem.EmptyStateView
import com.purushothaman.spendlog.core.designsystem.SpendLogCard
import com.purushothaman.spendlog.core.designsystem.SpendLogColors
import com.purushothaman.spendlog.core.finance.FinanceEngine
import com.purushothaman.spendlog.data.intelligence.AssistantReply
import com.purushothaman.spendlog.data.intelligence.HealthScoreState
import com.purushothaman.spendlog.data.intelligence.InsightsState
import com.purushothaman.spendlog.data.intelligence.IntelligenceRepository
import com.purushothaman.spendlog.data.intelligence.MonthlyReplayState
import kotlinx.coroutines.launch

@Composable
fun InsightsScreen(
    insights: InsightsState,
    masked: Boolean,
    onBack: () -> Unit,
) {
    fun fmt(m: Long) = if (masked) "₹••••" else FinanceEngine.formatMoneyDisplay(m)

    LazyColumn(
        modifier = Modifier.fillMaxSize().background(SpendLogColors.Canvas),
        contentPadding = PaddingValues(horizontal = 17.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item { ScreenHeader(title = "Spending Insights", onBack = onBack) }
        item {
            SpendLogCard {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("Total Spent: ${fmt(insights.totalSpentMinor)}", fontWeight = FontWeight.Bold)
                    Text("Average Expense: ${fmt(insights.averageExpenseMinor)}", color = SpendLogColors.InkSecondary)
                    Text("Top Category: ${insights.topCategory} · Top Merchant: ${insights.topMerchant}", color = SpendLogColors.InkSecondary)
                    Text("Weekday ${fmt(insights.weekdaySpendMinor)} · Weekend ${fmt(insights.weekendSpendMinor)}", style = MaterialTheme.typography.bodySmall, color = SpendLogColors.InkSecondary)
                }
            }
        }
        if (insights.categories.isEmpty()) {
            item { EmptyStateView(title = "No spending data yet", description = "Add expenses to see category distribution and anomalies.") }
        } else {
            items(insights.categories, key = { it.categoryId }) { slice ->
                SpendLogCard {
                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text(slice.categoryId.replaceFirstChar { it.uppercase() }, fontWeight = FontWeight.SemiBold)
                            Text("${fmt(slice.totalMinor)} (${slice.sharePercent}%)", fontWeight = FontWeight.SemiBold)
                        }
                        LinearProgressIndicator(
                            progress = { (slice.sharePercent / 100f).coerceIn(0f, 1f) },
                            modifier = Modifier.fillMaxWidth().height(8.dp).clip(RoundedCornerShape(4.dp)),
                            color = SpendLogColors.EmeraldAction,
                        )
                    }
                }
            }
        }
    }
}

@Composable
fun HealthScreen(
    health: HealthScoreState,
    masked: Boolean,
    onBack: () -> Unit,
) {
    fun fmt(m: Long) = if (masked) "₹••••" else FinanceEngine.formatMoneyDisplay(m)

    LazyColumn(
        modifier = Modifier.fillMaxSize().background(SpendLogColors.Canvas),
        contentPadding = PaddingValues(horizontal = 17.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item { ScreenHeader(title = "Financial Health", onBack = onBack) }
        item {
            SpendLogCard {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Health Score", style = MaterialTheme.typography.labelLarge, color = SpendLogColors.InkSecondary)
                    Text(
                        "${health.score} / 100 (${health.grade})",
                        style = MaterialTheme.typography.headlineMedium,
                        fontWeight = FontWeight.Bold,
                        color = if (health.score >= 65) SpendLogColors.EmeraldAction else SpendLogColors.Rose,
                    )
                    LinearProgressIndicator(
                        progress = { (health.score / 100f).coerceIn(0f, 1f) },
                        modifier = Modifier.fillMaxWidth().height(10.dp).clip(RoundedCornerShape(5.dp)),
                        color = if (health.score >= 65) SpendLogColors.EmeraldAction else SpendLogColors.Rose,
                    )
                    Text("Savings Rate: ${health.savingsRatePercent}%", fontWeight = FontWeight.SemiBold)
                    Text("Liquid Balance: ${fmt(health.liquidMinor)}", color = SpendLogColors.InkSecondary)
                    Text("Protected Reserves: ${fmt(health.protectedReserveMinor)}", color = SpendLogColors.InkSecondary)
                    Text("Outstanding Debt: ${fmt(health.debtMinor)}", color = SpendLogColors.InkSecondary)
                }
            }
        }
    }
}

@Composable
fun ReplayScreen(
    replay: MonthlyReplayState,
    masked: Boolean,
    onBack: () -> Unit,
) {
    fun fmt(m: Long) = if (masked) "₹••••" else FinanceEngine.formatMoneyDisplay(m)

    LazyColumn(
        modifier = Modifier.fillMaxSize().background(SpendLogColors.Canvas),
        contentPadding = PaddingValues(horizontal = 17.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item { ScreenHeader(title = "Monthly Replay (${replay.cycleKey})", onBack = onBack) }
        item {
            SpendLogCard {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Cycle Summary", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                    Text("Income: ${fmt(replay.incomeMinor)}", color = SpendLogColors.EmeraldAction, fontWeight = FontWeight.SemiBold)
                    Text("Expenses: ${fmt(replay.expenseMinor)}", color = SpendLogColors.Rose, fontWeight = FontWeight.SemiBold)
                    Text("Net Saved: ${fmt(replay.netSavedMinor)}", fontWeight = FontWeight.Bold)
                    Text("Transactions logged: ${replay.transactionCount}", color = SpendLogColors.InkSecondary)
                    Text("Top Category: ${replay.topCategory}", color = SpendLogColors.InkSecondary)
                    Text("Top Merchant: ${replay.topMerchant}", color = SpendLogColors.InkSecondary)
                }
            }
        }
    }
}

@Composable
fun AssistantScreen(
    principalId: String,
    workspaceId: String,
    intelligenceRepository: IntelligenceRepository,
    onBack: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    var question by remember { mutableStateOf("How is my spending this month?") }
    var useGemini by remember { mutableStateOf(false) }
    var reply by remember { mutableStateOf<AssistantReply?>(null) }
    var loading by remember { mutableStateOf(false) }

    LazyColumn(
        modifier = Modifier.fillMaxSize().background(SpendLogColors.Canvas),
        contentPadding = PaddingValues(horizontal = 17.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item { ScreenHeader(title = "SpendLog Assistant", onBack = onBack) }
        item {
            SpendLogCard {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        value = question,
                        onValueChange = { question = it },
                        label = { Text("Ask about your finances") },
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text("Include Gemini AI explanation", fontWeight = FontWeight.SemiBold)
                            Text("Calculations remain deterministic; only topic summary is sent when opted in.", style = MaterialTheme.typography.bodySmall, color = SpendLogColors.InkSecondary)
                        }
                        Switch(checked = useGemini, onCheckedChange = { useGemini = it })
                    }
                    Button(
                        onClick = {
                            if (question.isBlank() || loading) return@Button
                            loading = true
                            scope.launch {
                                reply = intelligenceRepository.askAssistant(principalId, workspaceId, question, useGemini)
                                loading = false
                            }
                        },
                        colors = ButtonDefaults.buttonColors(containerColor = SpendLogColors.EmeraldAction),
                        modifier = Modifier.fillMaxWidth(),
                    ) { Text(if (loading) "Analyzing..." else "Ask SpendLog") }
                }
            }
        }
        reply?.let { r ->
            item {
                SpendLogCard {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text("Answer (${r.source})", fontWeight = FontWeight.Bold, color = SpendLogColors.EmeraldAction)
                        Text(r.answer, style = MaterialTheme.typography.bodyMedium)
                        r.explanation?.let {
                            Text("AI Note: $it", style = MaterialTheme.typography.bodySmall, color = SpendLogColors.InkSecondary)
                        }
                        Text(
                            "Sample size: ${r.sampleSize} of ${r.totalEntries} entries${if (r.sampleLimited) " (capped at recent 100)" else ""}",
                            style = MaterialTheme.typography.bodySmall,
                            color = SpendLogColors.InkSecondary,
                        )
                    }
                }
            }
        }
    }
}
