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
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.purushothaman.spendlog.core.database.AccountEntity
import com.purushothaman.spendlog.core.database.ChallengeEntity
import com.purushothaman.spendlog.core.database.GoalEntity
import com.purushothaman.spendlog.core.database.RecurringBillEntity
import com.purushothaman.spendlog.core.designsystem.EmptyStateView
import com.purushothaman.spendlog.core.designsystem.SpendLogCard
import com.purushothaman.spendlog.core.designsystem.SpendLogColors
import com.purushothaman.spendlog.core.designsystem.SpendLogRibbonLogo
import com.purushothaman.spendlog.core.finance.FinanceEngine
import com.purushothaman.spendlog.data.planning.BudgetWithSpend
import com.purushothaman.spendlog.data.planning.PlanOverviewState
import com.purushothaman.spendlog.data.planning.PlanningRepository
import com.purushothaman.spendlog.navigation.SpendLogRoute
import kotlinx.coroutines.launch
import java.time.LocalDate

@Composable
fun PlanScreen(
    overview: PlanOverviewState,
    budgets: List<BudgetWithSpend>,
    goals: List<GoalEntity>,
    masked: Boolean,
    onNavigate: (SpendLogRoute) -> Unit,
    modifier: Modifier = Modifier,
) {
    fun fmt(minor: Long): String = if (masked) "₹••••" else FinanceEngine.formatMoneyDisplay(minor)

    LazyColumn(
        modifier = modifier.fillMaxSize().background(SpendLogColors.Canvas),
        contentPadding = PaddingValues(horizontal = 17.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                SpendLogRibbonLogo(size = 28.dp)
                Column {
                    Text("Plan", style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold, color = SpendLogColors.Ink)
                    Text(
                        "Cycle ${overview.cycleKey} · ${overview.daysRemaining} days left",
                        style = MaterialTheme.typography.bodySmall,
                        color = SpendLogColors.InkSecondary,
                    )
                }
            }
        }

        item {
            SpendLogCard {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Safe Daily Allowance", style = MaterialTheme.typography.labelLarge, color = SpendLogColors.InkSecondary)
                    Text(
                        fmt(overview.allowance.dailyAllowanceMinor),
                        style = MaterialTheme.typography.headlineMedium,
                        fontWeight = FontWeight.Bold,
                        color = if (overview.allowance.shortageMinor > 0L) SpendLogColors.Rose else SpendLogColors.EmeraldAction,
                    )
                    if (overview.allowance.shortageMinor > 0L) {
                        Text(
                            "Shortfall ${fmt(overview.allowance.shortageMinor)} after bills & reserves",
                            style = MaterialTheme.typography.bodySmall,
                            color = SpendLogColors.Rose,
                        )
                    } else {
                        Text(
                            "Spendable ${fmt(overview.allowance.spendableMinor)} · Protected reserves ${fmt(overview.protectedReserveMinor)} · Upcoming bills ${fmt(overview.upcomingBillsMinor)}",
                            style = MaterialTheme.typography.bodySmall,
                            color = SpendLogColors.InkSecondary,
                        )
                    }
                }
            }
        }

        item {
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedButton(onClick = { onNavigate(SpendLogRoute.Budgets) }, modifier = Modifier.weight(1f)) {
                    Text("Budgets (${budgets.size})")
                }
                OutlinedButton(onClick = { onNavigate(SpendLogRoute.Goals) }, modifier = Modifier.weight(1f)) {
                    Text("Goals (${goals.size})")
                }
            }
        }

        item {
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedButton(onClick = { onNavigate(SpendLogRoute.Bills) }, modifier = Modifier.weight(1f)) {
                    Text("Bills & Subs")
                }
                OutlinedButton(onClick = { onNavigate(SpendLogRoute.Forecast) }, modifier = Modifier.weight(1f)) {
                    Text("Forecast")
                }
            }
        }

        item {
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedButton(onClick = { onNavigate(SpendLogRoute.People) }, modifier = Modifier.weight(1f)) {
                    Text("Splits")
                }
                OutlinedButton(onClick = { onNavigate(SpendLogRoute.Loans) }, modifier = Modifier.weight(1f)) {
                    Text("Cards & Loans")
                }
            }
        }

        item {
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedButton(onClick = { onNavigate(SpendLogRoute.Worth) }, modifier = Modifier.weight(1f)) {
                    Text("Net Worth")
                }
                OutlinedButton(onClick = { onNavigate(SpendLogRoute.Challenges) }, modifier = Modifier.weight(1f)) {
                    Text("Challenges")
                }
            }
        }

        item {
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedButton(onClick = { onNavigate(SpendLogRoute.Salary) }, modifier = Modifier.weight(1f)) {
                    Text("Salary")
                }
                OutlinedButton(onClick = { onNavigate(SpendLogRoute.Cycle) }, modifier = Modifier.weight(1f)) {
                    Text("Cycle Close")
                }
            }
        }
    }
}

