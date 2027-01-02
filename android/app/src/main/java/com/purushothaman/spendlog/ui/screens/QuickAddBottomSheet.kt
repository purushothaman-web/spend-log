package com.purushothaman.spendlog.ui.screens

import android.app.Activity
import android.content.Intent
import androidx.compose.runtime.saveable.rememberSaveable
import android.net.Uri
import android.speech.RecognizerIntent
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.CameraAlt
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.Mic
import androidx.compose.material.icons.rounded.PhotoLibrary
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.purushothaman.spendlog.core.database.AccountEntity
import com.purushothaman.spendlog.core.designsystem.SpendLogCard
import com.purushothaman.spendlog.core.designsystem.SpendLogColors
import com.purushothaman.spendlog.core.finance.FinanceEngine
import com.purushothaman.spendlog.data.capture.OcrReceiptResult
import com.purushothaman.spendlog.data.capture.PaymentNotificationParser
import com.purushothaman.spendlog.data.capture.ReceiptStorage
import com.purushothaman.spendlog.data.ledger.LedgerRepository
import kotlinx.coroutines.launch
import java.time.LocalDate

data class SmartDraftItem(
    val id: Int,
    val selected: Boolean = true,
    val merchant: String,
    val amountText: String,
    val kind: String,
    val categoryId: String,
    val occurredOn: String,
)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun QuickAddBottomSheet(
    principalId: String,
    workspaceId: String,
    currency: String,
    accounts: List<AccountEntity>,
    presetHint: String?,
    sharedReceiptUri: Uri? = null,
    ledgerRepository: LedgerRepository,
    onDismiss: () -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    val presetParts = presetHint?.split("|")
    var kind by remember { mutableStateOf(if (presetHint == "Transfer") "transfer" else "expense") }
    var amount by remember { mutableStateOf(presetParts?.getOrNull(1) ?: "") }
    var merchant by remember { mutableStateOf(if (presetParts != null && presetParts.size == 2) presetParts[0] else if (presetHint == "Transfer") "Own Transfer" else "") }
    var categoryId by remember { mutableStateOf("general") }
    var occurredOn by remember { mutableStateOf(LocalDate.now().toString()) }
    var selectedAccountId by remember { mutableStateOf(accounts.firstOrNull()?.id ?: "") }
    var targetAccountId by remember { mutableStateOf(accounts.getOrNull(1)?.id ?: "") }
    var method by remember { mutableStateOf("upi") }
    var smartInput by remember { mutableStateOf(if (presetHint != null && presetHint != "Transfer" && presetParts?.size != 2) presetHint else "") }
    var receiptPath by remember { mutableStateOf("") }
    var ocrSuggestion by remember { mutableStateOf<OcrReceiptResult?>(null) }
    var pendingCameraUri by rememberSaveable { mutableStateOf<Uri?>(null) }
    var isSaving by remember { mutableStateOf(false) }
    var errorMsg by remember { mutableStateOf<String?>(null) }
    val multiDrafts = remember { mutableStateListOf<SmartDraftItem>() }

    suspend fun attachReceiptUri(uri: Uri) {
        ReceiptStorage.persistCompressedReceipt(context, uri)
            .onSuccess { savedPath ->
                ReceiptStorage.deleteReceiptFile(receiptPath)
                receiptPath = savedPath
                errorMsg = null
                val ocr = ReceiptStorage.extractReceiptOcr(context, savedPath)
                ocrSuggestion = ocr
            }
            .onFailure { err ->
                errorMsg = err.message ?: "Unable to attach receipt"
            }
    }

    LaunchedEffect(sharedReceiptUri) {
        if (sharedReceiptUri != null) {
            attachReceiptUri(sharedReceiptUri)
        }
    }

    fun applySmartText(raw: String) {
        val qr = PaymentNotificationParser.parseUpiQrUri(raw)
        if (qr != null) {
            multiDrafts.clear()
            amount = FinanceEngine.formatMinorToDecimal(qr.amountMinor)
            merchant = qr.merchant
            kind = qr.kind
            categoryId = qr.suggestedCategory
            return
        }
        val parsedList = PaymentNotificationParser.parseSmartEntries(raw)
        if (parsedList.size > 1) {
            multiDrafts.clear()
            parsedList.forEachIndexed { idx, item ->
                multiDrafts.add(
                    SmartDraftItem(
                        id = idx,
                        selected = true,
                        merchant = item.merchant,
                        amountText = FinanceEngine.formatMinorToDecimal(item.amountMinor),
                        kind = item.kind,
                        categoryId = item.suggestedCategory,
                        occurredOn = item.occurredOn,
                    )
                )
            }
        } else if (parsedList.size == 1) {
            multiDrafts.clear()
            val item = parsedList[0]
            amount = FinanceEngine.formatMinorToDecimal(item.amountMinor)
            merchant = item.merchant
            kind = item.kind
            categoryId = item.suggestedCategory
            occurredOn = item.occurredOn
        } else {
            errorMsg = "Could not parse amount from smart entry. Enter amount manually."
        }
    }

    val voiceLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.StartActivityForResult(),
    ) { res ->
        if (res.resultCode == Activity.RESULT_OK) {
            val spoken = res.data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)?.firstOrNull().orEmpty()
            if (spoken.isNotBlank()) {
                smartInput = spoken
                applySmartText(spoken)
            }
        }
    }

    val receiptPicker = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.GetContent(),
    ) { uri ->
        if (uri != null) {
            scope.launch { attachReceiptUri(uri) }
        }
    }

    val cameraLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.TakePicture(),
    ) { success ->
        val uri = pendingCameraUri
        pendingCameraUri = null
        if (uri != null) scope.launch {
            try {
                if (success) attachReceiptUri(uri)
            } finally {
                runCatching { context.contentResolver.delete(uri, null, null) }
            }
        }
    }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = SpendLogColors.Surface,
        shape = RoundedCornerShape(topStart = 26.dp, topEnd = 26.dp),
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp)
                .padding(bottom = 24.dp)
                .imePadding(),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                Text("Quick Add", style = MaterialTheme.typography.titleLarge, color = SpendLogColors.Ink)
                Row(verticalAlignment = Alignment.CenterVertically) {
                    IconButton(
                        onClick = {
                            runCatching {
                                val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                                    putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                                    putExtra(RecognizerIntent.EXTRA_PROMPT, "Speak e.g. Tea 20 + Lunch 150")
                                }
                                voiceLauncher.launch(intent)
                            }.onFailure {
                                errorMsg = "Speech recognizer unavailable on this device. Type in Smart Entry below."
                            }
                        },
                    ) {
                        Icon(Icons.Rounded.Mic, contentDescription = "Voice entry", tint = SpendLogColors.EmeraldAction)
                    }
                    IconButton(
                        onClick = {
                            runCatching {
                                val (uri, _) = ReceiptStorage.createCameraUri(context)
                                pendingCameraUri = uri
                                cameraLauncher.launch(uri)
                            }.onFailure { errorMsg = "Camera unavailable: ${it.message}" }
                        },
                    ) {
                        Icon(Icons.Rounded.CameraAlt, contentDescription = "Camera receipt", tint = SpendLogColors.EmeraldAction)
                    }
                    IconButton(onClick = { receiptPicker.launch("image/*") }) {
                        Icon(Icons.Rounded.PhotoLibrary, contentDescription = "Pick receipt", tint = SpendLogColors.EmeraldAction)
                    }
                    TextButton(onClick = onDismiss) { Text("Close", color = SpendLogColors.InkSecondary) }
                }
            }

            OutlinedTextField(
                value = smartInput,
                onValueChange = { smartInput = it },
                label = { Text("Smart Entry / Tamil / Tanglish / UPI QR") },
                trailingIcon = {
                    if (smartInput.isNotBlank()) {
                        TextButton(onClick = { applySmartText(smartInput) }) {
                            Text("Parse", color = SpendLogColors.EmeraldAction)
                        }
                    }
                },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )

            if (receiptPath.isNotBlank()) {
                var bmp by remember(receiptPath) { mutableStateOf<android.graphics.Bitmap?>(null) }
                LaunchedEffect(receiptPath) {
                    bmp = ReceiptStorage.load(context, receiptPath)
                }
                SpendLogCard(containerColor = SpendLogColors.SoftMint) {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                            Text("Receipt Attached", fontWeight = FontWeight.SemiBold, color = SpendLogColors.Ink)
                            Row {
                                TextButton(onClick = { receiptPicker.launch("image/*") }) { Text("Replace") }
                                IconButton(
                                    onClick = {
                                        ReceiptStorage.deleteReceiptFile(receiptPath)
                                        receiptPath = ""
                                        ocrSuggestion = null
                                    },
                                ) {
                                    Icon(Icons.Rounded.DeleteOutline, contentDescription = "Remove receipt", tint = SpendLogColors.Rose)
                                }
                            }
                        }
                        bmp?.let { preview ->
                            Image(
                                bitmap = preview.asImageBitmap(),
                                contentDescription = "Receipt preview",
                                contentScale = ContentScale.Crop,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(120.dp)
                                    .clip(RoundedCornerShape(12.dp)),
                            )
                        }
                        ocrSuggestion?.let { ocr ->
                            if (ocr.merchant != null || ocr.amountMinor != null) {
                                val ocrAmt = ocr.amountMinor?.let { FinanceEngine.formatMoneyDisplay(it) } ?: "—"
                                OutlinedButton(
                                    onClick = {
                                        if (merchant.isBlank() && ocr.merchant != null) merchant = ocr.merchant
                                        if (amount.isBlank() && ocr.amountMinor != null) amount = FinanceEngine.formatMinorToDecimal(ocr.amountMinor)
                                        if (ocr.dateIso != null) occurredOn = ocr.dateIso
                                    },
                                    modifier = Modifier.fillMaxWidth(),
                                ) {
                                    Text("Apply OCR: ${ocr.merchant ?: "?"} · $ocrAmt")
                                }
                            }
                        }
                    }
                }
            }

            if (multiDrafts.isNotEmpty()) {
                Text("Review Multiple Entries (${multiDrafts.count { it.selected }} selected)", fontWeight = FontWeight.SemiBold, color = SpendLogColors.Ink)
                multiDrafts.forEachIndexed { idx, draft ->
                    SpendLogCard {
                        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth()) {
                                Checkbox(
                                    checked = draft.selected,
                                    onCheckedChange = { multiDrafts[idx] = draft.copy(selected = it) },
                                )
                                OutlinedTextField(
                                    value = draft.merchant,
                                    onValueChange = { multiDrafts[idx] = draft.copy(merchant = it) },
                                    label = { Text("Merchant") },
                                    singleLine = true,
                                    modifier = Modifier.weight(1f),
                                )
                                IconButton(onClick = { multiDrafts.removeAt(idx) }) {
                                    Icon(Icons.Rounded.DeleteOutline, contentDescription = "Remove draft", tint = SpendLogColors.Rose)
                                }
                            }
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                OutlinedTextField(
                                    value = draft.amountText,
                                    onValueChange = { multiDrafts[idx] = draft.copy(amountText = it) },
                                    label = { Text("Amount ($currency)") },
                                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                                    singleLine = true,
                                    modifier = Modifier.weight(1f),
                                )
                                FilterChip(
                                    selected = draft.kind == "expense",
                                    onClick = { multiDrafts[idx] = draft.copy(kind = if (draft.kind == "expense") "income" else "expense") },
                                    label = { Text(draft.kind.replaceFirstChar { it.uppercase() }) },
                                )
                            }
                        }
                    }
                }
            } else {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    listOf("expense" to "Expense", "income" to "Income", "transfer" to "Transfer").forEach { (k, label) ->
                        FilterChip(selected = kind == k, onClick = { kind = k }, label = { Text(label) })
                    }
                }

                OutlinedTextField(
                    value = amount,
                    onValueChange = { amount = it },
                    label = { Text("Amount ($currency)") },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )

                OutlinedTextField(
                    value = merchant,
                    onValueChange = { merchant = it },
                    label = { Text(if (kind == "transfer") "Transfer note" else "Merchant") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
            }

            if (accounts.isNotEmpty()) {
                Text("Account", style = MaterialTheme.typography.labelLarge, color = SpendLogColors.Ink)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    accounts.take(3).forEach { acc ->
                        FilterChip(
                            selected = selectedAccountId == acc.id,
                            onClick = { selectedAccountId = acc.id },
                            label = { Text(acc.label) },
                        )
                    }
                }
            }

            if (multiDrafts.isEmpty() && kind == "transfer" && accounts.size >= 2) {
                Text("To Account", style = MaterialTheme.typography.labelLarge, color = SpendLogColors.Ink)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    accounts.filter { it.id != selectedAccountId }.take(3).forEach { acc ->
                        FilterChip(
                            selected = targetAccountId == acc.id,
                            onClick = { targetAccountId = acc.id },
                            label = { Text(acc.label) },
                        )
                    }
                }
            }

            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf("upi" to "UPI", "card" to "Card", "cash" to "Cash").forEach { (m, label) ->
                    FilterChip(selected = method == m, onClick = { method = m }, label = { Text(label) })
                }
            }

            if (errorMsg != null) {
                Text(errorMsg!!, style = MaterialTheme.typography.bodyMedium, color = SpendLogColors.Rose)
            }

            Spacer(modifier = Modifier.height(4.dp))
            Button(
                enabled = !isSaving,
                onClick = {
                    if (isSaving) return@Button
                    isSaving = true
                    scope.launch {
                        runCatching {
                            require(selectedAccountId.isNotBlank()) { "Create an account first" }
                            if (multiDrafts.isNotEmpty()) {
                                val chosen = multiDrafts.filter { it.selected }
                                require(chosen.isNotEmpty()) { "Select at least one draft" }
                                ledgerRepository.saveDrafts(chosen.map { d ->
                                    val amtMinor = FinanceEngine.parseDecimalToMinor(d.amountText)
                                    com.purushothaman.spendlog.data.ledger.LedgerRepository.Draft(
                                        principalId = principalId,
                                        workspaceId = workspaceId,
                                        accountId = selectedAccountId,
                                        kind = d.kind,
                                        amountMinor = amtMinor,
                                        currency = currency,
                                        occurredOn = d.occurredOn,
                                        merchant = d.merchant,
                                        categoryId = d.categoryId,
                                        method = method,
                                        receiptPath = receiptPath,
                                    )
                                })
                            } else {
                                val amountMinor = FinanceEngine.parseDecimalToMinor(amount)
                                ledgerRepository.createTransaction(
                                    principalId = principalId,
                                    workspaceId = workspaceId,
                                    accountId = selectedAccountId,
                                    targetAccountId = if (kind == "transfer") targetAccountId.ifBlank { null } else null,
                                    kind = kind,
                                    amountMinor = amountMinor,
                                    currency = currency,
                                    occurredOn = occurredOn,
                                    merchant = merchant.ifBlank { if (kind == "transfer") "Own Transfer" else "" },
                                    categoryId = categoryId,
                                    method = method,
                                    receiptPath = receiptPath,
                                )
                            }
                            onDismiss()
                        }.onFailure {
                            errorMsg = it.message ?: "Invalid entry"
                            isSaving = false
                        }
                    }
                },
                modifier = Modifier
                    .fillMaxWidth()
                    .height(50.dp),
                colors = ButtonDefaults.buttonColors(containerColor = SpendLogColors.EmeraldAction),
            ) {
                Text(
                    if (multiDrafts.isNotEmpty()) {
                        val total = multiDrafts.filter { it.selected }.sumOf {
                            runCatching { FinanceEngine.parseDecimalToMinor(it.amountText) }.getOrDefault(0L)
                        }
                        "Save ${multiDrafts.count { it.selected }} Entries (${FinanceEngine.formatMoneyDisplay(total, currency)})"
                    } else {
                        "Save ${kind.replaceFirstChar { it.uppercase() }}"
                    }
                )
            }
        }
    }
}
