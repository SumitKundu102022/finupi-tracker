package com.findos.forwarder

import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import java.util.TimeZone

data class ParsedTransaction(
    val amount: String,
    val transactionType: String, // "CREDITED" | "DEBITED"
    val date: String,            // "YYYY-MM-DD"
    val party: String,
    val refNo: String?,
    val isTransfer: Boolean,
    val isUpiLiteTopUp: Boolean,
)

data class SanitizedForwardPayload(
    val title: String,
    val body: String,
)

/**
 * Pure on-device transaction security filter, parser, and payload sanitizer.
 * Blocks OTPs, PINs, CVVs, passwords, and non-transaction alerts before leaving the phone,
 * and strips full account numbers, balances, and helpline footers from forwarded text.
 */
object TransactionParser {

    private val SENSITIVE_RE = Regex(
        """\b(?:otp|one[- ]time\s+(?:password|pin|passcode|code)|verification\s+(?:code|pin)|security\s+code|secret\s+code|auth(?:entication)?\s+code|login\s+(?:otp|code|pin)|2fa|upi\s*pin|atm\s*pin|card\s*pin|debit\s*pin|credit\s*pin|m?pin|t?pin|e-?pin|password|passcode|cvv2?|cvc2?|do\s+not\s+share|never\s+share|confidential)\b|\bpin\b(?!\s*code\b)""",
        RegexOption.IGNORE_CASE,
    )

    private val FAILED_RE = Regex(
        """\b(?:failed|declined|unsuccessful|could\s+not|couldn't|not\s+successful|reversed|pending|in\s+progress|processing|cancelled|rejected|timed\s*out|expired)\b""",
        RegexOption.IGNORE_CASE,
    )

    private val REMINDER_RE = Regex(
        """\b(?:reminder|is\s+due|due\s+(?:on|by|date)|overdue|pay\s+now|requested|requesting|payment\s+request|collect\s+request|will\s+be\s+debited|would\s+be\s+debited|may\s+be\s+debited|scheduled|upcoming|mandate|autopay)\b""",
        RegexOption.IGNORE_CASE,
    )

    private val PROMO_RE = Regex(
        """\b(?:cashback|reward|scratch\s*card|coupon|offer|win|earn(?:ed)?|referral|refer\s+(?:a\s+)?friend|invite|discount|use\s+code|promo)\b|\b(?:get|upto|up\s+to)\s+(?:₹|rs\.?|inr)""",
        RegexOption.IGNORE_CASE,
    )

    private val BALANCE_FRAG_RE = Regex(
        """\b(?:avl\.?|available|avail\.?|a/c\s+bal(?:ance)?|bal(?:ance)?|total\s+bal(?:ance)?)\b(?:\s*(?:is|as\s+on|:|=))?\s*(?:₹|\bRs\.?|\bINR)?\s*[0-9][0-9,]*(?:\.[0-9]{1,2})?""",
        RegexOption.IGNORE_CASE,
    )

    private val CURRENCY_AMOUNT_RE = Regex(
        """(?:₹|\bRs\.?|\bINR)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)""",
        RegexOption.IGNORE_CASE,
    )

    private val VERB_AMOUNT_RE = Regex(
        """\b(?:debited|credited|deducted|withdrawn|deposited|transferred|loaded)\s+(?:by|of|for|with)\s+(?:₹|\bRs\.?|\bINR)?\s*([0-9]{1,3}(?:,[0-9]{2,3})*(?:\.[0-9]{1,2})?|[0-9]{1,7}(?:\.[0-9]{1,2})?)\b""",
        RegexOption.IGNORE_CASE,
    )

    private val DECIMAL_BEFORE_VERB_RE = Regex(
        """\b([0-9][0-9,]{0,6}\.[0-9]{1,2})\s+(?:has\s+been\s+)?(?:debited|credited|deducted|withdrawn|deposited)\b""",
        RegexOption.IGNORE_CASE,
    )

