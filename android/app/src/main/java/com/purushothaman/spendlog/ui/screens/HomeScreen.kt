package com.purushothaman.spendlog.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowForward
import androidx.compose.material.icons.automirrored.rounded.ReceiptLong
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.Inbox
import androidx.compose.material.icons.rounded.Mic
import androidx.compose.material.icons.rounded.Notifications
import androidx.compose.material.icons.rounded.QrCodeScanner
import androidx.compose.material.icons.rounded.SwapHoriz
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.purushothaman.spendlog.core.designsystem.EmptyStateView
import com.purushothaman.spendlog.core.designsystem.HeroBalanceCard
import com.purushothaman.spendlog.core.designsystem.SpendLogCard
import com.purushothaman.spendlog.core.designsystem.SpendLogColors
import com.purushothaman.spendlog.core.designsystem.SpendLogRibbonLogo
import com.purushothaman.spendlog.core.finance.FinanceEngine
import com.purushothaman.spendlog.data.ledger.HomeDashboardState
import com.purushothaman.spendlog.navigation.SpendLogRoute

@Composable
fun HomeScreen(
    dashboard: HomeDashboardState,
    masked: Boolean,
    onToggleMask: () -> Unit,
    onNavigate: (SpendLogRoute) -> Unit,
    onOpenQuickAdd: (String?) -> Unit,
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
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    SpendLogRibbonLogo(size = 30.dp)
                    Text(
                        text = "SpendLog",
                        style = MaterialTheme.typography.titleLarge.copy(fontWeight = FontWeight.Bold),
                        color = SpendLogColors.Ink,
                    )
                }
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Surface(shape = CircleShape, color = SpendLogColors.Surface) {
                        IconButton(onClick = { onNavigate(SpendLogRoute.Reminders) }) {
                            Icon(
                                imageVector = Icons.Rounded.Notifications,
                                contentDescription = "Reminders and notifications",
                                tint = SpendLogColors.Ink,
                            )
                        }
                    }
                    Box(
                        modifier = Modifier
                            .size(42.dp)
                            .clip(CircleShape)
                            .background(SpendLogColors.SoftMint)
                            .clickable { onNavigate(SpendLogRoute.Profile) },
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            text = dashboard.workspaceName.take(1).uppercase(),
                            style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.Bold),
                            color = SpendLogColors.EmeraldAction,
                        )
                    }
                }
            }
        }

        item {
            HeroBalanceCard(
                workspaceDateLabel = "${dashboard.workspaceName} · ${dashboard.currency}",
                balanceDisplay = FinanceEngine.formatMoneyDisplay(dashboard.totalBalanceMinor, dashboard.currency),
                paydayLabel = "${dashboard.daysRemaining} days left in cycle",
                dailyAllowanceDisplay = FinanceEngine.formatMoneyDisplay(dashboard.dailyAllowanceMinor, dashboard.currency),
                spentThisMonthDisplay = FinanceEngine.formatMoneyDisplay(dashboard.spentThisMonthMinor, dashboard.currency),
                masked = masked,
                onToggleMask = onToggleMask,
                onOpenAccounts = { onNavigate(SpendLogRoute.Accounts) },
                onOpenMonthlySpend = { onNavigate(SpendLogRoute.Activity) },
            )
        }

        item {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                QuickTile("Scan", Icons.Rounded.QrCodeScanner, SpendLogColors.SoftMint, SpendLogColors.EmeraldAction) {
                    onNavigate(SpendLogRoute.Imports)
                }
                QuickTile("Voice", Icons.Rounded.Mic, SpendLogColors.IndigoSoft, SpendLogColors.Indigo) {
                    onOpenQuickAdd(null)
                }
                QuickTile("Transfer", Icons.Rounded.SwapHoriz, SpendLogColors.AmberSoft, SpendLogColors.Amber) {
                    onOpenQuickAdd("Transfer")
                }
                QuickTile("Ask", Icons.Rounded.AutoAwesome, SpendLogColors.SoftMint, SpendLogColors.EmeraldAction) {
                    onNavigate(SpendLogRoute.Assistant)
                }
            }
        }

        item {
            SpendLogCard(
                containerColor = SpendLogColors.SoftMint,
                onClick = { onNavigate(SpendLogRoute.Detection) },
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        Box(
                            modifier = Modifier
                                .size(40.dp)
                                .clip(CircleShape)
                                .background(SpendLogColors.Surface),
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(Icons.Rounded.Inbox, contentDescription = null, tint = SpendLogColors.EmeraldAction)
                        }
                        Column {
                            Text("Payment review inbox", style = MaterialTheme.typography.titleMedium, color = SpendLogColors.Ink)
                            Text("Google Pay · PhonePe · Evening review", style = MaterialTheme.typography.bodyMedium, color = SpendLogColors.InkSecondary)
                        }
                    }
                    Icon(Icons.AutoMirrored.Rounded.ArrowForward, contentDescription = "Open payment review", tint = SpendLogColors.Ink)
                }
            }
        }

        item {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text("Quick add", style = MaterialTheme.typography.titleMedium, color = SpendLogColors.Ink)
                    Text(
                        text = "All shortcuts",
                        style = MaterialTheme.typography.labelLarge,
                        color = SpendLogColors.EmeraldAction,
                        modifier = Modifier.clickable { onNavigate(SpendLogRoute.Widgets) },
                    )
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    QuickChip("Tea ₹20") { onOpenQuickAdd("Tea|20") }
                    QuickChip("Metro ₹100") { onOpenQuickAdd("Metro|100") }
                    QuickChip("+ New") { onOpenQuickAdd(null) }
                }
            }
        }

        item {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text("Recent activity", style = MaterialTheme.typography.titleMedium, color = SpendLogColors.Ink)
                    Text(
                        text = "View all",
                        style = MaterialTheme.typography.labelLarge,
                        color = SpendLogColors.EmeraldAction,
                        modifier = Modifier.clickable { onNavigate(SpendLogRoute.Activity) },
                    )
                }

                if (dashboard.recentTransactions.isEmpty()) {
                    EmptyStateView(
                        title = "No transactions yet",
                        description = "Tap + below to record your first expense, income, or transfer.",
                        actionLabel = "Add Transaction",
                        onAction = { onOpenQuickAdd(null) },
                    )
                } else {
                    SpendLogCard {
                        dashboard.recentTransactions.take(5).forEachIndexed { idx, tx ->
                            val signed = when (tx.kind) {
                                "income", "refund", "reimbursement", "borrow" ->
                                    FinanceEngine.formatMoneyDisplay(tx.amountMinor, tx.currency, showPlus = true)
                                "transfer" -> FinanceEngine.formatMoneyDisplay(tx.amountMinor, tx.currency)
                                else -> "-" + FinanceEngine.formatMoneyDisplay(tx.amountMinor, tx.currency)
                            }
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clickable { onNavigate(SpendLogRoute.Activity) },
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                                ) {
                                    Box(
                                        modifier = Modifier
                                            .size(40.dp)
                                            .clip(RoundedCornerShape(12.dp))
                                            .background(SpendLogColors.SoftMint),
                                        contentAlignment = Alignment.Center,
                                    ) {
                                        Icon(Icons.AutoMirrored.Rounded.ReceiptLong, contentDescription = null, tint = SpendLogColors.EmeraldAction, modifier = Modifier.size(20.dp))
                                    }
                                    Column {
                                        Text(tx.merchant, style = MaterialTheme.typography.titleMedium, color = SpendLogColors.Ink)
                                        Text("${tx.method} · ${tx.occurredOn}", style = MaterialTheme.typography.bodyMedium, color = SpendLogColors.InkSecondary)
                                    }
                                }
                                Text(
                                    text = if (masked) "••••" else signed,
                                    style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.Bold),
                                    color = if (tx.kind == "income") SpendLogColors.EmeraldAction else SpendLogColors.Ink,
                                )
                            }
                            if (idx < dashboard.recentTransactions.take(5).lastIndex) {
                                Spacer(modifier = Modifier.height(14.dp))
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun QuickTile(label: String, icon: ImageVector, bg: Color, tint: Color, onClick: () -> Unit) {
    Column(
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(6.dp),
        modifier = Modifier.clickable(onClick = onClick),
    ) {
        Box(
            modifier = Modifier
                .size(56.dp)
                .clip(RoundedCornerShape(18.dp))
                .background(bg),
            contentAlignment = Alignment.Center,
        ) {
            Icon(imageVector = icon, contentDescription = label, tint = tint)
        }
        Text(text = label, style = MaterialTheme.typography.labelSmall, color = SpendLogColors.Ink)
    }
}

@Composable
private fun QuickChip(label: String, onClick: () -> Unit) {
    Surface(
        shape = RoundedCornerShape(999.dp),
        color = SpendLogColors.Surface,
        border = androidx.compose.foundation.BorderStroke(1.dp, SpendLogColors.Border),
        modifier = Modifier.clickable(onClick = onClick),
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 14.dp, vertical = 9.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            if (label.startsWith("+")) {
                Icon(Icons.Rounded.Add, contentDescription = null, modifier = Modifier.size(16.dp), tint = SpendLogColors.EmeraldAction)
            }
            Text(text = label, style = MaterialTheme.typography.labelLarge, color = SpendLogColors.Ink)
        }
    }
}
