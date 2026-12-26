package com.findos.forwarder

import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import java.util.TimeZone

/**
 * Pure on-device parser for UPI payment confirmation screens (green-tick success receipts)
 * in Google Pay, PhonePe, Paytm, Super.money, BHIM, CRED, and Amazon Pay.
 *
 * Strictly rejects PIN/OTP/checkout/pending/failed screens and scrollable transaction history lists.
 */
object PaymentScreenParser {

    private val CURRENCY_ONLY_RE = Regex("""^(?:₹|rs\.?|inr)$""", RegexOption.IGNORE_CASE)
    private val STARTS_WITH_NUM_RE = Regex("""^[0-9][0-9,]*(?:\.[0-9]{1,2})?(?:\b|\s|$)""")

    private val CURRENCY_AMOUNT_RE = Regex(
        """(?:₹|\bRs\.?|\bINR)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)""",
        RegexOption.IGNORE_CASE,
    )

    private val BALANCE_FRAG_RE = Regex(
        """\b(?:avl\.?|available|avail\.?|a/c\s+bal(?:ance)?|wallet\s+bal(?:ance)?|total\s+bal(?:ance)?)\b(?:\s*(?:is|as\s+on|:|=))?\s*(?:₹|\bRs\.?|\bINR)?\s*[0-9][0-9,]*(?:\.[0-9]{1,2})?""",
        RegexOption.IGNORE_CASE,
    )

    private val PROMO_NOISE_RE = Regex(
        """\b(?:cashback|reward|scratch\s*card|win\s+up\s*to|you\s+won|won\s+(?:₹|rs\.?|inr)|earn(?:ed)?\s+(?:up\s+to\s+)?(?:₹|rs\.?|inr)|supercoins?|voucher|coupon|discount|referral|refer\s+and\s+earn|assured\s+cashback)\b""",
        RegexOption.IGNORE_CASE,
    )

    private val BLOCKED_SCREEN_RE = Regex(
        """\b(?:enter\s+(?:\d+[- ]?digit\s+)?(?:upi\s*)?pin|upi\s*pin|enter\s+pin|pay\s+now|proceed\s+to\s+pay|approve\s+to\s+pay|select\s+bank|choose\s+account|add\s+bank\s+account|payment\s+processing|in\s+progress|awaiting|timed\s*out|payment\s+failed|transaction\s+failed|declined|unsuccessful|cancelled|collect\s+request|request\s+money|requested\s+money|scan\s+any\s+(?:upi\s+)?qr)\b""",
        RegexOption.IGNORE_CASE,
    )

    private val HISTORY_SCREEN_RE = Regex(
        """\b(?:transaction\s+history|payment\s+history|recent\s+transactions|all\s+transactions|balance\s*&\s*history|search\s+transactions|filter\s+by|download\s+statement|passbook|payment\s+activity)\b""",
        RegexOption.IGNORE_CASE,
    )

    private val STALE_RELATIVE_DATE_RE = Regex(
        """\b(?:yesterday|\d+\s+(?:days?|weeks?|months?|years?)\s+ago)\b""",
        RegexOption.IGNORE_CASE,
    )

    private val PAID_ROW_MULTI_RE = Regex(
        """\b(?:paid\s+to|sent\s+to|received\s+from)\b""",
        RegexOption.IGNORE_CASE,
    )

    private val SUCCESS_CONFIRM_RE = Regex(
        """\b(?:payment\s+successful|paid\s+successfully|transaction\s+successful|money\s+sent(?:\s+successfully)?|sent\s+successfully|transfer\s+successful|payment\s+completed|paid\s+to)\b|\bpaid\s+(?:₹|\bRs\.?|\bINR)\s*[0-9]|\bpayment\s+of\s+(?:₹|\bRs\.?|\bINR)\s*[0-9]""",
        RegexOption.IGNORE_CASE,
    )

    private val COMPLETED_WORD_RE = Regex("""\bcompleted\b""", RegexOption.IGNORE_CASE)
    private val RECEIPT_CONTEXT_RE = Regex(
        """\b(?:upi\s*(?:transaction\s*(?:id|no\.?)|ref(?:\s*(?:no\.?|id))?|utr)|utr|paid|sent|received|credited|payment)\b""",
        RegexOption.IGNORE_CASE,
    )
    private val CREDIT_RECEIPT_RE = Regex(
        """\b(?:received\s+(?:from|₹|rs\.?|inr)|(?:paid|sent)\s+you|money\s+received|credited\s+to)\b""",
        RegexOption.IGNORE_CASE,
    )

    private val UPI_LITE_TOPUP_RE = Regex(
        """\b(?:upi\s+lite\s+top[- ]?up|upi\s+lite\b[^.\n]{0,30}?\btop[- ]?up|top[- ]?up\b[^.\n]{0,30}?\bupi\s+lite)\b""",
        RegexOption.IGNORE_CASE,
    )