    private const val TXN_VERBS = "paid|sent|received|debited|credited|spent|withdrawn|deposited|transferred|deducted"
    private val STRONG_CURRENCY_TXN_RE = Regex(
        """(?:\b(?:$TXN_VERBS)\b[^.\n]{0,60}?(?:₹|\bRs\.?|\bINR))|(?:(?:₹|\bRs\.?|\bINR)\s*[0-9][0-9,.]*[^.\n]{0,60}?\b(?:$TXN_VERBS)\b)""",
        RegexOption.IGNORE_CASE,
    )

    private val UPI_LITE_TOPUP_RE = Regex(
        """\b(?:upi\s+lite\s+top[- ]?up|upi\s+lite\b[^.\n]{0,30}?\btop[- ]?up|top[- ]?up\b[^.\n]{0,30}?\bupi\s+lite)\b""",
        RegexOption.IGNORE_CASE,
    )

    private val TOPUP_SUCCESS_RE = Regex(
        """\b(?:successful|completed|done|debited|deducted|processed)\b""",
        RegexOption.IGNORE_CASE,
    )

    private val CREDIT_KEYWORDS = listOf(
        Regex("""\b(?:paid|sent)\s+you\b""", RegexOption.IGNORE_CASE),
        Regex("""\breceived\b""", RegexOption.IGNORE_CASE),
        Regex("""\bcredited\b""", RegexOption.IGNORE_CASE),
        Regex("""\bdeposited\b""", RegexOption.IGNORE_CASE),
        Regex("""\badded\s+to\b""", RegexOption.IGNORE_CASE),
        Regex("""\brefund(?:ed)?\b""", RegexOption.IGNORE_CASE),
    )

    private val DEBIT_KEYWORDS = listOf(
        Regex("""\bdebited\b""", RegexOption.IGNORE_CASE),
        Regex("""\bspent\b""", RegexOption.IGNORE_CASE),
        Regex("""\bwithdrawn\b""", RegexOption.IGNORE_CASE),
        Regex("""\bdeducted\b""", RegexOption.IGNORE_CASE),
        Regex("""\b(?:paid|sent|transferred)\b(?!\s+you\b)""", RegexOption.IGNORE_CASE),
        Regex("""\b(?:upi\s+lite\s+)?top[- ]?up\b""", RegexOption.IGNORE_CASE),
    )

    private const val PARTY_STOP =
        """(?=\s+(?:on|via|using|through|from|ref|refno|reference|upi|txn|transaction|a/c|ac|account|at|with|for|towards|dated|bank|utr|if\s+not|call)\b|[.,;(\n\r]|$)"""

    private val MONTH_MAP = mapOf(
        "jan" to 1, "feb" to 2, "mar" to 3, "apr" to 4, "may" to 5, "jun" to 6,
        "jul" to 7, "aug" to 8, "sep" to 9, "oct" to 10, "nov" to 11, "dec" to 12,
    )

    fun looksSensitive(text: String): Boolean = SENSITIVE_RE.containsMatchIn(text)

    fun extractAmount(text: String): Double? {
        val withoutBalance = BALANCE_FRAG_RE.replace(text, " ")
        val currencyMatch = CURRENCY_AMOUNT_RE.find(withoutBalance)
        val raw = currencyMatch?.groupValues?.getOrNull(1)
            ?: VERB_AMOUNT_RE.find(withoutBalance)?.groupValues?.getOrNull(1)
            ?: DECIMAL_BEFORE_VERB_RE.find(withoutBalance)?.groupValues?.getOrNull(1)
            ?: return null
        val parsed = raw.replace(",", "").toDoubleOrNull() ?: return null
        return if (parsed.isFinite() && parsed > 0.0) parsed else null
    }

    fun extractPreviewAmountAndType(text: String): Pair<Double?, String> {
        val amt = extractAmount(text)
        val creditPos = earliestIndex(text, CREDIT_KEYWORDS)
        val debitPos = earliestIndex(text, DEBIT_KEYWORDS)
        val type = when {
            creditPos == Int.MAX_VALUE && debitPos == Int.MAX_VALUE -> ""
            creditPos < debitPos -> "CREDITED"
            else -> "DEBITED"
        }
        return amt to type
    }

