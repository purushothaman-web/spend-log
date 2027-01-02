package com.purushothaman.spendlog.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.purushothaman.spendlog.core.database.TransactionEntity
import com.purushothaman.spendlog.core.designsystem.EmptyStateView
import com.purushothaman.spendlog.core.designsystem.SpendLogCard
import com.purushothaman.spendlog.core.designsystem.SpendLogColors
import com.purushothaman.spendlog.core.finance.FinanceEngine
import com.purushothaman.spendlog.data.ledger.LedgerRepository
import kotlinx.coroutines.launch

@Composable
fun HistoryScreen(
    principalId: String,
    deletedTransactions: List<TransactionEntity>,
    ledgerRepository: LedgerRepository,
    onBack: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val scope = rememberCoroutineScope()

    LazyColumn(
        modifier = modifier
            .fillMaxSize()
            .background(SpendLogColors.Canvas),
        contentPadding = PaddingValues(horizontal = 17.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                IconButton(onClick = onBack) {
                    Icon(Icons.AutoMirrored.Rounded.ArrowBack, contentDescription = "Back", tint = SpendLogColors.Ink)
                }
                Text("Deleted & Revision History", style = MaterialTheme.typography.headlineMedium, color = SpendLogColors.Ink)
            }
        }

        if (deletedTransactions.isEmpty()) {
            item {
                EmptyStateView(
                    title = "No deleted transactions",
                    description = "Soft-deleted entries appear here so you can restore them anytime.",
                )
            }
        } else {
            items(deletedTransactions, key = { it.id }) { tx ->
                SpendLogCard {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(tx.merchant, style = MaterialTheme.typography.titleMedium, color = SpendLogColors.Ink)
                            Text(
                                "${tx.occurredOn} · ${FinanceEngine.formatMoneyDisplay(tx.amountMinor, tx.currency)} · rev ${tx.revision}",
                                style = MaterialTheme.typography.bodyMedium,
                                color = SpendLogColors.InkSecondary,
                            )
                        }
                        TextButton(
                            onClick = {
                                scope.launch { ledgerRepository.restoreTransaction(principalId, tx.id) }
                            },
                        ) {
                            Text("Restore", color = SpendLogColors.EmeraldAction)
                        }
                    }
                }
            }
        }
    }
}
