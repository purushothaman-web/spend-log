package com.purushothaman.spendlog.data.intelligence

import com.purushothaman.spendlog.core.database.SpendLogDao
import com.purushothaman.spendlog.core.database.TransactionEntity
import com.purushothaman.spendlog.core.finance.FinanceEngine
import com.purushothaman.spendlog.core.network.AssistantQueryRequest
import com.purushothaman.spendlog.core.network.CitedTransactionDto
import com.purushothaman.spendlog.core.network.SpendLogApi
import com.purushothaman.spendlog.core.preferences.UserPreferences
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.combine
import java.time.DayOfWeek
import java.time.LocalDate
import java.time.YearMonth
import javax.inject.Inject
import javax.inject.Singleton

data class CategorySpendSlice(
    val categoryId: String,
    val totalMinor: Long,
    val sharePercent: Int,
)

data class InsightsState(
    val totalSpentMinor: Long,
    val averageExpenseMinor: Long,
    val weekendSpendMinor: Long,
    val weekdaySpendMinor: Long,
    val topCategory: String,
    val topMerchant: String,
    val categories: List<CategorySpendSlice>,
    val anomalies: List<TransactionEntity>,
)

data class HealthScoreState(
    val score: Int,
    val grade: String,
    val savingsRatePercent: Int,
    val liquidMinor: Long,
    val protectedReserveMinor: Long,
    val debtMinor: Long,
    val summary: String,
)

data class MonthlyReplayState(
    val cycleKey: String,
    val incomeMinor: Long,
    val expenseMinor: Long,
    val netSavedMinor: Long,
    val transactionCount: Int,
    val topCategory: String,
    val topMerchant: String,
)

data class AssistantReply(
    val intent: String,
    val answer: String,
    val explanation: String?,
    val citedTransactions: List<CitedTransactionDto>,
    val sampleSize: Int,
    val totalEntries: Int,
    val sampleLimited: Boolean,
    val source: String, // "cloud" or "local"
)

