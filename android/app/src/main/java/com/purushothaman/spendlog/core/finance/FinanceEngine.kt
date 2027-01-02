package com.purushothaman.spendlog.core.finance

import com.purushothaman.spendlog.core.database.TransactionEntity
import java.math.BigInteger
import java.time.LocalDate
import java.time.YearMonth
import kotlin.math.abs

data class AllowanceResult(
    val spendableMinor: Long,
    val dailyAllowanceMinor: Long,
    val shortageMinor: Long,
)

data class SplitResult(
    val sharesMinor: List<Long>,
    val receivableMinor: Long,
)

data class WhatIfResult(
    val baselineCloseMinor: Long,
    val scenarioCloseMinor: Long,
    val minimumMinor: Long,
)

object FinanceEngine {
    private val LONG_MIN_BI = BigInteger.valueOf(Long.MIN_VALUE)
    private val LONG_MAX_BI = BigInteger.valueOf(Long.MAX_VALUE)

    private fun BigInteger.toExactLong(): Long {
        require(this >= LONG_MIN_BI && this <= LONG_MAX_BI) { "Minor-unit overflow: $this" }
        return toLong()
    }

    fun parseDecimalToMinor(input: String, scale: Int = 2): Long {
        val trimmed = input.trim().replace(",", "")
        require(trimmed.isNotEmpty()) { "Amount cannot be empty" }
        val negative = trimmed.startsWith("-")
        val clean = if (negative || trimmed.startsWith("+")) trimmed.substring(1) else trimmed
        val parts = clean.split(".")
        require(parts.size <= 2) { "Invalid decimal format" }
        val wholeStr = parts[0].ifEmpty { "0" }
        require(wholeStr.all { it.isDigit() }) { "Invalid digits" }
        val fracRaw = if (parts.size == 2) parts[1] else ""
        require(fracRaw.all { it.isDigit() }) { "Invalid fraction digits" }
        require(fracRaw.length <= scale) { "Excess decimal precision (max $scale)" }
        val fracPadded = fracRaw.padEnd(scale, '0')
        val factor = BigInteger.TEN.pow(scale)
        val combined = BigInteger(wholeStr).multiply(factor).add(BigInteger(fracPadded))
        val signed = if (negative) combined.negate() else combined
        return signed.toExactLong()
    }

    fun formatMinorToDecimal(minor: Long, scale: Int = 2): String {
        val negative = minor < 0L
        val absBig = BigInteger.valueOf(minor).abs()
        val factor = BigInteger.TEN.pow(scale)
        val whole = absBig.divide(factor)
        val frac = absBig.remainder(factor).toString().padStart(scale, '0')
        return (if (negative) "-" else "") + "$whole.$frac"
    }

    fun formatMoneyDisplay(
        minor: Long,
        currency: String = "INR",
        decimals: Int = 0,
        showPlus: Boolean = false,
    ): String {
        val negative = minor < 0L
        val absBig = BigInteger.valueOf(minor).abs()
        val factor = BigInteger.TEN.pow(2)
        val whole = absBig.divide(factor)
        val frac = absBig.remainder(factor).toString().padStart(2, '0')

        val groupedWhole = if (currency.equals("INR", ignoreCase = true)) {
            formatIndianGrouping(whole.toString())
        } else {
            formatWesternGrouping(whole.toString())
        }

        val symbol = when (currency.uppercase()) {
            "INR" -> "₹"
            "USD" -> "$"
            "EUR" -> "€"
            "GBP" -> "£"
            else -> "$currency "
        }
        val sign = when {
            negative -> "-"
            showPlus && minor > 0L -> "+"
            else -> ""
        }
        return if (decimals > 0) "$sign$symbol$groupedWhole.${frac.take(decimals)}" else "$sign$symbol$groupedWhole"
    }

    private fun formatIndianGrouping(digits: String): String {
        if (digits.length <= 3) return digits
        val last3 = digits.takeLast(3)
        val rest = digits.dropLast(3)
        val groups = mutableListOf<String>()
        var i = rest.length
        while (i > 0) {
            val start = (i - 2).coerceAtLeast(0)
            groups.add(0, rest.substring(start, i))
            i = start
        }
        return groups.joinToString(",") + "," + last3
    }

    private fun formatWesternGrouping(digits: String): String {
        return digits.reversed().chunked(3).joinToString(",").reversed()
    }

