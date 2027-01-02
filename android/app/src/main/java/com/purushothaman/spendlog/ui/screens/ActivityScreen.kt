package com.purushothaman.spendlog.ui.screens

import androidx.compose.ui.graphics.asImageBitmap
import com.purushothaman.spendlog.data.capture.ReceiptStorage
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
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.Edit
import androidx.compose.material.icons.rounded.Repeat
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.purushothaman.spendlog.core.database.TransactionEntity
import com.purushothaman.spendlog.core.designsystem.EmptyStateView
import com.purushothaman.spendlog.core.designsystem.SpendLogCard
import com.purushothaman.spendlog.core.designsystem.SpendLogColors
import com.purushothaman.spendlog.core.finance.FinanceEngine
import com.purushothaman.spendlog.data.ledger.LedgerRepository
import com.purushothaman.spendlog.navigation.SpendLogRoute
import kotlinx.coroutines.launch

@Composable
fun ActivityScreen(
    principalId: String,
    transactions: List<TransactionEntity>,
    masked: Boolean,
    ledgerRepository: LedgerRepository,
    onRepeat: (TransactionEntity) -> Unit,
    onNavigate: (SpendLogRoute) -> Unit,
    onOpenAdd: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val scope = rememberCoroutineScope()
    val context = androidx.compose.ui.platform.LocalContext.current
    var receipt by remember(principalId) { mutableStateOf<String?>(null) }
    receipt?.let { path ->
        var loading by remember(path) { mutableStateOf(true) }
        var bitmap by remember(path) { mutableStateOf<android.graphics.Bitmap?>(null) }
        androidx.compose.runtime.LaunchedEffect(path) {
            bitmap = ReceiptStorage.load(context, path)
            loading = false
        }
        AlertDialog(
            onDismissRequest = { receipt = null },
            title = { Text("Receipt") },
            text = {
                bitmap?.let { androidx.compose.foundation.Image(it.asImageBitmap(), "Saved receipt", Modifier.fillMaxWidth()) }
                    ?: Text(if (loading) "Opening receipt…" else "Receipt unavailable on this device")
            },
            confirmButton = { TextButton(onClick = { receipt = null }) { Text("Close") } }
        )
    }
    var query by remember { mutableStateOf("") }
    var selectedKind by remember { mutableStateOf("all") }
    var lastDeletedId by remember { mutableStateOf<String?>(null) }
    var editingTx by remember { mutableStateOf<TransactionEntity?>(null) }
    var editMerchant by remember { mutableStateOf("") }
    var editAmount by remember { mutableStateOf("") }
    var editCategory by remember { mutableStateOf("") }

    val filtered = remember(transactions, query, selectedKind) {
        transactions.filter { tx ->
            val kindOk = selectedKind == "all" || tx.kind == selectedKind
            val q = query.trim().lowercase()
            val qOk = q.isEmpty() || tx.merchant.lowercase().contains(q) || tx.categoryId.lowercase().contains(q)
            kindOk && qOk
        }
    }
    val grouped = remember(filtered) { filtered.groupBy { it.occurredOn } }

    LazyColumn(
        modifier = modifier
            .fillMaxSize()
            .background(SpendLogColors.Canvas),
        contentPadding = PaddingValues(horizontal = 17.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text("Activity", style = MaterialTheme.typography.headlineMedium, color = SpendLogColors.Ink)
                TextButton(onClick = { onNavigate(SpendLogRoute.History) }) {
                    Text("Deleted History", color = SpendLogColors.EmeraldAction)
                }
            }
        }

        item {
            OutlinedTextField(
                value = query,
                onValueChange = { query = it },
                label = { Text("Search merchant or category") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )
            Spacer(modifier = Modifier.height(8.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf("all" to "All", "expense" to "Expense", "income" to "Income", "transfer" to "Transfer").forEach { (k, label) ->
                    FilterChip(
                        selected = selectedKind == k,
                        onClick = { selectedKind = k },
                        label = { Text(label) },
                    )
                }
            }
        }

        if (lastDeletedId != null) {
            item {
                SpendLogCard(containerColor = SpendLogColors.SoftMint) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text("Transaction deleted", style = MaterialTheme.typography.bodyMedium, color = SpendLogColors.Ink)
                        TextButton(
                            onClick = {
                                val id = lastDeletedId ?: return@TextButton
                                lastDeletedId = null
                                scope.launch { ledgerRepository.restoreTransaction(principalId, id) }
                            },
                        ) {
                            Text("Undo", color = SpendLogColors.EmeraldAction)
                        }
                    }
                }
            }
        }

        if (filtered.isEmpty()) {
            item {
                EmptyStateView(
                    title = "No matching transactions",
                    description = "Record an expense, income, or transfer with + to see it here.",
                    actionLabel = "Add Transaction",
                    onAction = onOpenAdd,
                )
            }
        } else {
            grouped.forEach { (date, rows) ->
                item {
                    Text(date, style = MaterialTheme.typography.labelLarge, color = SpendLogColors.InkSecondary)
                }
                items(rows, key = { it.id }) { tx ->
                    SpendLogCard {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(tx.merchant, style = MaterialTheme.typography.titleMedium, color = SpendLogColors.Ink)
                                if (tx.receiptPath.isNotBlank() && !masked) {
                                    TextButton(onClick = { receipt = tx.receiptPath }) { Text("View receipt") }
                                }
                                Text(
                                    "${tx.categoryId} · ${tx.method} · ${tx.syncState}",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = SpendLogColors.InkSecondary,
                                )
                            }
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                val signed = when (tx.kind) {
                                    "income", "refund", "reimbursement", "borrow" ->
                                        FinanceEngine.formatMoneyDisplay(tx.amountMinor, tx.currency, showPlus = true)
                                    "transfer", "adjustment" -> FinanceEngine.formatMoneyDisplay(tx.amountMinor, tx.currency)
                                    else -> "-" + FinanceEngine.formatMoneyDisplay(tx.amountMinor, tx.currency)
                                }
                                Text(
                                    text = if (masked) "••••" else signed,
                                    style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.Bold),
                                    color = if (tx.kind == "income") SpendLogColors.EmeraldAction else SpendLogColors.Ink,
                                )
                                IconButton(
                                    onClick = {
                                        editingTx = tx
                                        editMerchant = tx.merchant
                                        editAmount = FinanceEngine.formatMinorToDecimal(tx.amountMinor)
                                        editCategory = tx.categoryId
                                    },
                                ) {
                                    Icon(Icons.Rounded.Edit, contentDescription = "Edit", tint = SpendLogColors.EmeraldAction)
                                }
                                IconButton(onClick = { onRepeat(tx) }) {
                                    Icon(Icons.Rounded.Repeat, contentDescription = "Repeat", tint = SpendLogColors.InkSecondary)
                                }
                                IconButton(
                                    onClick = {
                                        lastDeletedId = tx.id
                                        scope.launch { ledgerRepository.softDeleteTransaction(principalId, tx.id) }
                                    },
                                ) {
                                    Icon(Icons.Rounded.DeleteOutline, contentDescription = "Delete", tint = SpendLogColors.Rose)
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    editingTx?.let { tx ->
        AlertDialog(
            onDismissRequest = { editingTx = null },
            title = { Text("Edit Transaction") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(value = editMerchant, onValueChange = { editMerchant = it }, label = { Text("Merchant") }, singleLine = true)
                    OutlinedTextField(value = editAmount, onValueChange = { editAmount = it }, label = { Text("Amount (${tx.currency})") }, singleLine = true)
                    OutlinedTextField(value = editCategory, onValueChange = { editCategory = it }, label = { Text("Category") }, singleLine = true)
                }
            },
            confirmButton = {
                Button(
                    onClick = {
                        scope.launch {
                            runCatching {
                                val minor = FinanceEngine.parseDecimalToMinor(editAmount)
                                ledgerRepository.updateTransaction(principalId, tx.id, editMerchant, minor, editCategory, tx.method, tx.notes)
                                editingTx = null
                            }
                        }
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = SpendLogColors.EmeraldAction),
                ) { Text("Save") }
            },
            dismissButton = {
                TextButton(onClick = { editingTx = null }) { Text("Cancel") }
            },
        )
    }
}