@Singleton
class IntelligenceRepository @Inject constructor(
    private val dao: SpendLogDao,
    private val api: SpendLogApi,
) {
    private fun isCloud(principalId: String): Boolean =
        principalId != UserPreferences.PRINCIPAL_LOCAL && principalId != UserPreferences.PRINCIPAL_DEMO

    fun observeInsights(principalId: String, workspaceId: String): Flow<InsightsState> {
        return combine(
            dao.observeTransactions(principalId, workspaceId),
            dao.observeActiveAccounts(principalId, workspaceId),
        ) { txs, _ ->
            val expenses = txs.filter { it.kind == "expense" || it.kind == "split" }
            val total = expenses.sumOf { it.amountMinor }
            val avg = if (expenses.isEmpty()) 0L else total / expenses.size

            var weekend = 0L
            var weekday = 0L
            val byCategory = linkedMapOf<String, Long>()
            val byMerchant = linkedMapOf<String, Long>()

            for (tx in expenses) {
                byCategory[tx.categoryId] = (byCategory[tx.categoryId] ?: 0L) + tx.amountMinor
                byMerchant[tx.merchant] = (byMerchant[tx.merchant] ?: 0L) + tx.amountMinor
                val dow = runCatching { LocalDate.parse(tx.occurredOn).dayOfWeek }.getOrNull()
                if (dow == DayOfWeek.SATURDAY || dow == DayOfWeek.SUNDAY) {
                    weekend += tx.amountMinor
                } else {
                    weekday += tx.amountMinor
                }
            }

            val slices = byCategory.entries
                .sortedByDescending { it.value }
                .map { (cat, amt) ->
                    val pct = if (total > 0L) ((amt * 100L) / total).toInt() else 0
                    CategorySpendSlice(cat, amt, pct)
                }

            val anomalies = if (avg > 0L) expenses.filter { it.amountMinor >= avg * 2L }.take(5) else emptyList()

            InsightsState(
                totalSpentMinor = total,
                averageExpenseMinor = avg,
                weekendSpendMinor = weekend,
                weekdaySpendMinor = weekday,
                topCategory = slices.firstOrNull()?.categoryId ?: "—",
                topMerchant = byMerchant.maxByOrNull { it.value }?.key ?: "—",
                categories = slices,
                anomalies = anomalies,
            )
        }
    }

    fun observeFinancialHealth(principalId: String, workspaceId: String): Flow<HealthScoreState> {
        return combine(
            dao.observeActiveAccounts(principalId, workspaceId),
            dao.observeTransactions(principalId, workspaceId),
            dao.observeGoals(principalId, workspaceId),
            dao.observeLoans(principalId, workspaceId),
        ) { accounts, txs, goals, loans ->
            var liquid = 0L
            for (acc in accounts) {
                if (acc.type != "credit_card" && acc.type != "loan") {
                    liquid += FinanceEngine.computeAccountBalance(acc.id, acc.openingBalanceMinor, txs)
                }
            }
            val reserve = goals.filter { it.protectedReserve }.sumOf { it.currentMinor }
            val debt = loans.sumOf { it.remainingMinor }
            val income = txs.filter { it.kind == "income" }.sumOf { it.amountMinor }
            val expense = txs.filter { it.kind == "expense" || it.kind == "split" }.sumOf { it.amountMinor }
            val savingsRate = if (income > 0L) (((income - expense) * 100L) / income).toInt().coerceIn(-100, 100) else 0

            var score = 50
            if (liquid > 0L) score += 15
            if (reserve > 0L) score += 15
            if (savingsRate >= 20) score += 15 else if (savingsRate > 0) score += 8
            if (debt == 0L || liquid > debt) score += 5 else score -= 10
            val clamped = score.coerceIn(0, 100)
            val grade = when {
                clamped >= 85 -> "Strong"
                clamped >= 65 -> "Steady"
                clamped >= 45 -> "Watch"
                else -> "Tight"
            }
            val summary = "Savings rate $savingsRate% · Liquid ${FinanceEngine.formatMoneyDisplay(liquid)} · Reserves ${FinanceEngine.formatMoneyDisplay(reserve)}"
            HealthScoreState(
                score = clamped,
                grade = grade,
                savingsRatePercent = savingsRate,
                liquidMinor = liquid,
                protectedReserveMinor = reserve,
                debtMinor = debt,
                summary = summary,
            )
        }
    }

    fun observeMonthlyReplay(principalId: String, workspaceId: String): Flow<MonthlyReplayState> {
        val cycleKey = YearMonth.now().toString()
        return combine(
            dao.observeTransactions(principalId, workspaceId),
            dao.observeActiveAccounts(principalId, workspaceId),
        ) { txs, _ ->
            val cycleTxs = txs.filter { it.occurredOn.startsWith(cycleKey) }
            val income = cycleTxs.filter { it.kind == "income" }.sumOf { it.amountMinor }
            val expenses = cycleTxs.filter { it.kind == "expense" || it.kind == "split" }
            val expenseMinor = expenses.sumOf { it.amountMinor }
            val topCat = expenses.groupBy { it.categoryId }.maxByOrNull { (_, l) -> l.sumOf { it.amountMinor } }?.key ?: "—"
            val topMerch = expenses.groupBy { it.merchant }.maxByOrNull { (_, l) -> l.sumOf { it.amountMinor } }?.key ?: "—"

            MonthlyReplayState(
                cycleKey = cycleKey,
                incomeMinor = income,
                expenseMinor = expenseMinor,
                netSavedMinor = income - expenseMinor,
                transactionCount = cycleTxs.size,
                topCategory = topCat,
                topMerchant = topMerch,
            )
        }
    }

    suspend fun askAssistant(
        principalId: String,
        workspaceId: String,
        question: String,
        useGemini: Boolean,
    ): AssistantReply {
        if (isCloud(principalId)) {
            val remote = runCatching {
                api.queryAssistant(
                    AssistantQueryRequest(
                        workspaceId = workspaceId,
                        useGemini = useGemini,
                        question = question.trim(),
                    )
                )
            }.getOrNull()
            val data = remote?.body()?.data
            if (remote != null && remote.isSuccessful && data != null) {
                return AssistantReply(
                    intent = data.intent,
                    answer = data.answer,
                    explanation = data.explanation,
                    citedTransactions = data.citedTransactions,
                    sampleSize = data.sampleSize,
                    totalEntries = data.totalEntries,
                    sampleLimited = data.sampleLimited,
                    source = "cloud",
                )
            }
        }

        // Deterministic offline/local fallback from encrypted Room
        val allTxs = dao.getActiveTransactions(principalId, workspaceId)
        val sample = allTxs.take(100)
        val income = sample.filter { it.kind == "income" }.sumOf { it.amountMinor }
        val expense = sample.filter { it.kind == "expense" || it.kind == "split" }.sumOf { it.amountMinor }
        val lower = question.lowercase()
        val intent = when {
            lower.contains("afford") || lower.contains("buy") -> "affordability"
            lower.contains("save") || lower.contains("health") -> "health"
            else -> "summary"
        }
        val answer = if (intent == "affordability") {
            "Local net surplus across ${sample.size} entries is ${FinanceEngine.formatMoneyDisplay(income - expense, showPlus = true)}. Use Forecast to test your purchase."
        } else {
            "Across ${sample.size} entries, income is ${FinanceEngine.formatMoneyDisplay(income, showPlus = true)} and expenses are ${FinanceEngine.formatMoneyDisplay(expense)}."
        }

        return AssistantReply(
            intent = intent,
            answer = answer,
            explanation = if (useGemini) "Gemini explanation requires a signed-in cloud connection; showing deterministic local ledger summary." else null,
            citedTransactions = sample.take(5).map {
                CitedTransactionDto(
                    id = it.id,
                    merchant = it.merchant,
                    occurredOn = it.occurredOn,
                    amountMinor = it.amountMinor.toString(),
                    categoryId = it.categoryId,
                )
            },
            sampleSize = sample.size,
            totalEntries = allTxs.size,
            sampleLimited = allTxs.size > sample.size,
            source = "local",
        )
    }
}