    fun extractSmsDate(text: String): String? {
        Regex("""\b(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])\b""").find(text)?.let {
            return it.value
        }
        Regex("""\b(\d{1,2})[-\s/]?(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*[,\s/-]*(\d{2,4})\b""", RegexOption.IGNORE_CASE)
            .find(text)?.let { m ->
                val day = m.groupValues[1].toIntOrNull() ?: return@let
                val mon = MONTH_MAP[m.groupValues[2].lowercase(Locale.ROOT).take(3)] ?: return@let
                val rawYear = m.groupValues[3].toIntOrNull() ?: return@let
                val year = if (rawYear < 100) 2000 + rawYear else rawYear
                if (isValidDate(year, mon, day)) {
                    return String.format(Locale.US, "%04d-%02d-%02d", year, mon, day)
                }
            }
        Regex("""\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+(\d{1,2})[,\s/-]+(\d{2,4})\b""", RegexOption.IGNORE_CASE)
            .find(text)?.let { m ->
                val mon = MONTH_MAP[m.groupValues[1].lowercase(Locale.ROOT).take(3)] ?: return@let
                val day = m.groupValues[2].toIntOrNull() ?: return@let
                val rawYear = m.groupValues[3].toIntOrNull() ?: return@let
                val year = if (rawYear < 100) 2000 + rawYear else rawYear
                if (isValidDate(year, mon, day)) {
                    return String.format(Locale.US, "%04d-%02d-%02d", year, mon, day)
                }
            }
        Regex("""\b(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})\b""").find(text)?.let { m ->
            val day = m.groupValues[1].toIntOrNull() ?: return@let
            val mon = m.groupValues[2].toIntOrNull() ?: return@let
            val rawYear = m.groupValues[3].toIntOrNull() ?: return@let
            val year = if (rawYear < 100) 2000 + rawYear else rawYear
            if (isValidDate(year, mon, day)) {
                return String.format(Locale.US, "%04d-%02d-%02d", year, mon, day)
            }
        }
        return null
    }

    fun extractRefNo(text: String): String? {
        Regex("""\bUPI/(?:DR|CR|P2A|P2M)/(\d{4,24})/""", RegexOption.IGNORE_CASE).find(text)?.let {
            return it.groupValues[1]
        }
        Regex(
            """\b(?:upi\s*)?(?:transaction\s*(?:id|no\.?|number)|txn\s*(?:id|no\.?|number)|ref(?:erence)?\s*(?:no\.?|number|id)|refno|upi\s*ref|ref|utr)\s*(?:[:#-]|is)?\s*([A-Z0-9]{3,32})\b""",
            RegexOption.IGNORE_CASE,
        ).find(text)?.let { m ->
            val candidate = m.groupValues[1]
            if (candidate.any { it.isDigit() }) return candidate
        }
        return null
    }

    fun redactSensitiveText(text: String): String {
        var out = text
        // Mask account numbers keeping at most masked prefix/last 4 digits
        out = Regex(
            """\b(a/c(?:\s*no\.?)?|acct?(?:\s*no\.?)?|account(?:\s*no\.?)?)\s*[:#-]?\s*[xX*]*(\d{5,})\b""",
            RegexOption.IGNORE_CASE,
        ).replace(out) { m ->
            "${m.groupValues[1]} X${m.groupValues[2].takeLast(4)}"
        }
        // Strip bank fraud helpline footers
        out = Regex("""\bIf\s+not\s+(?:u\??|done\s+by\s+u\b).*$""", RegexOption.IGNORE_CASE).replace(out, "")
        return out.replace(Regex("""\s+"""), " ").trim()
    }