@Composable
fun BudgetsScreen(
    principalId: String,
    workspaceId: String,
    budgets: List<BudgetWithSpend>,
    masked: Boolean,
    planningRepository: PlanningRepository,
    onBack: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    var category by remember { mutableStateOf("food") }
    var limitText by remember { mutableStateOf("") }
    var errorMsg by remember { mutableStateOf<String?>(null) }

    fun fmt(minor: Long): String = if (masked) "₹••••" else FinanceEngine.formatMoneyDisplay(minor)

    LazyColumn(
        modifier = Modifier.fillMaxSize().background(SpendLogColors.Canvas),
        contentPadding = PaddingValues(horizontal = 17.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item {
            ScreenHeader(title = "Monthly Budgets", onBack = onBack)
        }

        item {
            SpendLogCard {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Set Category Budget", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold)
                    OutlinedTextField(
                        value = category,
                        onValueChange = { category = it },
                        label = { Text("Category (food, travel, bills, shopping)") },
                        modifier = Modifier.fillMaxWidth(),
                        singleLine = true,
                    )
                    OutlinedTextField(
                        value = limitText,
                        onValueChange = { limitText = it },
                        label = { Text("Monthly Limit (INR)") },
                        modifier = Modifier.fillMaxWidth(),
                        singleLine = true,
                    )
                    errorMsg?.let { Text(it, color = SpendLogColors.Rose, style = MaterialTheme.typography.bodySmall) }
                    Button(
                        onClick = {
                            scope.launch {
                                runCatching {
                                    val minor = FinanceEngine.parseDecimalToMinor(limitText)
                                    planningRepository.upsertBudget(principalId, workspaceId, category.trim().lowercase(), minor)
                                    limitText = ""
                                    errorMsg = null
                                }.onFailure { errorMsg = it.message }
                            }
                        },
                        colors = ButtonDefaults.buttonColors(containerColor = SpendLogColors.EmeraldAction),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Icon(Icons.Rounded.Add, contentDescription = null)
                        Spacer(Modifier.padding(4.dp))
                        Text("Save Budget")
                    }
                }
            }
        }

        if (budgets.isEmpty()) {
            item {
                EmptyStateView(title = "No budgets yet", description = "Set a category limit above to track cycle progress.")
            }
        } else {
            items(budgets, key = { it.budget.id }) { item ->
                val cap = (item.budget.limitMinor + item.budget.rolloverMinor).coerceAtLeast(1L)
                val progress = (item.spentMinor.toFloat() / cap.toFloat()).coerceIn(0f, 1f)
                SpendLogCard {
                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text(item.budget.categoryId.replaceFirstChar { it.uppercase() }, fontWeight = FontWeight.SemiBold)
                            Text(
                                "${fmt(item.spentMinor)} / ${fmt(cap)}",
                                color = if (item.overspent) SpendLogColors.Rose else SpendLogColors.Ink,
                                fontWeight = FontWeight.SemiBold,
                            )
                        }
                        LinearProgressIndicator(
                            progress = { progress },
                            modifier = Modifier.fillMaxWidth().height(8.dp).clip(RoundedCornerShape(4.dp)),
                            color = if (item.overspent) SpendLogColors.Rose else SpendLogColors.EmeraldAction,
                        )
                        Text(
                            if (item.overspent) "Overspent" else "${fmt(item.remainingMinor)} remaining",
                            style = MaterialTheme.typography.bodySmall,
                            color = if (item.overspent) SpendLogColors.Rose else SpendLogColors.InkSecondary,
                        )
                    }
                }
            }
        }
    }
}

