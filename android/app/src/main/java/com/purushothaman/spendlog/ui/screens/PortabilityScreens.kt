package com.purushothaman.spendlog.ui.screens

import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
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
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import com.purushothaman.spendlog.core.database.AccountEntity
import com.purushothaman.spendlog.core.database.ImportBatchEntity
import com.purushothaman.spendlog.core.designsystem.EmptyStateView
import com.purushothaman.spendlog.core.designsystem.SpendLogCard
import com.purushothaman.spendlog.core.designsystem.SpendLogColors
import com.purushothaman.spendlog.core.finance.FinanceEngine
import com.purushothaman.spendlog.data.portability.BackupPreviewSummary
import com.purushothaman.spendlog.data.portability.PortabilityRepository
import kotlinx.coroutines.launch

@Composable
fun ImportsScreen(
    principalId: String,
    workspaceId: String,
    currency: String,
    accounts: List<AccountEntity>,
    batches: List<ImportBatchEntity>,
    portabilityRepository: PortabilityRepository,
    onBack: () -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var csvText by remember { mutableStateOf("date,merchant,amount,kind,category\n2027-01-15,Metro Rail,60,expense,travel\n2027-01-16,Cafe Coffee Day,220,expense,food") }
    var fileName by remember { mutableStateOf("statement.csv") }
    var statusMsg by remember { mutableStateOf<String?>(null) }
    val preview = remember(csvText) { portabilityRepository.parseCsvPreview(csvText) }
    val defaultAccountId = accounts.firstOrNull()?.id ?: ""

    val openCsvLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.OpenDocument(),
    ) { uri: Uri? ->
        if (uri == null) return@rememberLauncherForActivityResult
        val name = uri.lastPathSegment ?: "statement.csv"
        if (name.endsWith(".pdf", ignoreCase = true) || name.endsWith(".xlsx", ignoreCase = true)) {
            statusMsg = "PDF/XLSX bank statements vary by bank. Export your statement as CSV or use Quick Add for manual entry."
            return@rememberLauncherForActivityResult
        }
        runCatching {
            val content = context.contentResolver.openInputStream(uri)?.bufferedReader()?.use { it.readText() }
                ?: error("Unable to read selected file")
            csvText = content
            fileName = name
            statusMsg = "Loaded $name for preview."
        }.onFailure { statusMsg = it.message }
    }

    val exportCsvLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.CreateDocument("text/csv"),
    ) { uri: Uri? ->
        if (uri == null) return@rememberLauncherForActivityResult
        scope.launch {
            runCatching {
                val safeCsv = portabilityRepository.exportFormulaSafeCsv(principalId, workspaceId)
                context.contentResolver.openOutputStream(uri)?.use { out ->
                    out.write(safeCsv.toByteArray(Charsets.UTF_8))
                } ?: error("Unable to write CSV export")
                statusMsg = "Formula-safe CSV exported."
            }.onFailure { statusMsg = it.message }
        }
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize().background(SpendLogColors.Canvas),
        contentPadding = PaddingValues(horizontal = 17.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item { ScreenHeader(title = "Statements & Imports", onBack = onBack) }
        item {
            SpendLogCard {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("CSV Statement Importer & Safe Export", fontWeight = FontWeight.SemiBold)
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedButton(
                            onClick = { openCsvLauncher.launch(arrayOf("text/csv", "text/comma-separated-values", "*/*")) },
                            modifier = Modifier.weight(1f),
                        ) { Text("Pick CSV File") }
                        OutlinedButton(
                            onClick = { exportCsvLauncher.launch("spendlog-export.csv") },
                            modifier = Modifier.weight(1f),
                        ) { Text("Export CSV") }
                    }
                    OutlinedTextField(
                        value = csvText,
                        onValueChange = { csvText = it },
                        label = { Text("CSV Rows (date,merchant,amount,kind,category)") },
                        modifier = Modifier.fillMaxWidth(),
                        minLines = 3,
                    )
                    Text("Preview: ${preview.size} valid row(s)", style = MaterialTheme.typography.bodySmall, color = SpendLogColors.InkSecondary)
                    statusMsg?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = SpendLogColors.EmeraldAction) }
                    Button(
                        onClick = {
                            scope.launch {
                                runCatching {
                                    require(defaultAccountId.isNotEmpty()) { "Create an account first" }
                                    val b = portabilityRepository.commitCsvImport(principalId, workspaceId, defaultAccountId, currency, fileName, preview)
                                    statusMsg = "Imported ${b.rowCount} transaction(s)"
                                }.onFailure { statusMsg = it.message }
                            }
                        },
                        colors = ButtonDefaults.buttonColors(containerColor = SpendLogColors.EmeraldAction),
                        modifier = Modifier.fillMaxWidth(),
                    ) { Text("Import ${preview.size} Row(s)") }
                }
            }
        }
        if (batches.isEmpty()) {
            item { EmptyStateView(title = "No imports yet", description = "Imported CSV batches support 1-tap rollback.") }
        } else {
            items(batches, key = { it.id }) { batch ->
                SpendLogCard {
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(batch.fileName, fontWeight = FontWeight.SemiBold)
                            Text("${batch.rowCount} rows · ${if (batch.rolledBack) "Rolled back" else "Active"}", style = MaterialTheme.typography.bodySmall, color = SpendLogColors.InkSecondary)
                        }
                        if (!batch.rolledBack) {
                            OutlinedButton(onClick = { scope.launch { portabilityRepository.rollbackImportBatch(principalId, batch.id) } }) {
                                Text("Rollback")
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun BackupScreen(
    principalId: String,
    workspaceId: String,
    portabilityRepository: PortabilityRepository,
    onBack: () -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var passphrase by remember { mutableStateOf("") }
    var loadedCiphertext by remember { mutableStateOf("") }
    var preview by remember { mutableStateOf<BackupPreviewSummary?>(null) }
    var statusMsg by remember { mutableStateOf<String?>(null) }
    var errorMsg by remember { mutableStateOf<String?>(null) }

    val saveLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.CreateDocument("application/json"),
    ) { uri: Uri? ->
        if (uri == null) return@rememberLauncherForActivityResult
        scope.launch {
            runCatching {
                val encrypted = portabilityRepository.exportEncryptedBackup(principalId, workspaceId, passphrase)
                context.contentResolver.openOutputStream(uri)?.use { out ->
                    out.write(encrypted.toByteArray(Charsets.UTF_8))
                } ?: error("Unable to open destination file")
                statusMsg = "AES-256-GCM encrypted backup saved."
                errorMsg = null
            }.onFailure { errorMsg = it.message ?: "Export failed" }
        }
    }

    val openLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.OpenDocument(),
    ) { uri: Uri? ->
        if (uri == null) return@rememberLauncherForActivityResult
        scope.launch {
            runCatching {
                val raw = context.contentResolver.openInputStream(uri)?.bufferedReader()?.use { it.readText() }
                    ?: error("Unable to read backup file")
                loadedCiphertext = raw
                preview = portabilityRepository.previewEncryptedBackup(raw, passphrase)
                statusMsg = "Backup decrypted & verified. Review counts below before restoring."
                errorMsg = null
            }.onFailure {
                preview = null
                errorMsg = "Cannot decrypt or verify backup: ${it.message}"
            }
        }
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize().background(SpendLogColors.Canvas),
        contentPadding = PaddingValues(horizontal = 17.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item { ScreenHeader(title = "Backup & Restore", onBack = onBack) }
        item {
            SpendLogCard {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("AES-256-GCM Portable Backup", fontWeight = FontWeight.SemiBold)
                    Text(
                        "Protected with PBKDF2-SHA256 + AES-256-GCM. No credentials or signing keys are included.",
                        style = MaterialTheme.typography.bodySmall,
                        color = SpendLogColors.InkSecondary,
                    )
                    OutlinedTextField(
                        value = passphrase,
                        onValueChange = { passphrase = it },
                        label = { Text("Backup Passphrase (min 8 chars)") },
                        visualTransformation = PasswordVisualTransformation(),
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Button(
                            onClick = {
                                if (passphrase.length < 8) {
                                    errorMsg = "Enter at least 8 characters for the backup passphrase."
                                    return@Button
                                }
                                errorMsg = null
                                saveLauncher.launch("spendlog-backup.spendlog.json")
                            },
                            colors = ButtonDefaults.buttonColors(containerColor = SpendLogColors.EmeraldAction),
                            modifier = Modifier.weight(1f),
                        ) { Text("Export Encrypted") }
                        OutlinedButton(
                            onClick = {
                                if (passphrase.isEmpty()) {
                                    errorMsg = "Enter the backup passphrase before opening a file."
                                    return@OutlinedButton
                                }
                                errorMsg = null
                                openLauncher.launch(arrayOf("application/json", "application/octet-stream", "*/*"))
                            },
                            modifier = Modifier.weight(1f),
                        ) { Text("Open & Preview") }
                    }
                    errorMsg?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = SpendLogColors.Rose) }
                    statusMsg?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = SpendLogColors.EmeraldAction) }
                }
            }
        }
        preview?.let { p ->
            item {
                SpendLogCard(containerColor = SpendLogColors.SoftMint) {
                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text("Verified Backup Preview", fontWeight = FontWeight.Bold)
                        Text("Local merge from ${p.workspaceId} into $workspaceId. Existing conflicts stop the restore. Other workspaces receive separate copies. Receipt images are device-only.")
                        Text("Backup liquid balance · ${FinanceEngine.formatMoneyDisplay(p.expectedLiquidMinor)}")
                        Text("Accounts: ${p.accountCount} · Transactions: ${p.transactionCount} · Budgets: ${p.budgetCount} · Goals: ${p.goalCount} · Bills: ${p.billCount} · Loans: ${p.loanCount}")
                        Button(
                            onClick = {
                                scope.launch {
                                    runCatching {
                                        val verified = portabilityRepository.restoreEncryptedBackup(principalId, workspaceId, loadedCiphertext, passphrase)
                                        statusMsg = "Verified restore: ${verified.verifiedAccounts} accounts, ${verified.verifiedTransactions} transactions, liquid ${FinanceEngine.formatMoneyDisplay(verified.verifiedLiquidMinor)}"
                                        errorMsg = null
                                    }.onFailure { errorMsg = it.message ?: "Restore failed" }
                                }
                            },
                            colors = ButtonDefaults.buttonColors(containerColor = SpendLogColors.EmeraldAction),
                            modifier = Modifier.fillMaxWidth(),
                        ) { Text("Confirm & Restore Workspace") }
                    }
                }
            }
        }
        item {
            SpendLogCard {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Scoped Local Cleanup", fontWeight = FontWeight.SemiBold)
                    Text("Removes only unapproved notification capture drafts without touching accounts or synced records.", style = MaterialTheme.typography.bodySmall, color = SpendLogColors.InkSecondary)
                    OutlinedButton(
                        onClick = {
                            scope.launch {
                                portabilityRepository.clearCapturedDraftsOnly(principalId, workspaceId)
                                statusMsg = "Cleared pending capture drafts."
                            }
                        },
                        modifier = Modifier.fillMaxWidth(),
                    ) { Text("Clear Pending Capture Drafts") }
                }
            }
        }
    }
}