    private val MONTH_MAP = mapOf(
        "jan" to 1, "feb" to 2, "mar" to 3, "apr" to 4, "may" to 5, "jun" to 6,
        "jul" to 7, "aug" to 8, "sep" to 9, "oct" to 10, "nov" to 11, "dec" to 12,
    )

    private val DAY_MONTH_NO_YEAR_RE = Regex(
        """\b(\d{1,2})\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\b""",
        RegexOption.IGNORE_CASE,
    )

    private val MONTH_DAY_NO_YEAR_RE = Regex(
        """\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+(\d{1,2})\b(?!\s*,?\s*\d{4})""",
        RegexOption.IGNORE_CASE,
    )

    private val GENERIC_LABEL_NOISE_RE = Regex(
        """^(?:payment\s+successful|paid\s+successfully|transaction\s+successful|money\s+sent|sent\s+successfully|completed|done|share|share\s+receipt|share\s+screenshot|view\s+details|split\s+expense|pay\s+again|verified|google\s+pay|phonepe|paytm|super\.?money|supermoney|bhim|cred|amazon\s+pay|upi\s+lite|banking\s+name)$""",
        RegexOption.IGNORE_CASE,
    )

    /**
     * Parses text nodes collected from a scoped UPI app confirmation window.
     * Returns null unless the nodes cleanly represent a single completed today-dated payment.
     */
    fun parseScreen(
        @Suppress("UNUSED_PARAMETER") appPackage: String,
        rawNodes: List<String>,
        hasScrollableList: Boolean = false,
        capturedAtMs: Long = System.currentTimeMillis(),
        tzId: String = "Asia/Kolkata",
        allowPastDate: Boolean = false,
    ): ParsedTransaction? {
        val normalizedNodes = normalizeNodes(rawNodes)
        if (normalizedNodes.isEmpty()) return null

        val joinedAll = normalizedNodes.joinToString("\n")
        if (TransactionParser.looksSensitive(joinedAll)) return null
        if (BLOCKED_SCREEN_RE.containsMatchIn(joinedAll)) return null
        if (HISTORY_SCREEN_RE.containsMatchIn(joinedAll)) return null
        if (!allowPastDate) {
            if (STALE_RELATIVE_DATE_RE.containsMatchIn(joinedAll)) return null
            if (containsStaleDate(joinedAll, capturedAtMs, tzId)) return null
        }

        // Drop cashback/reward promo noise banners before validating transaction amounts.
        val nonPromoNodes = normalizedNodes.filterNot { node -> PROMO_NOISE_RE.containsMatchIn(node) }
        if (nonPromoNodes.isEmpty()) return null
        val nonPromoText = nonPromoNodes.joinToString("\n")

        val multiRowCheckText = if (CREDIT_RECEIPT_RE.containsMatchIn(nonPromoText)) {
            Regex("""\bpaid\s+(?:to|by)\s+[^\n]*\b\d{4}\b""", RegexOption.IGNORE_CASE).replace(nonPromoText, " ")
        } else {
            nonPromoText
        }
        if (PAID_ROW_MULTI_RE.findAll(multiRowCheckText).count() > 1) return null

        val amount = extractSingleAmount(nonPromoText) ?: return null

        val isUpiLite = UPI_LITE_TOPUP_RE.containsMatchIn(nonPromoText)
        val isCreditReceipt = allowPastDate &&
            !isUpiLite &&
            !Regex("""\bself\s+transfer\b""", RegexOption.IGNORE_CASE).containsMatchIn(nonPromoText) &&
            CREDIT_RECEIPT_RE.containsMatchIn(nonPromoText)
        val hasSuccessPhrase =
            SUCCESS_CONFIRM_RE.containsMatchIn(nonPromoText) ||
                (COMPLETED_WORD_RE.containsMatchIn(nonPromoText) && RECEIPT_CONTEXT_RE.containsMatchIn(nonPromoText)) ||
                (isCreditReceipt && RECEIPT_CONTEXT_RE.containsMatchIn(nonPromoText)) ||
                (isUpiLite && Regex("""\b(?:successful|completed|done)\b""", RegexOption.IGNORE_CASE).containsMatchIn(nonPromoText))
        if (!hasSuccessPhrase) return null

        // Avoid reading long scrollable pages if it somehow lacked explicit history keywords
        if (hasScrollableList && nonPromoNodes.size > 40) {
            val rowCount = nonPromoNodes.count { CURRENCY_AMOUNT_RE.containsMatchIn(it) }
            if (rowCount >= 3) return null
        }

        val refNo = extractScreenRefNo(nonPromoText)
        val party = TransactionParser.redactSensitiveText(
            if (isCreditReceipt) extractCreditScreenParty(nonPromoNodes) else extractScreenParty(nonPromoNodes, isUpiLite),
        ).ifBlank { if (isUpiLite) "UPI LITE Top-up" else "UPI transaction" }
        val date = TransactionParser.extractSmsDate(nonPromoText) ?: formatDate(capturedAtMs, tzId)

        return ParsedTransaction(
            amount = amount,
            transactionType = if (isCreditReceipt) "CREDITED" else "DEBITED",
            date = date,
            party = party,
            refNo = refNo,
            isTransfer = isUpiLite,
            isUpiLiteTopUp = isUpiLite,
        )
    }