@Composable
fun GoalsScreen(
    principalId: String,
    workspaceId: String,
    goals: List<GoalEntity>,
    masked: Boolean,
    planningRepository: PlanningRepository,
    onBack: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    var name by remember { mutableStateOf("") }
    var targetText by remember { mutableStateOf("") }
    var protectedReserve by remember { mutableStateOf(true) }
    var errorMsg by remember { mutableStateOf<String?>(null) }

    fun fmt(minor: Long): String = if (masked) "₹••••" else FinanceEngine.formatMoneyDisplay(minor)

    LazyColumn(
        modifier = Modifier.fillMaxSize().background(SpendLogColors.Canvas),
        contentPadding = PaddingValues(horizontal = 17.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item { ScreenHeader(title = "Savings Goals", onBack = onBack) }

        item {
            SpendLogCard {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("New Goal", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold)
                    OutlinedTextField(
                        value = name,
                        onValueChange = { name = it },
                        label = { Text("Goal name (e.g., Emergency Fund)") },
                        modifier = Modifier.fillMaxWidth(),
                        singleLine = true,
                    )
                    OutlinedTextField(
                        value = targetText,
                        onValueChange = { targetText = it },
                        label = { Text("Target Amount (INR)") },
                        modifier = Modifier.fillMaxWidth(),
                        singleLine = true,
                    )
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text("Protect from daily allowance", style = MaterialTheme.typography.bodyMedium)
                        Switch(checked = protectedReserve, onCheckedChange = { protectedReserve = it })
                    }
                    errorMsg?.let { Text(it, color = SpendLogColors.Rose, style = MaterialTheme.typography.bodySmall) }
                    Button(
                        onClick = {
                            scope.launch {
                                runCatching {
                                    val target = FinanceEngine.parseDecimalToMinor(targetText)
                                    planningRepository.createGoal(principalId, workspaceId, name, target, 0L, protectedReserve = protectedReserve)
                                    name = ""
                                    targetText = ""
                                    errorMsg = null
                                }.onFailure { errorMsg = it.message }
                            }
                        },
                        colors = ButtonDefaults.buttonColors(containerColor = SpendLogColors.EmeraldAction),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Text("Create Goal")
                    }
                }
            }
        }

        if (goals.isEmpty()) {
            item { EmptyStateView(title = "No goals yet", description = "Create a goal to build protected reserves.") }
        } else {
            items(goals, key = { it.id }) { goal ->
                val progress = if (goal.targetMinor > 0L) (goal.currentMinor.toFloat() / goal.targetMinor.toFloat()).coerceIn(0f, 1f) else 0f
                SpendLogCard {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text(goal.name, fontWeight = FontWeight.SemiBold)
                            Text("${fmt(goal.currentMinor)} / ${fmt(goal.targetMinor)}", fontWeight = FontWeight.SemiBold)
                        }
                        LinearProgressIndicator(
                            progress = { progress },
                            modifier = Modifier.fillMaxWidth().height(8.dp).clip(RoundedCornerShape(4.dp)),
                            color = SpendLogColors.EmeraldAction,
                        )
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                if (goal.protectedReserve) "Protected reserve" else "Unprotected",
                                style = MaterialTheme.typography.bodySmall,
                                color = SpendLogColors.InkSecondary,
                            )
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                OutlinedButton(onClick = { scope.launch { planningRepository.toggleGoalProtected(principalId, goal.id) } }) {
                                    Text(if (goal.protectedReserve) "Unprotect" else "Protect")
                                }
                                Button(
                                    onClick = { scope.launch { planningRepository.contributeGoal(principalId, goal.id, 100_000L) } },
                                    colors = ButtonDefaults.buttonColors(containerColor = SpendLogColors.EmeraldAction),
                                ) {
                                    Text("+₹1,000")
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun BillsScreen(
    principalId: String,
    workspaceId: String,
    currency: String,
    accounts: List<AccountEntity>,
    bills: List<RecurringBillEntity>,
    masked: Boolean,
    planningRepository: PlanningRepository,
    onBack: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    var title by remember { mutableStateOf("") }
    var amountText by remember { mutableStateOf("") }
    var anchorDate by remember { mutableStateOf(LocalDate.now().toString()) }
    var errorMsg by remember { mutableStateOf<String?>(null) }
    val defaultAccountId = accounts.firstOrNull()?.id ?: ""

    fun fmt(minor: Long): String = if (masked) "₹••••" else FinanceEngine.formatMoneyDisplay(minor, currency)

    LazyColumn(
        modifier = Modifier.fillMaxSize().background(SpendLogColors.Canvas),
        contentPadding = PaddingValues(horizontal = 17.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item { ScreenHeader(title = "Bills & Subscriptions", onBack = onBack) }

        item {
            SpendLogCard {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Add Monthly Bill", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold)
                    OutlinedTextField(value = title, onValueChange = { title = it }, label = { Text("Title (e.g., Rent, Broadband)") }, modifier = Modifier.fillMaxWidth(), singleLine = true)
                    OutlinedTextField(value = amountText, onValueChange = { amountText = it }, label = { Text("Amount ($currency)") }, modifier = Modifier.fillMaxWidth(), singleLine = true)
                    OutlinedTextField(value = anchorDate, onValueChange = { anchorDate = it }, label = { Text("Anchor Date (YYYY-MM-DD)") }, modifier = Modifier.fillMaxWidth(), singleLine = true)
                    errorMsg?.let { Text(it, color = SpendLogColors.Rose, style = MaterialTheme.typography.bodySmall) }
                    Button(
                        onClick = {
                            scope.launch {
                                runCatching {
                                    require(defaultAccountId.isNotEmpty()) { "Create an account first" }
                                    val amt = FinanceEngine.parseDecimalToMinor(amountText)
                                    planningRepository.createRecurringBill(principalId, workspaceId, title, "bills", defaultAccountId, amt, currency, anchorDate)
                                    title = ""
                                    amountText = ""
                                    errorMsg = null
                                }.onFailure { errorMsg = it.message }
                            }
                        },
                        colors = ButtonDefaults.buttonColors(containerColor = SpendLogColors.EmeraldAction),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Text("Add Recurring Bill")
                    }
                }
            }
        }

        if (bills.isEmpty()) {
            item { EmptyStateView(title = "No recurring bills", description = "Add subscriptions or rent so allowance accounts for upcoming dues.") }
        } else {
            items(bills, key = { it.id }) { bill ->
                SpendLogCard {
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(bill.title, fontWeight = FontWeight.SemiBold)
                            Text("Due ${bill.nextDueOn} · ${bill.frequency}${if (bill.paused) " (Paused)" else ""}", style = MaterialTheme.typography.bodySmall, color = SpendLogColors.InkSecondary)
                            Text(fmt(bill.amountMinor), fontWeight = FontWeight.Bold, color = SpendLogColors.EmeraldAction)
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            OutlinedButton(onClick = { scope.launch { planningRepository.toggleRecurringPaused(principalId, bill.id) } }) {
                                Text(if (bill.paused) "Resume" else "Pause")
                            }
                            Button(
                                onClick = { scope.launch { planningRepository.markRecurringPaid(principalId, bill.id) } },
                                colors = ButtonDefaults.buttonColors(containerColor = SpendLogColors.EmeraldAction),
                            ) {
                                Text("Pay")
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun ChallengesScreen(
    principalId: String,
    workspaceId: String,
    challenges: List<ChallengeEntity>,
    planningRepository: PlanningRepository,
    onBack: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    var title by remember { mutableStateOf("No-Takeout 7-Day Streak") }
    var daysText by remember { mutableStateOf("7") }

    LazyColumn(
        modifier = Modifier.fillMaxSize().background(SpendLogColors.Canvas),
        contentPadding = PaddingValues(horizontal = 17.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item { ScreenHeader(title = "Spending Challenges", onBack = onBack) }
        item {
            SpendLogCard {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(value = title, onValueChange = { title = it }, label = { Text("Challenge") }, modifier = Modifier.fillMaxWidth(), singleLine = true)
                    OutlinedTextField(value = daysText, onValueChange = { daysText = it }, label = { Text("Target Days") }, modifier = Modifier.fillMaxWidth(), singleLine = true)
                    Button(
                        onClick = {
                            scope.launch {
                                planningRepository.createChallenge(principalId, workspaceId, title, "food", daysText.toIntOrNull() ?: 7, 0L)
                            }
                        },
                        colors = ButtonDefaults.buttonColors(containerColor = SpendLogColors.EmeraldAction),
                        modifier = Modifier.fillMaxWidth(),
                    ) { Text("Start Challenge") }
                }
            }
        }
        items(challenges, key = { it.id }) { ch ->
            SpendLogCard {
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(ch.title, fontWeight = FontWeight.SemiBold)
                        Text("${ch.completedDays} / ${ch.targetDays} days", style = MaterialTheme.typography.bodySmall, color = SpendLogColors.InkSecondary)
                    }
                    Button(
                        onClick = { scope.launch { planningRepository.checkInChallenge(principalId, ch) } },
                        colors = ButtonDefaults.buttonColors(containerColor = SpendLogColors.EmeraldAction),
                    ) { Text("Check In") }
                }
            }
        }
    }
}

@Composable
fun SalaryPlannerScreen(
    overview: PlanOverviewState,
    masked: Boolean,
    onBack: () -> Unit,
) {
    var salaryInput by remember { mutableStateOf("60000") }
    val salaryMinor = runCatching { FinanceEngine.parseDecimalToMinor(salaryInput) }.getOrDefault(0L)
    val needs = (salaryMinor * 50L) / 100L
    val wants = (salaryMinor * 30L) / 100L
    val savings = salaryMinor - needs - wants
    fun fmt(m: Long) = if (masked) "₹••••" else FinanceEngine.formatMoneyDisplay(m)

    LazyColumn(
        modifier = Modifier.fillMaxSize().background(SpendLogColors.Canvas),
        contentPadding = PaddingValues(horizontal = 17.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item { ScreenHeader(title = "Salary Planner", onBack = onBack) }
        item {
            SpendLogCard {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(value = salaryInput, onValueChange = { salaryInput = it }, label = { Text("Monthly Take-Home (INR)") }, modifier = Modifier.fillMaxWidth(), singleLine = true)
                    Text("50% Needs: ${fmt(needs)}", fontWeight = FontWeight.SemiBold)
                    Text("30% Wants: ${fmt(wants)}", fontWeight = FontWeight.SemiBold)
                    Text("20% Savings/Goals: ${fmt(savings)}", fontWeight = FontWeight.SemiBold, color = SpendLogColors.EmeraldAction)
                    Text("Current Protected Reserves: ${fmt(overview.protectedReserveMinor)}", style = MaterialTheme.typography.bodySmall, color = SpendLogColors.InkSecondary)
                }
            }
        }
    }
}

@Composable
fun CycleCloseScreen(
    overview: PlanOverviewState,
    budgets: List<BudgetWithSpend>,
    masked: Boolean,
    onBack: () -> Unit,
) {
    fun fmt(m: Long) = if (masked) "₹••••" else FinanceEngine.formatMoneyDisplay(m)
    LazyColumn(
        modifier = Modifier.fillMaxSize().background(SpendLogColors.Canvas),
        contentPadding = PaddingValues(horizontal = 17.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item { ScreenHeader(title = "Cycle Close (${overview.cycleKey})", onBack = onBack) }
        item {
            SpendLogCard {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("Total Budgeted: ${fmt(overview.totalBudgetMinor)}", fontWeight = FontWeight.SemiBold)
                    Text("Total Spent in Budgets: ${fmt(overview.totalBudgetSpentMinor)}")
                    Text("Days Left: ${overview.daysRemaining}", color = SpendLogColors.InkSecondary)
                    Text("Categories tracked: ${budgets.size}", color = SpendLogColors.InkSecondary)
                }
            }
        }
    }
}

@Composable
fun FinancialCalendarScreen(
    bills: List<RecurringBillEntity>,
    masked: Boolean,
    onBack: () -> Unit,
) {
    fun fmt(m: Long) = if (masked) "₹••••" else FinanceEngine.formatMoneyDisplay(m)
    LazyColumn(
        modifier = Modifier.fillMaxSize().background(SpendLogColors.Canvas),
        contentPadding = PaddingValues(horizontal = 17.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item { ScreenHeader(title = "Financial Calendar", onBack = onBack) }
        if (bills.isEmpty()) {
            item { EmptyStateView(title = "No scheduled events", description = "Recurring bills appear here on their next due dates.") }
        } else {
            items(bills, key = { it.id }) { b ->
                SpendLogCard {
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Column {
                            Text(b.title, fontWeight = FontWeight.SemiBold)
                            Text(b.nextDueOn, style = MaterialTheme.typography.bodySmall, color = SpendLogColors.InkSecondary)
                        }
                        Text(fmt(b.amountMinor), fontWeight = FontWeight.Bold)
                    }
                }
            }
        }
    }
}

@Composable
internal fun ScreenHeader(title: String, onBack: () -> Unit) {
    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth()) {
        IconButton(onClick = onBack) {
            Icon(Icons.AutoMirrored.Rounded.ArrowBack, contentDescription = "Back", tint = SpendLogColors.Ink)
        }
        Text(title, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold, color = SpendLogColors.Ink)
    }
}
