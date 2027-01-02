package com.purushothaman.spendlog.data.capture

import com.purushothaman.spendlog.core.finance.FinanceEngine
import java.math.BigDecimal
import java.net.URLDecoder
import java.nio.charset.StandardCharsets
import java.time.LocalDate

data class ParsedPaymentCapture(
    val sourceApp: String,
    val merchant: String,
    val amountMinor: Long,
    val kind: String,
    val suggestedCategory: String,
    val method: String,
    val dedupKey: String,
    val occurredOn: String = LocalDate.now().toString(),
)

object PaymentNotificationParser {
    const val PKG_GPAY = "com.google.android.apps.nbu.paisa.user"
    const val PKG_PHONEPE = "com.phonepe.app"

    private val SUPPORTED_PACKAGES = mapOf(
        PKG_GPAY to "gpay",
        PKG_PHONEPE to "phonepe",
    )

    private val AMOUNT_REGEX = Regex("""(?:₹|INR|Rs\.?)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)""", RegexOption.IGNORE_CASE)
    private val TO_MERCHANT_REGEX = Regex("""(?:to|at)\s+([A-Za-z0-9 &._'-]{2,40})""", RegexOption.IGNORE_CASE)
    private val FROM_MERCHANT_REGEX = Regex("""from\s+([A-Za-z0-9 &._'-]{2,40})""", RegexOption.IGNORE_CASE)

    fun isSupportedPackage(packageName: String): Boolean = packageName in SUPPORTED_PACKAGES

    fun parseNotification(
        packageName: String,
        title: String,
        text: String,
        timestampMs: Long,
    ): ParsedPaymentCapture? {
        val source = SUPPORTED_PACKAGES[packageName] ?: return null
        val combined = "$title $text".trim()
        val amountMatch = AMOUNT_REGEX.find(combined) ?: return null
        val amountMinor = runCatching {
            FinanceEngine.parseDecimalToMinor(amountMatch.groupValues[1])
        }.getOrNull() ?: return null
        if (amountMinor <= 0L) return null

        val lower = combined.lowercase()
        val isIncome = lower.contains("received") || lower.contains("credited") || lower.contains("cashback")
        val kind = if (isIncome) "income" else "expense"

        val merchantRaw = if (isIncome) {
            FROM_MERCHANT_REGEX.find(combined)?.groupValues?.getOrNull(1)
        } else {
            TO_MERCHANT_REGEX.find(combined)?.groupValues?.getOrNull(1)
        } ?: title.ifBlank { if (source == "gpay") "Google Pay" else "PhonePe" }

        val merchant = merchantRaw
            .replace(Regex("""\s+(?:via|using|on|upi).*$""", RegexOption.IGNORE_CASE), "")
            .trim()
            .ifBlank { "UPI Payment" }

        val bucket5Min = timestampMs / 300_000L
        val dedupKey = "$source|$kind|$amountMinor|${merchant.lowercase()}|$bucket5Min"

        return ParsedPaymentCapture(
            sourceApp = source,
            merchant = merchant,
            amountMinor = amountMinor,
            kind = kind,
            suggestedCategory = inferCategory(merchant, kind),
            method = "upi",
            dedupKey = dedupKey,
        )
    }

    fun parseVoiceText(input: String): ParsedPaymentCapture? =
        parseSmartEntries(input).firstOrNull()

    fun parseSmartEntries(input: String): List<ParsedPaymentCapture> {
        // Never split commas inside Indian-grouped numbers like ₹1,250 or ₹1,23,456.78
        val normalized = input.replace(Regex("""(?<=\d),(?=\d)"""), "")
        val explicitSegments = normalized.split(Regex("""(?:\+|;|\band\b|\bmattum\b|(?<!\d),(?!\d))""", RegexOption.IGNORE_CASE))
            .map { it.trim() }
            .filter { it.isNotEmpty() }

        // Also handle space-separated pairs like "Tea 20 lunch 150" when a single segment has multiple amounts
        val segments = mutableListOf<String>()
        val pairRegex = Regex("""[^\d₹]+?\s*(?:₹|INR|Rs\.?)?\s*[0-9]+(?:\.[0-9]+)?\s*k?\b(?:\s*(?:kuduthen|selavu|potten|vanginen|varavu|received|paid|ரூபாய்|வந்தது))?""", RegexOption.IGNORE_CASE)
        for (seg in explicitSegments) {
            val amountHits = Regex("""[0-9]+(?:\.[0-9]+)?\s*k?\b""", RegexOption.IGNORE_CASE).findAll(seg).count()
            if (amountHits > 1) {
                val matches = pairRegex.findAll(seg).map { it.value.trim() }.filter { it.isNotEmpty() }.toList()
                if (matches.size > 1) segments.addAll(matches) else segments.add(seg)
            } else {
                segments.add(seg)
            }
        }

        val results = mutableListOf<ParsedPaymentCapture>()
        for ((idx, seg) in segments.withIndex()) {
            parseSingleSmartSegment(seg, idx)?.let { results.add(it) }
        }
        return results
    }

