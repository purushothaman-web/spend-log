package com.purushothaman.spendlog

import com.purushothaman.spendlog.core.database.TransactionEntity
import com.purushothaman.spendlog.core.finance.FinanceEngine
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class FinanceParityTest {
    @Test
    fun matchesAll11SharedFinanceVectorsAndIndianGrouping() {
        // 1. decimal
        assertEquals(18050L, FinanceEngine.parseDecimalToMinor("180.50"))
        assertEquals("180.50", FinanceEngine.formatMinorToDecimal(18050L))
        assertEquals("74.50", FinanceEngine.formatMinorToDecimal(10000L - 2550L))

        // 2. allowance
        val allowance = FinanceEngine.computeAllowance(
            liquidMinor = 5_000_000L,
            dueMinor = 1_500_000L,
            reserveMinor = 500_000L,
            days = 15,
        )
        assertEquals(3_000_000L, allowance.spendableMinor)
        assertEquals(200_000L, allowance.dailyAllowanceMinor)
        assertEquals(0L, allowance.shortageMinor)

        // 3. shortfall
        val shortfall = FinanceEngine.computeAllowance(
            liquidMinor = 1_000_000L,
            dueMinor = 1_500_000L,
            reserveMinor = 200_000L,
            days = 10,
        )
        assertEquals(0L, shortfall.spendableMinor)
        assertEquals(0L, shortfall.dailyAllowanceMinor)
        assertEquals(700_000L, shortfall.shortageMinor)

        // 4. transfer
        val (srcAfter, tgtAfter) = FinanceEngine.applyOwnTransfer(1_000_000L, 200_000L, 250_000L)
        assertEquals(750_000L, srcAfter)
        assertEquals(450_000L, tgtAfter)

        // 5. split
        val split = FinanceEngine.computeEqualSplit(10_000L, 3)
        assertEquals(listOf(3334L, 3333L, 3333L), split.sharesMinor)
        assertEquals(6666L, split.receivableMinor)

        // 6. card balance with expense + repayment
        val cardBalance = FinanceEngine.computeAccountBalance(
            accountId = "card-1",
            openingBalanceMinor = 0L,
            transactions = listOf(
                TransactionEntity("tx-1", "p", "w", "card-1", null, "expense", 120_000L, "INR", "2027-01-05", "Flight", "travel", "card"),
                TransactionEntity("tx-2", "p", "w", "bank-1", "card-1", "repayment", 50_000L, "INR", "2027-01-10", "Card Pay", "repayment", "upi"),
            ),
        )
        assertEquals(-70_000L, cardBalance)

        // 7. schedule end-of-month clamping
        assertEquals("2026-02-28", FinanceEngine.monthlyOccurrenceFromAnchor("2026-01-31", 1))

        // 8. leap day clamping
        assertEquals("2025-02-28", FinanceEngine.monthlyOccurrenceFromAnchor("2024-02-29", 12))

        // 9. loan EMI
        val emi = FinanceEngine.computeLoanPaymentMinor(10_000_000L, 12, 12.0)
        assertTrue(emi in 888_480L..888_500L)

        // 10. what-if simulation
        val whatIf = FinanceEngine.simulateWhatIf(
            openingMinor = 1_000_000L,
            datedFlowsMinor = listOf(-100_000L, -200_000L, 500_000L),
            extraAfterIndex = 1,
            purchaseMinor = 800_000L,
        )
        assertEquals(1_200_000L, whatIf.baselineCloseMinor)
        assertEquals(400_000L, whatIf.scenarioCloseMinor)
        assertEquals(-100_000L, whatIf.minimumMinor)

        // 11. idempotent retry
        val (appliedCount, appliedTotal) = FinanceEngine.applyIdempotentOperations(
            listOf("op-1", "op-1", "op-2"),
            10_000L,
        )
        assertEquals(2, appliedCount)
        assertEquals(20_000L, appliedTotal)

        // Indian grouping formatting
        assertEquals("₹1,23,456", FinanceEngine.formatMoneyDisplay(12_345_600L, "INR", 0))
        assertEquals("+₹180.50", FinanceEngine.formatMoneyDisplay(18_050L, "INR", 2, showPlus = true))
    }
}