    private fun normalizeNodes(rawNodes: List<String>): List<String> {
        val cleaned = rawNodes
            .map { it.replace(Regex("""[ \t]+"""), " ").trim() }
            .filter { it.isNotEmpty() }

        val merged = mutableListOf<String>()
        var i = 0
        while (i < cleaned.size) {
            val cur = cleaned[i]
            if (CURRENCY_ONLY_RE.matches(cur) && i + 1 < cleaned.size && STARTS_WITH_NUM_RE.containsMatchIn(cleaned[i + 1])) {
                val combined = "$cur${cleaned[i + 1]}"
                if (merged.lastOrNull() != combined) merged.add(combined)
                i += 2
            } else {
                if (merged.lastOrNull() != cur) merged.add(cur)
                i += 1
            }
        }
        return merged
    }

    private fun extractSingleAmount(text: String): String? {
        val withoutBalance = BALANCE_FRAG_RE.replace(text, " ")
        val matches = CURRENCY_AMOUNT_RE.findAll(withoutBalance).toList()
        if (matches.isEmpty() || matches.size >= 4) return null

        val distinct = LinkedHashSet<String>()
        for (m in matches) {
            val num = m.groupValues[1].replace(",", "").toDoubleOrNull() ?: continue
            if (num.isFinite() && num > 0.0) {
                distinct.add(String.format(Locale.US, "%.2f", num))
            }
        }
        if (distinct.size != 1) return null
        return distinct.first()
    }

    private fun extractScreenRefNo(text: String): String? {
        // Prefer standard 12-digit numeric UPI Ref / UTR when multiple IDs exist (e.g. PhonePe Transaction ID + UTR).
        Regex(
            """\b(?:utr(?:\s*(?:no\.?|number|id))?|upi\s*(?:transaction\s*(?:id|no\.?)|ref(?:\s*(?:no\.?|id))?|utr)|ref(?:erence)?\s*(?:no\.?|id)|refno)\s*(?:[:#-]|is)?\s*([0-9]{12}|[A-Z0-9]{6,32})\b""",
            RegexOption.IGNORE_CASE,
        ).findAll(text).forEach { m ->
            val candidate = m.groupValues[1].uppercase(Locale.ROOT)
            if (candidate.length == 12 && candidate.all { it.isDigit() }) return candidate
        }

        Regex(
            """\b(?:utr(?:\s*(?:no\.?|number|id))?|upi\s*(?:transaction\s*(?:id|no\.?)|ref(?:\s*(?:no\.?|id))?|utr)|transaction\s*(?:id|no\.?)|txn\s*(?:id|no\.?)|ref(?:erence)?\s*(?:no\.?|id)|refno)\s*(?:[:#-]|is)?\s*([A-Z0-9]{6,32})\b""",
            RegexOption.IGNORE_CASE,
        ).find(text)?.let { m ->
            val candidate = m.groupValues[1].uppercase(Locale.ROOT)
            if (candidate.any { it.isDigit() }) return candidate
        }

        return TransactionParser.extractRefNo(text)
    }

    private fun extractScreenParty(nodes: List<String>, isUpiLite: Boolean): String {
        if (isUpiLite) return "UPI LITE Top-up"

        // Pass 1: inline prefix on a single node ("Paid to Swiggy", "To Rahul Sharma")
        val inlineToRe = Regex("""^(?:paid\s+to|sent\s+to|to)\s+(.+)$""", RegexOption.IGNORE_CASE)
        for (node in nodes) {
            val m = inlineToRe.find(node) ?: continue
            val candidate = cleanScreenParty(m.groupValues[1])
            if (isUsableParty(candidate)) return candidate
        }

        // Pass 2: label node ("Paid to", "To", "Payee") followed by value node
        val labelOnlyRe = Regex("""^(?:paid\s+to|sent\s+to|to|payee|recipient)\s*:?$""", RegexOption.IGNORE_CASE)
        for (i in 0 until nodes.size - 1) {
            if (!labelOnlyRe.matches(nodes[i])) continue
            for (offset in 1..2) {
                val next = nodes.getOrNull(i + offset) ?: break
                if (CURRENCY_AMOUNT_RE.containsMatchIn(next) || GENERIC_LABEL_NOISE_RE.matches(next)) continue
                val candidate = cleanScreenParty(next)
                if (isUsableParty(candidate)) return candidate
            }
        }

        // Pass 3: full sentence ("Payment of ₹150.00 to Ramesh Kumar successful")
        val joined = nodes.joinToString("\n")
        Regex(
            """\b(?:payment\s+of|paid|sent)\s+(?:₹|\bRs\.?|\bINR)?\s*[0-9,.]+\s+to\s+(.+?)(?=\s+(?:successful|completed|via|on|at|upi|ref|utr)\b|[.,\n]|$)""",
            RegexOption.IGNORE_CASE,
        ).find(joined)?.let { m ->
            val candidate = cleanScreenParty(m.groupValues[1])
            if (isUsableParty(candidate)) return candidate
        }

        return "UPI transaction"
    }