    private fun parseSingleSmartSegment(clean: String, index: Int): ParsedPaymentCapture? {
        val kMatch = Regex("""([0-9]+(?:\.[0-9]+)?)\s*k\b""", RegexOption.IGNORE_CASE).find(clean)
        val numRegex = Regex("""([0-9]+(?:\.[0-9]{1,2})?)""")
        val amountMinor = if (kMatch != null) {
            // Exact decimal scaling (* 1000 * 100 minor units) with zero floating point (API 29+ safe)
            val scaled = runCatching {
                val bd = BigDecimal(kMatch.groupValues[1]).movePointRight(5)
                require(bd >= BigDecimal(Long.MIN_VALUE) && bd <= BigDecimal(Long.MAX_VALUE)) { "Overflow" }
                bd.toLong()
            }.getOrNull() ?: return null
            scaled
        } else {
            val numMatch = numRegex.find(clean) ?: return null
            runCatching { FinanceEngine.parseDecimalToMinor(numMatch.groupValues[1]) }.getOrNull() ?: return null
        }
        if (amountMinor <= 0L) return null

        val lower = clean.lowercase()
        val isIncome = lower.contains("received") || lower.contains("earned") || lower.contains("salary") ||
            lower.contains("refund") || lower.contains("vanginen") || lower.contains("varavu") ||
            clean.contains("சம்பளம்") || clean.contains("வந்தது")
        val kind = if (isIncome) "income" else "expense"

        val today = LocalDate.now()
        val occurredOn = when {
            lower.contains("nethu") || clean.contains("நேற்று") -> today.minusDays(1).toString()
            lower.contains("naalai") || clean.contains("நாளை") -> today.plusDays(1).toString()
            else -> today.toString()
        }

        val tokenToStrip = kMatch?.value ?: numRegex.find(clean)?.value.orEmpty()
        val merchant = TO_MERCHANT_REGEX.find(clean)?.groupValues?.getOrNull(1)
            ?: FROM_MERCHANT_REGEX.find(clean)?.groupValues?.getOrNull(1)
            ?: clean.replace(tokenToStrip, "")
                .replace(Regex("""[₹]|\b(spent|paid|received|for|on|rs|inr|rupees|ku|kuduthen|selavu|potten|vanginen|varavu|inniku|nethu|naalai)\b""", RegexOption.IGNORE_CASE), "")
                .replace("ரூபாய்", "")
                .replace("வந்தது", "")
                .replace("நேற்று", "")
                .replace("இன்று", "")
                .trim()
                .ifBlank { "Smart Entry" }

        return ParsedPaymentCapture(
            sourceApp = "voice",
            merchant = merchant,
            amountMinor = amountMinor,
            kind = kind,
            suggestedCategory = inferCategory(merchant, kind),
            method = "upi",
            dedupKey = "voice|$kind|$amountMinor|${merchant.lowercase()}|$occurredOn|${System.currentTimeMillis()}|$index",
            occurredOn = occurredOn,
        )
    }

    fun parseUpiQrUri(uriString: String): ParsedPaymentCapture? {
        val trimmed = uriString.trim()
        if (!trimmed.startsWith("upi://pay", ignoreCase = true)) return null
        val query = trimmed.substringAfter('?', "")
        if (query.isEmpty()) return null
        val params = query.split("&").mapNotNull { part ->
            val idx = part.indexOf('=')
            if (idx <= 0) null else {
                val k = part.substring(0, idx).lowercase()
                val v = URLDecoder.decode(part.substring(idx + 1), StandardCharsets.UTF_8.name())
                k to v
            }
        }.toMap()

        val merchant = params["pn"]?.takeIf { it.isNotBlank() }
            ?: params["pa"]?.substringBefore('@')?.takeIf { it.isNotBlank() }
            ?: "UPI Merchant"
        val amStr = params["am"] ?: return null
        val amountMinor = runCatching { FinanceEngine.parseDecimalToMinor(amStr) }.getOrNull() ?: return null
        if (amountMinor <= 0L) return null

        return ParsedPaymentCapture(
            sourceApp = "qr",
            merchant = merchant,
            amountMinor = amountMinor,
            kind = "expense",
            suggestedCategory = inferCategory(merchant, "expense"),
            method = "upi",
            dedupKey = "qr|expense|$amountMinor|${merchant.lowercase()}|${System.currentTimeMillis()}",
        )
    }

    private fun inferCategory(merchant: String, kind: String): String {
        if (kind == "income") return "income"
        val m = merchant.lowercase()
        return when {
            m.contains("swiggy") || m.contains("zomato") || m.contains("bhavan") || m.contains("cafe") || m.contains("coffee") || m.contains("starbucks") || m.contains("restaurant") || m.contains("tea") -> "food"
            m.contains("uber") || m.contains("ola") || m.contains("metro") || m.contains("fuel") -> "travel"
            m.contains("jio") || m.contains("airtel") || m.contains("bescom") || m.contains("electricity") -> "bills"
            m.contains("amazon") || m.contains("flipkart") || m.contains("myntra") -> "shopping"
            else -> "general"
        }
    }
}