    fun parseTransaction(
        @Suppress("UNUSED_PARAMETER") appPackage: String,
        title: String,
        body: String,
        receivedAtMs: Long,
        tzId: String = "Asia/Kolkata",
    ): ParsedTransaction? {
        val cleanTitle = title.trim()
        val cleanBody = body.trim()
        val text = "$cleanTitle\n$cleanBody".trim()
        if (text.isEmpty()) return null

        if (looksSensitive(text)) return null
        if (FAILED_RE.containsMatchIn(text)) return null
        if (REMINDER_RE.containsMatchIn(text)) return null

        val amountNum = extractAmount(text) ?: return null
        val isUpiLite = UPI_LITE_TOPUP_RE.containsMatchIn(text) && TOPUP_SUCCESS_RE.containsMatchIn(text)
        val hasStrongTxn = STRONG_CURRENCY_TXN_RE.containsMatchIn(text) ||
            VERB_AMOUNT_RE.containsMatchIn(text) ||
            DECIMAL_BEFORE_VERB_RE.containsMatchIn(text) ||
            isUpiLite
        if (!hasStrongTxn) return null

        val isFormalAccountCredit = Regex("""\ba/c\b""", RegexOption.IGNORE_CASE).containsMatchIn(text) &&
            Regex("""\bcredited\b""", RegexOption.IGNORE_CASE).containsMatchIn(text)
        if (PROMO_RE.containsMatchIn(text) && !isFormalAccountCredit && (
                Regex("""\b(?:offer|coupon|discount|use\s+code|promo|scratch\s*card|referral|refer\s+(?:a\s+)?friend|invite)\b|\b(?:get|upto|up\s+to)\s+(?:₹|rs\.?|inr)""", RegexOption.IGNORE_CASE)
                    .containsMatchIn(text) ||
                    !Regex("""\b(?:paid|sent|debited|credited|received|spent|withdrawn)\b""", RegexOption.IGNORE_CASE)
                        .containsMatchIn(text)
            )
        ) {
            return null
        }

        val creditPos = earliestIndex(text, CREDIT_KEYWORDS)
        val debitPos = earliestIndex(text, DEBIT_KEYWORDS)
        if (creditPos == Int.MAX_VALUE && debitPos == Int.MAX_VALUE) return null
        val txnType = when {
            isUpiLite && !Regex("""\brefund(?:ed)?\b""", RegexOption.IGNORE_CASE).containsMatchIn(text) -> "DEBITED"
            creditPos < debitPos -> "CREDITED"
            else -> "DEBITED"
        }

        val party = redactSensitiveText(extractParty(cleanTitle, cleanBody, txnType, isUpiLite))
            .ifBlank { if (isUpiLite) "UPI LITE Top-up" else "UPI transaction" }
        val refNo = extractRefNo(text)
        val date = extractSmsDate(text) ?: formatDate(receivedAtMs, tzId)
        val isTransfer = isUpiLite || Regex("""\b(?:trf|transfer)\b""", RegexOption.IGNORE_CASE).containsMatchIn(text)

        return ParsedTransaction(
            amount = String.format(Locale.US, "%.2f", amountNum),
            transactionType = txnType,
            date = date,
            party = party,
            refNo = refNo,
            isTransfer = isTransfer,
            isUpiLiteTopUp = isUpiLite,
        )
    }

    /**
     * Produces a minimal, privacy-safe payload containing ONLY required transaction fields
     * (amount, type, date, recipient/merchant, and optional reference number) — never raw SMS text,
     * full account numbers, balances, or helpline strings.
     */
    fun buildSanitizedPayload(txn: ParsedTransaction): SanitizedForwardPayload {
        val refSuffix = txn.refNo?.let { " Refno $it" }.orEmpty()
        val hasParty = txn.party.isNotBlank() && txn.party != "UPI transaction"

        val safeTitle: String
        val safeBody: String
        when {
            txn.isUpiLiteTopUp -> {
                safeTitle = "UPI LITE Top-up"
                safeBody = "Rs.${txn.amount} debited trf to UPI LITE Top-up on date ${txn.date}$refSuffix"
            }
            txn.transactionType == "CREDITED" -> {
                safeTitle = "UPI Credit"
                val partyPart = if (hasParty) " from ${txn.party}" else ""
                safeBody = "Rs.${txn.amount} credited$partyPart on date ${txn.date}$refSuffix"
            }
            else -> {
                safeTitle = "UPI Debit"
                val verbPart = if (txn.isTransfer) "debited trf to" else "paid to"
                val partyPart = if (hasParty) " $verbPart ${txn.party}" else "debited"
                val prefix = if (hasParty) "Rs.${txn.amount}$partyPart" else "Rs.${txn.amount} debited"
                safeBody = "$prefix on date ${txn.date}$refSuffix"
            }
        }
        return SanitizedForwardPayload(
            title = redactSensitiveText(safeTitle),
            body = redactSensitiveText(safeBody),
        )
    }

