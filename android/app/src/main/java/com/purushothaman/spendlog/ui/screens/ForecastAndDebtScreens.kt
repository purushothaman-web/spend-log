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
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.MaterialTheme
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.purushothaman.spendlog.core.database.AccountEntity
import com.purushothaman.spendlog.core.database.LoanEntity
import com.purushothaman.spendlog.core.database.RecurringBillEntity
import com.purushothaman.spendlog.core.database.SplitCounterpartyEntity
import com.purushothaman.spendlog.core.designsystem.EmptyStateView
import com.purushothaman.spendlog.core.designsystem.SpendLogCard
import com.purushothaman.spendlog.core.designsystem.SpendLogColors
import com.purushothaman.spendlog.core.finance.FinanceEngine
import com.purushothaman.spendlog.data.planning.ForecastState
import com.purushothaman.spendlog.data.planning.NetWorthState
import com.purushothaman.spendlog.data.planning.PlanningRepository
import kotlinx.coroutines.launch

@Composable
fun ForecastScreen(
    forecast: ForecastState,
    bills: List<RecurringBillEntity>,
    masked: Boolean,
    planningRepository: PlanningRepository,
    onBack: () -> Unit,
) {
    var whatIfAmount by remember { mutableStateOf("") }
    val extraMinor = runCatching {
        if (whatIfAmount.isBlank()) 0L else FinanceEngine.parseDecimalToMinor(whatIfAmount)
    }.getOrDefault(0L)
    val sim = remember(forecast.currentLiquidMinor, bills, extraMinor) {
        planningRepository.computeWhatIfForecast(forecast.currentLiquidMinor, bills, extraMinor)
    }

    fun fmt(m: Long) = if (masked) "₹••••" else FinanceEngine.formatMoneyDisplay(m)

    LazyColumn(
        modifier = Modifier.fillMaxSize().background(SpendLogColors.Canvas),
        contentPadding = PaddingValues(horizontal = 17.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item { ScreenHeader(title = "Cash-Flow Forecast", onBack = onBack) }
        item {
            SpendLogCard {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("Current Liquid Balance: ${fmt(forecast.currentLiquidMinor)}", fontWeight = FontWeight.SemiBold)
                    Text("Upcoming Bills: ${fmt(forecast.recurringDue30DaysMinor)}", color = SpendLogColors.InkSecondary)
                    Text("Baseline 30-Day Close: ${fmt(sim.baselineCloseMinor)}", fontWeight = FontWeight.Bold, color = SpendLogColors.EmeraldAction)
                }
            }
        }
        item {
            SpendLogCard {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("What-If Purchase Simulator", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold)
                    OutlinedTextField(
                        value = whatIfAmount,
                        onValueChange = { whatIfAmount = it },
                        label = { Text("Extra purchase amount (INR)") },
                        modifier = Modifier.fillMaxWidth(),
                        singleLine = true,
                    )
                    Text("Scenario Close: ${fmt(sim.scenarioCloseMinor)}", fontWeight = FontWeight.SemiBold)
                    Text(
                        "Lowest Projected Balance: ${fmt(sim.minimumMinor)}",
                        color = if (sim.minimumMinor < 0L) SpendLogColors.Rose else SpendLogColors.EmeraldAction,
                        fontWeight = FontWeight.SemiBold,
                    )
                }
            }
        }
    }
}