    fun computeAllowance(
        liquidMinor: Long,
        dueMinor: Long,
        reserveMinor: Long,
        days: Int,
    ): AllowanceResult {
        val net = BigInteger.valueOf(liquidMinor)
            .subtract(BigInteger.valueOf(dueMinor))
            .subtract(BigInteger.valueOf(reserveMinor))
        if (net <= BigInteger.ZERO) {
            return AllowanceResult(
                spendableMinor = 0L,
                dailyAllowanceMinor = 0L,
                shortageMinor = net.abs().toExactLong(),
            )
        }
        val safeDays = days.coerceAtLeast(1)
        val daily = net.divide(BigInteger.valueOf(safeDays.toLong())).toExactLong()
        return AllowanceResult(
            spendableMinor = net.toExactLong(),
            dailyAllowanceMinor = daily,
            shortageMinor = 0L,
        )
    }

    fun applyOwnTransfer(
        sourceOpeningMinor: Long,
        targetOpeningMinor: Long,
        transferMinor: Long,
    ): Pair<Long, Long> {
        require(transferMinor > 0L) { "Transfer must be positive" }
        return (sourceOpeningMinor - transferMinor) to (targetOpeningMinor + transferMinor)
    }

    fun computeAccountBalance(
        accountId: String,
        openingBalanceMinor: Long,
        transactions: List<TransactionEntity>,
    ): Long {
        var bal = BigInteger.valueOf(openingBalanceMinor)
        for (tx in transactions) {
            if (tx.deletedAtEpochMs != null) continue
            val amt = BigInteger.valueOf(tx.amountMinor)
            when (tx.kind) {
                "income", "refund", "reimbursement", "borrow" -> {
                    if (tx.accountId == accountId) bal = bal.add(amt)
                }
                "expense", "split", "lend" -> {
                    if (tx.accountId == accountId) bal = bal.subtract(amt)
                }
                "transfer" -> {
                    if (tx.accountId == accountId) bal = bal.subtract(amt)
                    if (tx.targetAccountId == accountId) bal = bal.add(amt)
                }
                "repayment" -> {
                    if (tx.accountId == accountId) bal = bal.subtract(amt)
                    if (tx.targetAccountId == accountId) bal = bal.add(amt)
                }
                "adjustment" -> {
                    if (tx.accountId == accountId) bal = bal.add(amt)
                }
            }
        }
        return bal.toExactLong()
    }

    fun computeEqualSplit(amountMinor: Long, participants: Int): SplitResult {
        require(participants >= 2) { "Split requires at least 2 participants" }
        require(amountMinor > 0L) { "Split amount must be positive" }
        val base = amountMinor / participants
        val rem = (amountMinor % participants).toInt()
        val shares = List(participants) { idx -> if (idx == 0) base + rem else base }
        val receivable = amountMinor - shares[0]
        return SplitResult(sharesMinor = shares, receivableMinor = receivable)
    }

    fun monthlyOccurrenceFromAnchor(anchorDate: String, monthsAhead: Int): String {
        val anchor = LocalDate.parse(anchorDate)
        val targetYm = YearMonth.from(anchor).plusMonths(monthsAhead.toLong())
        val day = anchor.dayOfMonth.coerceAtMost(targetYm.lengthOfMonth())
        return targetYm.atDay(day).toString()
    }

    fun computeLoanPaymentMinor(principalMinor: Long, months: Int, annualRatePercent: Double): Long {
        require(months > 0 && principalMinor > 0L)
        if (annualRatePercent <= 0.0) return principalMinor / months
        val monthlyRate = annualRatePercent / 12.0 / 100.0
        val factor = Math.pow(1.0 + monthlyRate, months.toDouble())
        return Math.round(principalMinor * monthlyRate * factor / (factor - 1.0))
    }

    fun simulateWhatIf(
        openingMinor: Long,
        datedFlowsMinor: List<Long>,
        extraAfterIndex: Int,
        purchaseMinor: Long,
    ): WhatIfResult {
        var baseline = openingMinor
        for (f in datedFlowsMinor) baseline += f

        var scenario = openingMinor
        var minBal = scenario
        datedFlowsMinor.forEachIndexed { idx, flow ->
            scenario += flow
            if (scenario < minBal) minBal = scenario
            if (idx == extraAfterIndex) {
                scenario -= purchaseMinor
                if (scenario < minBal) minBal = scenario
            }
        }
        return WhatIfResult(
            baselineCloseMinor = baseline,
            scenarioCloseMinor = scenario,
            minimumMinor = minBal,
        )
    }

    fun applyIdempotentOperations(
        operationIds: List<String>,
        amountEachMinor: Long,
    ): Pair<Int, Long> {
        val seen = linkedSetOf<String>()
        for (op in operationIds) seen.add(op)
        return seen.size to (seen.size * amountEachMinor)
    }
}