    private fun extractCreditScreenParty(nodes: List<String>): String {
        val inlineFromRe = Regex("""^(?:received\s+from|from)\s+(.+)$""", RegexOption.IGNORE_CASE)
        for (node in nodes) {
            val m = inlineFromRe.find(node) ?: continue
            val candidate = cleanScreenParty(m.groupValues[1])
            if (isUsableParty(candidate)) return candidate
        }

        val paidYouRe = Regex("""^(.+?)\s+(?:paid|sent)\s+you\b""", RegexOption.IGNORE_CASE)
        for (node in nodes) {
            val m = paidYouRe.find(node) ?: continue
            val candidate = cleanScreenParty(m.groupValues[1])
            if (isUsableParty(candidate)) return candidate
        }

        val labelOnlyRe = Regex("""^(?:received\s+from|from|sender)\s*:?$""", RegexOption.IGNORE_CASE)
        for (i in 0 until nodes.size - 1) {
            if (!labelOnlyRe.matches(nodes[i])) continue
            for (offset in 1..2) {
                val next = nodes.getOrNull(i + offset) ?: break
                if (CURRENCY_AMOUNT_RE.containsMatchIn(next) || GENERIC_LABEL_NOISE_RE.matches(next)) continue
                val candidate = cleanScreenParty(next)
                if (isUsableParty(candidate)) return candidate
            }
        }
        return "UPI transaction"
    }

    private fun cleanScreenParty(raw: String): String {
        var out = raw
            .replace(CURRENCY_AMOUNT_RE, " ")
            .replace(Regex("""\b(?:successful|completed|via\s+(?:gpay|google ?pay|phonepe|paytm|super\.?money|upi))\b.*$""", RegexOption.IGNORE_CASE), "")
            .replace(Regex("""\s+"""), " ")
            .replace(Regex("""[\s.,;:!-]+$"""), "")
            .trim()
        if (out.length > 80) out = out.take(80).trim()
        return out
    }

    private fun isUsableParty(candidate: String): Boolean {
        if (candidate.length < 2) return false
        if (GENERIC_LABEL_NOISE_RE.matches(candidate)) return false
        if (CURRENCY_AMOUNT_RE.containsMatchIn(candidate)) return false
        if (Regex("""^[0-9\s:./-]+$""").matches(candidate)) return false
        return true
    }

    private fun containsStaleDate(text: String, capturedAtMs: Long, tzId: String): Boolean {
        val today = formatDate(capturedAtMs, tzId)
        val smsDate = TransactionParser.extractSmsDate(text)
        if (smsDate != null && smsDate != today) return true

        val cal = Calendar.getInstance(TimeZone.getTimeZone(tzId)).apply { timeInMillis = capturedAtMs }
        val todayDay = cal.get(Calendar.DAY_OF_MONTH)
        val todayMonth = cal.get(Calendar.MONTH) + 1

        DAY_MONTH_NO_YEAR_RE.findAll(text).forEach { m ->
            val d = m.groupValues[1].toIntOrNull()
            val mon = MONTH_MAP[m.groupValues[2].lowercase(Locale.ROOT).take(3)]
            if (d != null && mon != null && (d != todayDay || mon != todayMonth)) return true
        }
        MONTH_DAY_NO_YEAR_RE.findAll(text).forEach { m ->
            val mon = MONTH_MAP[m.groupValues[1].lowercase(Locale.ROOT).take(3)]
            val d = m.groupValues[2].toIntOrNull()
            if (d != null && mon != null && (d != todayDay || mon != todayMonth)) return true
        }
        return false
    }

    private fun formatDate(epochMs: Long, tzId: String): String {
        val df = SimpleDateFormat("yyyy-MM-dd", Locale.US)
        df.timeZone = TimeZone.getTimeZone(tzId)
        return df.format(Date(epochMs))
    }
}