    private fun extractParty(title: String, body: String, type: String, isUpiLite: Boolean): String {
        val text = "$title\n$body".replace(Regex("""[ \t]+"""), " ")

        if (isUpiLite) return "UPI LITE Top-up"

        Regex("""\bUPI/(?:DR|CR|P2A|P2M)/\d+/([^/\n]+?)(?:/|\n|$)""", RegexOption.IGNORE_CASE)
            .find(text)?.groupValues?.getOrNull(1)?.trim()?.takeIf { it.isNotEmpty() }
            ?.let { return cleanParty(it) }

        if (type == "CREDITED") {
            Regex("""(?:^|\n)\s*([^\n₹]{2,60}?)\s+(?:paid|sent)\s+you\b""", RegexOption.IGNORE_CASE)
                .find(text)?.let { return cleanParty(it.groupValues[1]) }
            Regex("""\bfrom\s+(?:VPA\s+)?(.+?)$PARTY_STOP""", RegexOption.IGNORE_CASE)
                .find(text)?.let { return cleanParty(it.groupValues[1]) }
            Regex("""\bby\s+(.+?)$PARTY_STOP""", RegexOption.IGNORE_CASE)
                .find(text)?.let { return cleanParty(it.groupValues[1]) }
        } else {
            Regex("""\bto\s+(?:VPA\s+)?(.+?)$PARTY_STOP""", RegexOption.IGNORE_CASE)
                .find(text)?.let { return cleanParty(it.groupValues[1]) }
            Regex("""\bat\s+(.+?)$PARTY_STOP""", RegexOption.IGNORE_CASE)
                .find(text)?.let { return cleanParty(it.groupValues[1]) }
            Regex("""\bpaid\s+(?!you\b)([A-Za-z][A-Za-z0-9 &'._-]{1,50}?)\s+(?:₹|rs\.?|inr)""", RegexOption.IGNORE_CASE)
                .find(text)?.let { return cleanParty(it.groupValues[1]) }
        }

        val fromTitle = cleanParty(title)
        if (fromTitle.isNotEmpty() && !Regex("""(?:payment|transaction|successful|received|debited|credited|paid|sent|money|upi|alert|notification|messages?|sbi|hdfc|icici|axis|kotak)""", RegexOption.IGNORE_CASE).containsMatchIn(fromTitle)) {
            return fromTitle
        }
        return "UPI transaction"
    }

    private fun cleanParty(raw: String): String {
        var out = raw
            .replace(Regex("""\s+"""), " ")
            .replace(Regex("""\b(?:via|using|through|on)\s+(?:google ?pay|gpay|phonepe|paytm|superpay|upi|bhim).*$""", RegexOption.IGNORE_CASE), "")
            .replace(Regex("""[\s.,;:!-]+$"""), "")
            .replace(Regex("""^(?:VPA|UPI ID|a/c)\s+""", RegexOption.IGNORE_CASE), "")
            .trim()
        if (out.length > 80) out = out.take(80).trim()
        return out
    }

    private fun earliestIndex(text: String, regexes: List<Regex>): Int {
        var best = Int.MAX_VALUE
        for (re in regexes) {
            val m = re.find(text)
            if (m != null && m.range.first < best) best = m.range.first
        }
        return best
    }

    private fun formatDate(epochMs: Long, tzId: String): String {
        val df = SimpleDateFormat("yyyy-MM-dd", Locale.US)
        df.timeZone = TimeZone.getTimeZone(tzId)
        return df.format(Date(epochMs))
    }

    private fun isValidDate(year: Int, month: Int, day: Int): Boolean {
        if (month !in 1..12 || day !in 1..31) return false
        val cal = Calendar.getInstance(TimeZone.getTimeZone("UTC")).apply {
            isLenient = false
            set(year, month - 1, day, 0, 0, 0)
            set(Calendar.MILLISECOND, 0)
        }
        return runCatching { cal.timeInMillis; true }.getOrDefault(false)
    }
}
