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
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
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
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.purushothaman.spendlog.core.designsystem.EmptyStateView
import com.purushothaman.spendlog.core.designsystem.SpendLogCard
import com.purushothaman.spendlog.core.designsystem.SpendLogColors
import com.purushothaman.spendlog.core.finance.FinanceEngine
import com.purushothaman.spendlog.data.ledger.AccountWithBalance
import com.purushothaman.spendlog.data.ledger.LedgerRepository
import kotlinx.coroutines.launch

@Composable
fun AccountsScreen(
    principalId: String,
    workspaceId: String,
    currency: String,
    accounts: List<AccountWithBalance>,
    masked: Boolean,
    ledgerRepository: LedgerRepository,
    onBack: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val scope = rememberCoroutineScope()
    var label by remember { mutableStateOf("") }
    var opening by remember { mutableStateOf("0") }
    var accType by remember { mutableStateOf("bank") }
    var errorMsg by remember { mutableStateOf<String?>(null) }
    var reconciling by remember { mutableStateOf<AccountWithBalance?>(null) }
    var statementBalance by remember { mutableStateOf("") }

    LazyColumn(
        modifier = modifier
            .fillMaxSize()
            .background(SpendLogColors.Canvas),
        contentPadding = PaddingValues(horizontal = 17.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        item {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                IconButton(onClick = onBack) {
                    Icon(Icons.AutoMirrored.Rounded.ArrowBack, contentDescription = "Back", tint = SpendLogColors.Ink)
                }
                Text("Accounts", style = MaterialTheme.typography.headlineMedium, color = SpendLogColors.Ink)
            }
        }

        if (accounts.isEmpty()) {
            item {
                EmptyStateView(
                    title = "No accounts yet",
                    description = "Add a bank, cash, wallet, or credit card account below.",
                )
            }
        } else {
            items(accounts, key = { it.account.id }) { item ->
                SpendLogCard {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Column {
                            Text(item.account.label, style = MaterialTheme.typography.titleMedium, color = SpendLogColors.Ink)
                            Text("${item.account.type} · ${item.account.syncState}", style = MaterialTheme.typography.labelSmall, color = SpendLogColors.InkSecondary)
                        }
                        Column(horizontalAlignment = Alignment.End) {
                            Text(
                                text = if (masked) "₹••••" else FinanceEngine.formatMoneyDisplay(item.currentBalanceMinor, item.account.currency),
                                style = MaterialTheme.typography.titleLarge.copy(fontWeight = FontWeight.Bold),
                                color = SpendLogColors.Ink,
                            )
                            TextButton(
                                onClick = {
                                    reconciling = item
                                    statementBalance = FinanceEngine.formatMinorToDecimal(item.currentBalanceMinor)
                                },
                            ) {
                                Text("Reconcile", color = SpendLogColors.EmeraldAction)
                            }
                        }
                    }
                }
            }
        }

        item {
            SpendLogCard {
                Text("Add Account", style = MaterialTheme.typography.titleMedium, color = SpendLogColors.Ink)
                Spacer(modifier = Modifier.height(8.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    listOf("bank" to "Bank", "cash" to "Cash", "wallet" to "Wallet", "credit_card" to "Card").forEach { (t, name) ->
                        FilterChip(selected = accType == t, onClick = { accType = t }, label = { Text(name) })
                    }
                }
                Spacer(modifier = Modifier.height(8.dp))
                OutlinedTextField(
                    value = label,
                    onValueChange = { label = it },
                    label = { Text("Account name") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
                Spacer(modifier = Modifier.height(8.dp))
                OutlinedTextField(
                    value = opening,
                    onValueChange = { opening = it },
                    label = { Text("Opening balance ($currency)") },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
                if (errorMsg != null) {
                    Spacer(modifier = Modifier.height(6.dp))
                    Text(errorMsg!!, style = MaterialTheme.typography.bodyMedium, color = SpendLogColors.Rose)
                }
                Spacer(modifier = Modifier.height(10.dp))
                Button(
                    onClick = {
                        scope.launch {
                            runCatching {
                                val minor = FinanceEngine.parseDecimalToMinor(opening.ifBlank { "0" })
                                ledgerRepository.createAccount(
                                    principalId = principalId,
                                    workspaceId = workspaceId,
                                    type = accType,
                                    label = label.ifBlank { "Account" },
                                    currency = currency,
                                    openingBalanceMinor = minor,
                                )
                                label = ""
                                opening = "0"
                                errorMsg = null
                            }.onFailure { errorMsg = it.message }
                        }
                    },
                    modifier = Modifier.fillMaxWidth(),
                    colors = ButtonDefaults.buttonColors(containerColor = SpendLogColors.EmeraldAction),
                ) {
                    Text("Save Account")
                }
            }
        }
    }

    reconciling?.let { item ->
        AlertDialog(
            onDismissRequest = { reconciling = null },
            title = { Text("Reconcile ${item.account.label}") },
            text = {
                OutlinedTextField(
                    value = statementBalance,
                    onValueChange = { statementBalance = it },
                    label = { Text("Actual Statement Balance (${item.account.currency})") },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                    singleLine = true,
                )
            },
            confirmButton = {
                Button(
                    onClick = {
                        scope.launch {
                            runCatching {
                                val target = FinanceEngine.parseDecimalToMinor(statementBalance)
                                ledgerRepository.reconcileAccount(principalId, item.account.id, target, "Manual balance reconciliation")
                                reconciling = null
                            }
                        }
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = SpendLogColors.EmeraldAction),
                ) { Text("Adjust Balance") }
            },
            dismissButton = {
                TextButton(onClick = { reconciling = null }) { Text("Cancel") }
            },
        )
    }
}