@Composable
fun PeopleSplitsScreen(
    principalId: String,
    workspaceId: String,
    currency: String,
    accounts: List<AccountEntity>,
    splits: List<SplitCounterpartyEntity>,
    masked: Boolean,
    planningRepository: PlanningRepository,
    onBack: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    var personName by remember { mutableStateOf("") }
    var merchant by remember { mutableStateOf("") }
    var totalText by remember { mutableStateOf("") }
    var participantsText by remember { mutableStateOf("2") }
    var errorMsg by remember { mutableStateOf<String?>(null) }
    val defaultAccountId = accounts.firstOrNull()?.id ?: ""

    fun fmt(m: Long) = if (masked) "₹••••" else FinanceEngine.formatMoneyDisplay(m, currency)

    LazyColumn(
        modifier = Modifier.fillMaxSize().background(SpendLogColors.Canvas),
        contentPadding = PaddingValues(horizontal = 17.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item { ScreenHeader(title = "People & Splits", onBack = onBack) }
        item {
            SpendLogCard {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Split an Expense", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold)
                    OutlinedTextField(value = personName, onValueChange = { personName = it }, label = { Text("Friend / Group name") }, modifier = Modifier.fillMaxWidth(), singleLine = true)
                    OutlinedTextField(value = merchant, onValueChange = { merchant = it }, label = { Text("Merchant / Reason") }, modifier = Modifier.fillMaxWidth(), singleLine = true)
                    OutlinedTextField(value = totalText, onValueChange = { totalText = it }, label = { Text("Total Paid ($currency)") }, modifier = Modifier.fillMaxWidth(), singleLine = true)
                    OutlinedTextField(value = participantsText, onValueChange = { participantsText = it }, label = { Text("Participants (incl. you)") }, modifier = Modifier.fillMaxWidth(), singleLine = true)
                    errorMsg?.let { Text(it, color = SpendLogColors.Rose, style = MaterialTheme.typography.bodySmall) }
                    Button(
                        onClick = {
                            scope.launch {
                                runCatching {
                                    require(defaultAccountId.isNotEmpty()) { "Create an account first" }
                                    val total = FinanceEngine.parseDecimalToMinor(totalText)
                                    val parts = participantsText.toIntOrNull() ?: 2
                                    planningRepository.recordEqualSplit(principalId, workspaceId, defaultAccountId, personName, merchant, total, parts, currency)
                                    personName = ""
                                    merchant = ""
                                    totalText = ""
                                    errorMsg = null
                                }.onFailure { errorMsg = it.message }
                            }
                        },
                        colors = ButtonDefaults.buttonColors(containerColor = SpendLogColors.EmeraldAction),
                        modifier = Modifier.fillMaxWidth(),
                    ) { Text("Record Equal Split") }
                }
            }
        }
        if (splits.isEmpty()) {
            item { EmptyStateView(title = "All settled", description = "Shared expenses and friend receivables appear here.") }
        } else {
            items(splits, key = { it.id }) { cp ->
                SpendLogCard {
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(cp.name, fontWeight = FontWeight.SemiBold)
                            Text(cp.note, style = MaterialTheme.typography.bodySmall, color = SpendLogColors.InkSecondary)
                            Text(
                                if (cp.netBalanceMinor > 0L) "Owes you ${fmt(cp.netBalanceMinor)}"
                                else if (cp.netBalanceMinor < 0L) "You owe ${fmt(-cp.netBalanceMinor)}"
                                else "Settled",
                                fontWeight = FontWeight.Bold,
                                color = if (cp.netBalanceMinor >= 0L) SpendLogColors.EmeraldAction else SpendLogColors.Rose,
                            )
                        }
                        if (cp.netBalanceMinor != 0L) {
                            Button(
                                onClick = {
                                    scope.launch {
                                        if (defaultAccountId.isNotEmpty()) {
                                            planningRepository.settleSplitCounterparty(principalId, workspaceId, defaultAccountId, cp.id, currency)
                                        }
                                    }
                                },
                                colors = ButtonDefaults.buttonColors(containerColor = SpendLogColors.EmeraldAction),
                            ) { Text("Settle") }
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun CardsAndLoansScreen(
    principalId: String,
    workspaceId: String,
    currency: String,
    accounts: List<AccountEntity>,
    loans: List<LoanEntity>,
    masked: Boolean,
    planningRepository: PlanningRepository,
    onBack: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    var name by remember { mutableStateOf("") }
    var principalText by remember { mutableStateOf("") }
    var rateText by remember { mutableStateOf("12.0") }
    var tenureText by remember { mutableStateOf("12") }
    var errorMsg by remember { mutableStateOf<String?>(null) }
    val defaultAccountId = accounts.firstOrNull()?.id ?: ""

    fun fmt(m: Long) = if (masked) "₹••••" else FinanceEngine.formatMoneyDisplay(m, currency)

    LazyColumn(
        modifier = Modifier.fillMaxSize().background(SpendLogColors.Canvas),
        contentPadding = PaddingValues(horizontal = 17.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item { ScreenHeader(title = "Cards & Loans", onBack = onBack) }
        item {
            SpendLogCard {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Add Loan / EMI", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold)
                    OutlinedTextField(value = name, onValueChange = { name = it }, label = { Text("Loan / Card Name") }, modifier = Modifier.fillMaxWidth(), singleLine = true)
                    OutlinedTextField(value = principalText, onValueChange = { principalText = it }, label = { Text("Principal ($currency)") }, modifier = Modifier.fillMaxWidth(), singleLine = true)
                    OutlinedTextField(value = rateText, onValueChange = { rateText = it }, label = { Text("Annual Interest Rate %") }, modifier = Modifier.fillMaxWidth(), singleLine = true)
                    OutlinedTextField(value = tenureText, onValueChange = { tenureText = it }, label = { Text("Tenure (Months)") }, modifier = Modifier.fillMaxWidth(), singleLine = true)
                    errorMsg?.let { Text(it, color = SpendLogColors.Rose, style = MaterialTheme.typography.bodySmall) }
                    Button(
                        onClick = {
                            scope.launch {
                                runCatching {
                                    val p = FinanceEngine.parseDecimalToMinor(principalText)
                                    val r = rateText.toDoubleOrNull() ?: 0.0
                                    val m = tenureText.toIntOrNull() ?: 12
                                    planningRepository.createLoanOrCard(principalId, workspaceId, name, "loan", p, r, m)
                                    name = ""
                                    principalText = ""
                                    errorMsg = null
                                }.onFailure { errorMsg = it.message }
                            }
                        },
                        colors = ButtonDefaults.buttonColors(containerColor = SpendLogColors.EmeraldAction),
                        modifier = Modifier.fillMaxWidth(),
                    ) { Text("Add Loan") }
                }
            }
        }
        if (loans.isEmpty()) {
            item { EmptyStateView(title = "No loans or cards", description = "Add an EMI or credit line to track payoff and monthly dues.") }
        } else {
            items(loans, key = { it.id }) { loan ->
                val emi = FinanceEngine.computeLoanPaymentMinor(loan.principalMinor.coerceAtLeast(1L), loan.tenureMonths, loan.annualRatePercent)
                SpendLogCard {
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(loan.name, fontWeight = FontWeight.SemiBold)
                            Text("Remaining ${fmt(loan.remainingMinor)} · EMI ${fmt(emi)}", style = MaterialTheme.typography.bodySmall, color = SpendLogColors.InkSecondary)
                        }
                        if (loan.remainingMinor > 0L) {
                            Button(
                                onClick = {
                                    scope.launch {
                                        if (defaultAccountId.isNotEmpty()) {
                                            planningRepository.recordLoanPayment(
                                                principalId,
                                                workspaceId,
                                                defaultAccountId,
                                                loan.id,
                                                emi.coerceAtMost(loan.remainingMinor),
                                                currency,
                                            )
                                        }
                                    }
                                },
                                colors = ButtonDefaults.buttonColors(containerColor = SpendLogColors.EmeraldAction),
                            ) { Text("Pay EMI") }
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun NetWorthScreen(
    netWorth: NetWorthState,
    masked: Boolean,
    onBack: () -> Unit,
) {
    fun fmt(m: Long) = if (masked) "₹••••" else FinanceEngine.formatMoneyDisplay(m)
    LazyColumn(
        modifier = Modifier.fillMaxSize().background(SpendLogColors.Canvas),
        contentPadding = PaddingValues(horizontal = 17.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item { ScreenHeader(title = "Net Worth", onBack = onBack) }
        item {
            SpendLogCard {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Total Net Worth", style = MaterialTheme.typography.labelLarge, color = SpendLogColors.InkSecondary)
                    Text(
                        fmt(netWorth.netWorthMinor),
                        style = MaterialTheme.typography.headlineMedium,
                        fontWeight = FontWeight.Bold,
                        color = if (netWorth.netWorthMinor >= 0L) SpendLogColors.EmeraldAction else SpendLogColors.Rose,
                    )
                    Text("Assets (incl. ${fmt(netWorth.receivablesMinor)} receivables): ${fmt(netWorth.assetsMinor)}")
                    Text("Liabilities (loans & cards): ${fmt(netWorth.liabilitiesMinor)}", color = SpendLogColors.Rose)
                }
            }
        }
    }
}
