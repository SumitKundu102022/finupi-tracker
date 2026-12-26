package com.findos.forwarder

import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import kotlin.math.abs

data class OcrTextLine(
    val text: String,
    val left: Int,
    val top: Int,
    val right: Int,
    val bottom: Int,
) {
    val centerY: Int get() = (top + bottom) / 2
    val height: Int get() = (bottom - top).coerceAtLeast(12)
}

data class OcrPage(
    val lines: List<OcrTextLine>,
    val width: Int,
)

data class PositionedGlyph(
    val text: String,
    val x: Float,
    val y: Float,
    val width: Float,
    val height: Float,
    val spaceWidth: Float,
    val spaceBefore: Boolean = false,
)

data class ReceiptCandidate(
    val amount: String,
    val transactionType: String, // "DEBITED" | "CREDITED"
    val date: String,            // "YYYY-MM-DD"
    val party: String,
    val refNo: String?,
    val sourcePackage: String,
    val receivedAtMs: Long,
    val isSelfTransfer: Boolean = false,
)

data class ReceiptParseResult(
    val items: List<ReceiptCandidate>,
    val detectedPackage: String,
    val isStatement: Boolean,
)

/**
 * Pure on-device parser supporting single UPI green-tick receipts and multi-row
 * Transaction Statements / History PDFs (Google Pay, Super.money, PhonePe, Paytm).
 */
object ReceiptDocumentParser {

    private val ROW_STOP_NOISE_RE = Regex(
        """^(?:transaction\s+history|transaction\s+statement(?:\s+period)?|payment\s+history|statement|powered\s+by.*|name\s+bank\s+amount\s+date\s+status|date\s*&\s*time\s+transaction\s+details\s+amount|page\s+\d+(?:\s+of\s+\d+)?|yes\s+bank|upi|sent|received)$""",
        RegexOption.IGNORE_CASE,
    )

    private val DATE_RANGE_LINE_RE = Regex(
        """\d{1,2}\s+[A-Za-z]{3,9}[.,\s]*\d{2,4}\s+(?:to|-|–)\s+\d{1,2}\s+[A-Za-z]{3,9}[.,\s]*\d{2,4}""",
        RegexOption.IGNORE_CASE,
    )

    private val LEADING_DATE_RE = Regex(
        """^(?:(?:\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01]))|(?:\d{1,2}[-\s/]?(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*[.,\s/-]+\d{2,4})|(?:(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2}[.,\s/-]+\d{2,4})|(?:\d{1,2}[-/]\d{1,2}[-/]\d{2,4}))(?:\b|$)""",
        RegexOption.IGNORE_CASE,
    )

    private val BLOCK_END_NOISE_RE = Regex(
        """^(?:note\s*:?\s*this\s+statement|powered\s+by|page\s+\d+\s+of\s+\d+|date\s*&\s*time\b|transaction\s+statement\b)""",
        RegexOption.IGNORE_CASE,
    )

    private val TIME_12H_RE = Regex("""\b(1[0-2]|0?[1-9]):([0-5]\d)\s*(AM|PM)\b""", RegexOption.IGNORE_CASE)
    private val TIME_24H_RE = Regex("""\b([01]?\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?\b""")

    private val FAILED_ROW_RE = Regex(
        """\b(?:failed|declined|unsuccessful|pending|processing|cancelled|rejected|reversed|expired|timed\s*out)\b""",
        RegexOption.IGNORE_CASE,
    )

    private val SIGNED_OR_CURRENCY_AMOUNT_RE = Regex(
        """([+-])\s*(?:₹|\bRs\.?|\bINR)?\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)\b|(?:₹|\bRs\.?|\bINR)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)\b|\b([0-9]{1,3}(?:,[0-9]{2,3})*\.[0-9]{2}|[0-9]{1,7}\.[0-9]{2})\b""",
        RegexOption.IGNORE_CASE,
    )

    private val CURRENCY_GLITCH_AMOUNT_RE = Regex(
        """^(?:[+-]\s*)?(?:₹|\bRs\.?|\bINR|[?FRTZ€£¥=*~#])?\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)$""",
        RegexOption.IGNORE_CASE,
    )

    private val DATE_FRAGMENT_RE = Regex(
        """\b(?:\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])|\d{1,2}[-\s/]?(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*[.,\s/-]*\d{2,4}|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2}[.,\s/-]*\d{2,4}|\d{1,2}[-/]\d{1,2}[-/]\d{2,4})\b""",
        RegexOption.IGNORE_CASE,
    )

    private val MASKED_BANK_TAIL_RE = Regex(
        """\b(?:sbi|state\s+bank\s+of\s+india|hdfc(?:\s+bank)?|icici(?:\s+bank)?|axis(?:\s+bank)?|kotak(?:\s+mahindra)?(?:\s+bank)?|yes\s*bank|idfc(?:\s+first\s+bank)?|pnb|bob|bank\s+of\s+baroda|boi|canara(?:\s+bank)?|union\s+bank|indusind(?:\s+bank)?|federal(?:\s+bank)?|rbl|paytm\s*payments?\s*bank|airtel\s*payments?\s*bank|india\s*post)\s*[xX*]*\d{3,6}\b""",
        RegexOption.IGNORE_CASE,
    )

    private val ROW_STATUS_TOKEN_RE = Regex(
        """\b(?:success(?:ful)?|completed|paid|debited|credited|dr|cr|debit|credit)\b""",
        RegexOption.IGNORE_CASE,
    )

    private val ROW_INLINE_STATUS_STRIP_RE = Regex(
        """\b(?:success(?:ful)?|completed|debit|credit)\b""",
        RegexOption.IGNORE_CASE,
    )

    /**
     * Groups individual PDF glyphs into column-separated [OcrTextLine] cells using
     * vertical baseline proximity and horizontal column gaps.
     */
    fun splitGlyphRunsToOcrLines(glyphs: List<PositionedGlyph>): List<OcrTextLine> {
        val visible = glyphs.filter { it.text.isNotBlank() }
        if (visible.isEmpty()) return emptyList()

        data class Band(
            val items: MutableList<PositionedGlyph>,
            var centerYSum: Double,
            var heightSum: Double,
        )

        val sortedByY = visible.sortedWith(
            compareBy<PositionedGlyph> { it.y - it.height.coerceAtLeast(1f) * 0.5f }.thenBy { it.x },
        )

        val bands = mutableListOf<Band>()
        for (g in sortedByY) {
            val h = g.height.coerceAtLeast(1f)
            val cy = (g.y - h * 0.5f).toDouble()
            val last = bands.lastOrNull()
            if (last == null) {
                bands.add(Band(mutableListOf(g), cy, h.toDouble()))
                continue
            }
            val avgY = last.centerYSum / last.items.size
            val avgH = (last.heightSum / last.items.size).coerceAtLeast(1.0)
            if (abs(cy - avgY) <= maxOf(avgH * 0.55, 4.0)) {
                last.items.add(g)
                last.centerYSum += cy
                last.heightSum += h
            } else {
                bands.add(Band(mutableListOf(g), cy, h.toDouble()))
            }
        }

        val out = ArrayList<OcrTextLine>(bands.size * 2)
        for (band in bands) {
            val row = band.items.sortedWith(compareBy<PositionedGlyph> { it.x }.thenBy { it.y })
            var sb = StringBuilder()
            var runLeft = 0f
            var runRight = 0f
            var runTop = 0f
            var runBottom = 0f
            var maxH = 1f
            var hasRun = false

            fun flushRun() {
                if (!hasRun) return
                val text = sb.toString().trim()
                if (text.isNotEmpty()) {
                    val left = Math.round(runLeft)
                    val top = Math.round(runTop)
                    val right = Math.round(runRight).coerceAtLeast(left + 1)
                    val bottom = Math.round(runBottom).coerceAtLeast(top + 1)
                    out.add(OcrTextLine(text = text, left = left, top = top, right = right, bottom = bottom))
                }
                sb = StringBuilder()
                hasRun = false
            }

            for (g in row) {
                val gW = g.width.coerceAtLeast(0f)
                val gH = g.height.coerceAtLeast(1f)
                val gTop = g.y - gH
                val gBottom = g.y
                if (!hasRun) {
                    sb.append(g.text)
                    runLeft = g.x
                    runRight = g.x + gW
                    runTop = gTop
                    runBottom = gBottom
                    maxH = gH
                    hasRun = true
                    continue
                }
                val gap = g.x - runRight
                val colGapThreshold = maxOf(maxOf(maxH, gH) * 1.2f, 10f)
                if (gap >= colGapThreshold) {
                    flushRun()
                    sb.append(g.text)
                    runLeft = g.x
                    runRight = g.x + gW
                    runTop = gTop
                    runBottom = gBottom
                    maxH = gH
                    hasRun = true
                } else {
                    val spaceThreshold = minOf(maxOf(g.spaceWidth * 0.45f, 1.0f), maxOf(gH * 0.22f, 1.0f))
                    val endsWithSignPrefix = sb.length == 1 && (sb[0] == '₹' || sb[0] == '+' || sb[0] == '-')
                    if (((g.spaceBefore && gap > 0.1f) || gap >= spaceThreshold) &&
                        sb.isNotEmpty() &&
                        sb.last() != ' ' &&
                        !endsWithSignPrefix
                    ) {
                        sb.append(' ')
                    }
                    sb.append(g.text)
                    runRight = maxOf(runRight, g.x + gW)
                    runTop = minOf(runTop, gTop)
                    runBottom = maxOf(runBottom, gBottom)
                    maxH = maxOf(maxH, gH)
                }
            }
            flushRun()
        }
        return out
    }

    /**
     * Parses OCR pages using spatial bounding boxes so the right-hand "Amount" column
     * is recognized accurately even when ML Kit drops or misreads the "₹" symbol.
     */
    fun parseOcrPages(
        pages: List<OcrPage>,
        fallbackPackage: String? = null,
        nowMs: Long = System.currentTimeMillis(),
        tzId: String = "Asia/Kolkata",
    ): ReceiptParseResult {
        val allLines = mutableListOf<String>()
        for (page in pages) {
            allLines.addAll(reconstructHorizontalLinesForPage(page))
        }
        return parseDocument(allLines, fallbackPackage, nowMs, tzId)
    }

    fun reconstructHorizontalLinesForPage(page: OcrPage): List<String> {
        val clean = page.lines
            .map { it.copy(text = it.text.replace(Regex("""\s+"""), " ").trim()) }
            .filter { it.text.isNotEmpty() }
        if (clean.isEmpty()) return emptyList()

        val amountHeader = clean.firstOrNull { line ->
            line.text.equals("Amount", ignoreCase = true) ||
                line.text.endsWith(" Amount", ignoreCase = true)
        }
        val dateDetailsHeader = clean.firstOrNull { line ->
            line.text.contains("Transaction details", ignoreCase = true) ||
                line.text.contains("Date & time", ignoreCase = true)
        }

        // Only normalize Amount-column cells when a statement table header exists and below the header
        val hasTableHeader = amountHeader != null || dateDetailsHeader != null
        val tableBodyMinTop = (amountHeader?.bottom ?: dateDetailsHeader?.bottom ?: 0)
        val amountColMinLeft = when {
            amountHeader != null && page.width > 0 && amountHeader.left >= (page.width * 0.65).toInt() ->
                (amountHeader.left - (amountHeader.right - amountHeader.left)).coerceAtLeast((page.width * 0.68).toInt())
            hasTableHeader && page.width > 0 ->
                (page.width * 0.74).toInt()
            else -> Int.MAX_VALUE
        }

        val normalized = clean.map { box ->
            val inAmountCol = hasTableHeader &&
                box.top >= tableBodyMinTop &&
                box.left >= amountColMinLeft &&
                !box.text.equals("Amount", ignoreCase = true)
            if (!inAmountCol) {
                box
            } else {
                normalizeAmountColumnToken(box.text)?.let { box.copy(text = it) } ?: box
            }
        }
        return reconstructHorizontalLines(normalized)
    }

    private fun normalizeAmountColumnToken(raw: String): String? {
        val trimmed = raw.trim()
        if (DATE_FRAGMENT_RE.containsMatchIn(trimmed) || TIME_12H_RE.containsMatchIn(trimmed)) return null
        val m = CURRENCY_GLITCH_AMOUNT_RE.find(trimmed) ?: return null
        val numStr = m.groupValues[1]
        val value = numStr.replace(",", "").toDoubleOrNull() ?: return null
        if (!value.isFinite() || value <= 0.0 || value > 10_000_000.0) return null
        val sign = if (trimmed.startsWith("+")) "+" else if (trimmed.startsWith("-")) "-" else ""
        return "${sign}₹$numStr"
    }

    /**
     * Reconstructs reading-order horizontal rows from ML Kit bounding boxes so multi-column
     * PDF tables align each row's date, details, and amount despite minor baseline shifts.
     */
    fun reconstructHorizontalLines(ocrLines: List<OcrTextLine>): List<String> {
        val clean = ocrLines
            .map { it.copy(text = it.text.replace(Regex("""\s+"""), " ").trim()) }
            .filter { it.text.isNotEmpty() }
            .sortedWith(compareBy<OcrTextLine> { it.centerY }.thenBy { it.left })
        if (clean.isEmpty()) return emptyList()

        val rows = mutableListOf<MutableList<OcrTextLine>>()
        for (line in clean) {
            val lastRow = rows.lastOrNull()
            if (lastRow == null) {
                rows.add(mutableListOf(line))
                continue
            }
            val avgY = lastRow.map { it.centerY }.average()
            val avgH = lastRow.map { it.height }.average().coerceAtLeast(14.0)
            val rowTop = lastRow.minOf { it.top }
            val rowBottom = lastRow.maxOf { it.bottom }
            val overlap = minOf(line.bottom, rowBottom) - maxOf(line.top, rowTop)
            val minH = minOf(line.height, lastRow.minOf { it.height }).coerceAtLeast(1)
            val threshold = avgH * 0.72
            if (abs(line.centerY - avgY) <= threshold || overlap >= minH * 0.35) {
                lastRow.add(line)
            } else {
                rows.add(mutableListOf(line))
            }
        }

        return rows.map { row ->
            val sorted = row.sortedBy { it.left }
            val avgH = sorted.map { it.height }.average().coerceAtLeast(10.0)
            val colGapThreshold = (avgH * 1.15).toInt().coerceAtLeast(10)
            val sb = StringBuilder()
            for (i in sorted.indices) {
                val cur = sorted[i]
                if (i == 0) {
                    sb.append(cur.text)
                    continue
                }
                val prev = sorted[i - 1]
                val gap = cur.left - prev.right
                when {
                    gap >= colGapThreshold -> sb.append(" | ")
                    gap <= 2 && Regex("""^(?:[₹+-]|Rs\.?)$""", RegexOption.IGNORE_CASE).matches(prev.text) -> Unit
                    else -> sb.append(' ')
                }
                sb.append(cur.text)
            }
            sb.toString().trim()
        }
    }

    fun detectUpiAppPackage(text: String): String {
        val lower = text.lowercase(Locale.ROOT)
        return when {
            "super.money" in lower || "supermoney" in lower || "superpay" in lower -> "money.super.payments"
            "powered by" in lower && "yes bank" in lower && "transaction history" in lower -> "money.super.payments"
            "google pay" in lower || "gpay" in lower || "okhdfcbank" in lower || "okaxis" in lower ->
                "com.google.android.apps.nbu.paisa.user"
            "transaction statement" in lower || "upi reference number" in lower || "self transfer to" in lower ->
                "com.google.android.apps.nbu.paisa.user"
            "phonepe" in lower -> "com.phonepe.app"
            "paytm" in lower -> "net.one97.paytm"
            "bhim" in lower -> "in.org.npci.upiapp"
            "cred" in lower -> "com.dreamplug.androidapp"
            "amazon pay" in lower -> "in.amazon.mShop.android.shopping"
            else -> "com.google.android.apps.nbu.paisa.user"
        }
    }

    fun parseDocument(
        rawLines: List<String>,
        fallbackPackage: String? = null,
        nowMs: Long = System.currentTimeMillis(),
        tzId: String = "Asia/Kolkata",
    ): ReceiptParseResult {
        val lines = rawLines.map { it.replace(Regex("""[ \t]+"""), " ").trim() }.filter { it.isNotEmpty() }
        if (lines.isEmpty()) {
            return ReceiptParseResult(emptyList(), fallbackPackage ?: "com.google.android.apps.nbu.paisa.user", false)
        }

        val joined = lines.joinToString("\n")
        val detectedPkg = fallbackPackage?.takeIf { it.isNotBlank() } ?: detectUpiAppPackage(joined)

        if (TransactionParser.looksSensitive(joined)) {
            return ReceiptParseResult(emptyList(), detectedPkg, false)
        }

        // 1. Multi-line date-led transaction blocks (Google Pay / PhonePe / Paytm PDF statements)
        val blockItems = parseDateLedStatementBlocks(lines, detectedPkg, tzId)
        if (blockItems.size > 1 || (blockItems.size == 1 && looksLikeStatementDocument(joined))) {
            return ReceiptParseResult(blockItems, detectedPkg, true)
        }

        // 2. Single-line tabular statements (Super.money Transaction History PDF)
        val tabularItems = parseSingleLineStatementRows(lines, detectedPkg, nowMs, tzId)
        if (tabularItems.size > 1 || (tabularItems.isNotEmpty() && looksLikeStatementDocument(joined))) {
            return ReceiptParseResult(tabularItems, detectedPkg, true)
        }

        // 3. Single green-tick receipt (GPay, PhonePe, Paytm, Super.money screenshot)
        val flattenedTokens = lines.flatMap { line ->
            line.split('|').map { it.trim() }.filter { it.isNotEmpty() }
        }
        val screenParsed = PaymentScreenParser.parseScreen(
            appPackage = detectedPkg,
            rawNodes = flattenedTokens,
            capturedAtMs = nowMs,
            tzId = tzId,
            allowPastDate = true,
        )
        if (screenParsed != null) {
            return ReceiptParseResult(
                items = listOf(toCandidate(screenParsed, detectedPkg, rowIndex = 0, tzId = tzId)),
                detectedPackage = detectedPkg,
                isStatement = false,
            )
        }

        // 4. Shared text/SMS fallback
        val smsParsed = TransactionParser.parseTransaction(detectedPkg, "", flattenedTokens.joinToString("\n"), nowMs, tzId)
        if (smsParsed != null) {
            return ReceiptParseResult(
                items = listOf(toCandidate(smsParsed, detectedPkg, rowIndex = 0, tzId = tzId)),
                detectedPackage = detectedPkg,
                isStatement = false,
            )
        }

        if (blockItems.size == 1) return ReceiptParseResult(blockItems, detectedPkg, true)
        if (tabularItems.size == 1) return ReceiptParseResult(tabularItems, detectedPkg, true)

        return ReceiptParseResult(emptyList(), detectedPkg, false)
    }

    private fun looksLikeStatementDocument(joined: String): Boolean =
        Regex(
            """\b(?:transaction\s+statement|transaction\s+history|payment\s+history|statement\s+period|date\s*&\s*time|name\s*\|?\s*bank)\b""",
            RegexOption.IGNORE_CASE,
        ).containsMatchIn(joined)

    private fun parseDateLedStatementBlocks(
        lines: List<String>,
        detectedPkg: String,
        tzId: String,
    ): List<ReceiptCandidate> {
        val blocks = mutableListOf<MutableList<String>>()
        var current: MutableList<String>? = null

        for (rawLine in lines) {
            val line = rawLine.trim()
            if (line.isEmpty()) continue
            val plain = line.replace("|", " ").replace(Regex("""\s+"""), " ").trim()

            if (BLOCK_END_NOISE_RE.containsMatchIn(plain)) {
                current = null
                continue
            }
            if (DATE_RANGE_LINE_RE.containsMatchIn(plain)) {
                current = null
                continue
            }

            if (LEADING_DATE_RE.containsMatchIn(plain) && TransactionParser.extractSmsDate(plain) != null) {
                current = mutableListOf(line)
                blocks.add(current)
            } else if (current != null) {
                current.add(line)
            }
        }

        val out = mutableListOf<ReceiptCandidate>()
        for ((idx, block) in blocks.withIndex()) {
            parseSingleDateBlock(block, detectedPkg, idx, tzId)?.let { out.add(it) }
        }
        return out
    }

    private fun parseSingleDateBlock(
        blockLines: List<String>,
        detectedPkg: String,
        blockIndex: Int,
        tzId: String,
    ): ReceiptCandidate? {
        val joined = blockLines.joinToString("\n")
        if (TransactionParser.looksSensitive(joined)) return null
        if (FAILED_ROW_RE.containsMatchIn(joined)) return null

        val date = TransactionParser.extractSmsDate(blockLines.first()) ?: return null
        val receivedAtMs = dateAndTimeEpochMs(date, joined, blockIndex, tzId)
        val refNo = TransactionParser.extractRefNo(joined)

        val cells = blockLines.flatMap { it.split('|') }
            .map { it.trim() }
            .filter { it.isNotEmpty() }

        var isSelfTransfer = false
        var txnType: String? = null
        var party: String? = null

        val meaningfulCells = cells.filterNot { cell ->
            LEADING_DATE_RE.matches(cell) ||
                DATE_FRAGMENT_RE.matches(cell) ||
                TIME_12H_RE.matches(cell) ||
                TIME_24H_RE.matches(cell) ||
                Regex("""^(?:upi\s*)?ref(?:erence)?\s*(?:no\.?|number|id)""", RegexOption.IGNORE_CASE).containsMatchIn(cell) ||
                Regex("""^(?:paid\s+by)\b""", RegexOption.IGNORE_CASE).containsMatchIn(cell) ||
                CURRENCY_GLITCH_AMOUNT_RE.matches(cell)
        }

        // Pass 1: Self-transfers and incoming credits take precedence over bank settlement lines ("Paid to <Bank> 8350").
        for (cell in meaningfulCells) {
            val selfMatch = Regex("""^Self\s+transfer\s+to\s+(.+)$""", RegexOption.IGNORE_CASE).find(cell)
            if (selfMatch != null) {
                isSelfTransfer = true
                txnType = "DEBITED"
                party = "Self transfer to ${cleanCellParty(selfMatch.groupValues[1])}".trim()
                break
            }

            val recvMatch = Regex("""^(?:(?:Money\s+)?Received|Refund|Cashback)\s+(?:received\s+)?from\s+(.+)$""", RegexOption.IGNORE_CASE).find(cell)
            if (recvMatch != null) {
                txnType = "CREDITED"
                party = cleanCellParty(recvMatch.groupValues[1])
                break
            }

            val credMatch = Regex("""^Credited\s+(?:from|by)\s+(.+)$""", RegexOption.IGNORE_CASE).find(cell)
            if (credMatch != null) {
                txnType = "CREDITED"
                party = cleanCellParty(credMatch.groupValues[1])
                break
            }
        }

        // Pass 2: Outgoing debits ("Paid to ..." / "Sent to ..."), ignoring trailing bank-account settlement tails.
        if (party == null) {
            val hasCreditKeyword = Regex("""\b(?:received\s+from|credited|refund)\b""", RegexOption.IGNORE_CASE).containsMatchIn(joined)
            for (cell in meaningfulCells) {
                if (hasCreditKeyword && Regex("""^paid\s+to\s+.*\b\d{4}$""", RegexOption.IGNORE_CASE).containsMatchIn(cell)) continue
                val paidMatch = Regex("""^(?:Paid|Sent)\s+to\s+(.+)$""", RegexOption.IGNORE_CASE).find(cell)
                if (paidMatch != null) {
                    txnType = "DEBITED"
                    party = cleanCellParty(paidMatch.groupValues[1])
                    break
                }
            }
        }

        val resolvedType = txnType ?: run {
            val lowerJoined = joined.lowercase(Locale.ROOT)
            when {
                Regex("""\b(?:received\s+from|money\s+received|credited|refund)\b""", RegexOption.IGNORE_CASE).containsMatchIn(joined) -> "CREDITED"
                Regex("""\bself\s+transfer\b""", RegexOption.IGNORE_CASE).containsMatchIn(joined) -> {
                    isSelfTransfer = true
                    "DEBITED"
                }
                "credit" in lowerJoined && "debit" !in lowerJoined -> "CREDITED"
                else -> "DEBITED"
            }
        }

        val amount = extractBlockAmount(blockLines) ?: return null
        val safeParty = TransactionParser.redactSensitiveText(party ?: extractFallbackBlockParty(cells))
            .ifBlank { "UPI transaction" }
            .take(80)

        return ReceiptCandidate(
            amount = amount,
            transactionType = resolvedType,
            date = date,
            party = safeParty,
            refNo = refNo,
            sourcePackage = detectedPkg,
            receivedAtMs = receivedAtMs,
            isSelfTransfer = isSelfTransfer,
        )
    }

    private fun extractBlockAmount(blockLines: List<String>): String? {
        val cleaned = blockLines.joinToString("\n")
            .replace(Regex("""\b(?:upi\s*)?(?:transaction\s*(?:id|no\.?|number)|txn\s*(?:id|no\.?|number)|ref(?:erence)?\s*(?:no\.?|number|id)|refno|utr)\s*(?:[:#-]|is)?\s*[A-Z0-9]{4,32}\b""", RegexOption.IGNORE_CASE), " ")
            .replace(MASKED_BANK_TAIL_RE, " ")
            .replace(DATE_FRAGMENT_RE, " ")
            .replace(TIME_12H_RE, " ")

        // 1. Explicit currency symbol / code
        Regex("""(?:₹|\bRs\.?|\bINR)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)""", RegexOption.IGNORE_CASE).find(cleaned)?.let { m ->
            parseValidAmount(m.groupValues[1])?.let { return it }
        }

        // 2. Signed or decimal amount
        SIGNED_OR_CURRENCY_AMOUNT_RE.find(cleaned)?.let { m ->
            val raw = m.groupValues[2].ifEmpty { m.groupValues[3] }.ifEmpty { m.groupValues[4] }
            parseValidAmount(raw)?.let { return it }
        }

        // 3. Fallback when OCR dropped or garbled "₹": rightmost column cell in a multi-cell row
        for (line in blockLines) {
            val cells = line.split('|').map { it.trim() }.filter { it.isNotEmpty() }
            if (cells.size >= 2) {
                val lastCell = cells.last()
                if (!DATE_FRAGMENT_RE.containsMatchIn(lastCell) &&
                    !TIME_12H_RE.containsMatchIn(lastCell) &&
                    !MASKED_BANK_TAIL_RE.containsMatchIn(lastCell) &&
                    !Regex("""\b(?:ref(?:erence)?|utr|paid\s+(?:to|by)|received\s+from|self\s+transfer)\b""", RegexOption.IGNORE_CASE).containsMatchIn(lastCell)
                ) {
                    CURRENCY_GLITCH_AMOUNT_RE.find(lastCell)?.let { m ->
                        parseValidAmount(m.groupValues[1])?.let { return it }
                    }
                }
            }
        }

        // 4. Standalone amount-like line inside the block (comma-formatted e.g. 1,000 or symbol-prefixed ?10 / F399)
        for (line in blockLines) {
            val t = line.trim()
            if (DATE_FRAGMENT_RE.containsMatchIn(t) || TIME_12H_RE.containsMatchIn(t) || MASKED_BANK_TAIL_RE.containsMatchIn(t)) continue
            if (Regex("""^[0-9]{6,}$""").matches(t)) continue // skip bare UTR numbers
            if (Regex("""^[?FRTZ€£¥=*~#]\s*[0-9][0-9,]*(?:\.[0-9]{1,2})?$""", RegexOption.IGNORE_CASE).matches(t) ||
                Regex("""^[0-9]{1,3}(?:,[0-9]{3})+(?:\.[0-9]{1,2})?$""").matches(t)
            ) {
                CURRENCY_GLITCH_AMOUNT_RE.find(t)?.let { m ->
                    parseValidAmount(m.groupValues[1])?.let { return it }
                }
            }
        }

        return null
    }

    private fun parseValidAmount(raw: String): String? {
        val num = raw.replace(",", "").toDoubleOrNull() ?: return null
        if (!num.isFinite() || num <= 0.0 || num > 10_000_000.0) return null
        return String.format(Locale.US, "%.2f", num)
    }

    private fun cleanCellParty(raw: String): String =
        raw.replace(Regex("""\s+(?:₹|\bRs\.?|\bINR)\s*[0-9,]+(?:\.[0-9]{1,2})?.*$""", RegexOption.IGNORE_CASE), "")
            .replace(Regex("""\s+"""), " ")
            .trim()
            .take(80)

    private fun extractFallbackBlockParty(cells: List<String>): String {
        for (cell in cells) {
            if (LEADING_DATE_RE.matches(cell) || DATE_FRAGMENT_RE.matches(cell)) continue
            if (TIME_12H_RE.matches(cell) || TIME_24H_RE.matches(cell)) continue
            if (MASKED_BANK_TAIL_RE.containsMatchIn(cell)) continue
            if (Regex("""^(?:upi\s*)?ref""", RegexOption.IGNORE_CASE).containsMatchIn(cell)) continue
            if (Regex("""^(?:paid\s+by|paid\s+to)\b""", RegexOption.IGNORE_CASE).containsMatchIn(cell)) continue
            if (CURRENCY_GLITCH_AMOUNT_RE.matches(cell)) continue
            if (ROW_STATUS_TOKEN_RE.matches(cell)) continue
            if (cell.length >= 2 && cell.any { it.isLetter() }) return cleanCellParty(cell)
        }
        return "UPI transaction"
    }

    private fun parseSingleLineStatementRows(
        lines: List<String>,
        detectedPkg: String,
        nowMs: Long,
        tzId: String,
    ): List<ReceiptCandidate> {
        val out = mutableListOf<ReceiptCandidate>()
        var contextDate = formatDate(nowMs, tzId)
        var headerCount = 0

        for ((idx, rawLine) in lines.withIndex()) {
            val line = rawLine.trim()
            if (line.isEmpty()) continue
            val plain = line.replace("|", " ").replace(Regex("""\s+"""), " ").trim()
            if (ROW_STOP_NOISE_RE.matches(plain)) continue
            if (DATE_RANGE_LINE_RE.containsMatchIn(plain)) continue
            if (TransactionParser.looksSensitive(line)) continue
            if (FAILED_ROW_RE.containsMatchIn(line)) continue

            val lower = line.lowercase(Locale.ROOT)
            if ("amount" in lower && "date" in lower && ("name" in lower || "status" in lower || "particulars" in lower)) {
                headerCount++
                continue
            }

            val rowDate = TransactionParser.extractSmsDate(line)
            if (rowDate != null) {
                val withoutDate = DATE_FRAGMENT_RE.replace(line.replace("|", " "), "").trim()
                if (withoutDate.isEmpty()) {
                    contextDate = rowDate
                    continue
                }
            }

            val extracted = parseStatementAmountAndType(line) ?: continue
            val (amount, txnType) = extracted
            val date = rowDate ?: contextDate
            if (rowDate == null && headerCount == 0 && !Regex("""\b(?:success|paid|debited|credited|dr|cr)\b""", RegexOption.IGNORE_CASE).containsMatchIn(line)) {
                continue
            }

            val party = extractStatementParty(line)
            val refNo = TransactionParser.extractRefNo(line)
            val deterministicTs = dateAndTimeEpochMs(date, line, idx, tzId)

            out.add(
                ReceiptCandidate(
                    amount = amount,
                    transactionType = txnType,
                    date = date,
                    party = party,
                    refNo = refNo,
                    sourcePackage = detectedPkg,
                    receivedAtMs = deterministicTs,
                    isSelfTransfer = Regex("""\bself\s+transfer\b""", RegexOption.IGNORE_CASE).containsMatchIn(party),
                ),
            )
        }
        return out
    }

    private fun parseStatementAmountAndType(line: String): Pair<String, String>? {
        val searchLine = MASKED_BANK_TAIL_RE.replace(line, " ")
            .replace(DATE_FRAGMENT_RE, " ")
            .replace(TIME_12H_RE, " ")
        val matches = SIGNED_OR_CURRENCY_AMOUNT_RE.findAll(searchLine).toList()
        if (matches.isEmpty()) return null

        val chosen = matches.firstOrNull { m ->
            m.groupValues[1].isNotEmpty() || m.groupValues[3].isNotEmpty()
        } ?: matches.last()

        val sign = chosen.groupValues[1]
        val rawNum = chosen.groupValues[2].ifEmpty { chosen.groupValues[3] }.ifEmpty { chosen.groupValues[4] }
        val formatted = parseValidAmount(rawNum) ?: return null

        val txnType = when {
            sign == "+" -> "CREDITED"
            sign == "-" -> "DEBITED"
            Regex("""\b(?:cr|credit(?:ed)?|received|deposit(?:ed)?|refund(?:ed)?)\b""", RegexOption.IGNORE_CASE).containsMatchIn(searchLine) -> "CREDITED"
            else -> "DEBITED"
        }
        return formatted to txnType
    }

    private fun extractStatementParty(line: String): String {
        val cells = line.split('|').map { it.trim() }.filter { it.isNotEmpty() }
        if (cells.size >= 2) {
            for (cell in cells) {
                if (MASKED_BANK_TAIL_RE.containsMatchIn(cell)) continue
                if (DATE_FRAGMENT_RE.matches(cell)) continue
                if (ROW_STATUS_TOKEN_RE.matches(cell)) continue
                if (CURRENCY_GLITCH_AMOUNT_RE.matches(cell)) continue
                val cleaned = TransactionParser.redactSensitiveText(cell).take(80).trim()
                if (cleaned.length >= 2 && cleaned.any { it.isLetter() }) return cleaned
            }
        }

        var stripped = MASKED_BANK_TAIL_RE.replace(line, " ")
        stripped = DATE_FRAGMENT_RE.replace(stripped, " ")
        stripped = TIME_12H_RE.replace(stripped, " ")
        stripped = SIGNED_OR_CURRENCY_AMOUNT_RE.replace(stripped, " ")
        stripped = ROW_INLINE_STATUS_STRIP_RE.replace(stripped, " ")
        stripped = stripped.replace("|", " ").replace(Regex("""\s+"""), " ").trim()
        val safe = TransactionParser.redactSensitiveText(stripped).take(80).trim()
        return if (safe.length >= 2 && safe.any { it.isLetter() }) safe else "UPI transaction"
    }

    private fun toCandidate(
        parsed: ParsedTransaction,
        pkg: String,
        rowIndex: Int,
        tzId: String,
    ): ReceiptCandidate = ReceiptCandidate(
        amount = parsed.amount,
        transactionType = parsed.transactionType,
        date = parsed.date,
        party = parsed.party,
        refNo = parsed.refNo,
        sourcePackage = pkg,
        receivedAtMs = noonEpochMs(parsed.date, tzId) + (rowIndex * 1000L),
        isSelfTransfer = false,
    )

    fun dateAndTimeEpochMs(
        dateStr: String,
        contextText: String,
        fallbackIndex: Int = 0,
        tzId: String = "Asia/Kolkata",
    ): Long {
        val time12 = TIME_12H_RE.find(contextText)
        val hms: String? = if (time12 != null) {
            var hh = time12.groupValues[1].toInt()
            val mm = time12.groupValues[2].toInt()
            val ampm = time12.groupValues[3].uppercase(Locale.ROOT)
            if (ampm == "PM" && hh < 12) hh += 12
            if (ampm == "AM" && hh == 12) hh = 0
            String.format(Locale.US, "%02d:%02d:00", hh, mm)
        } else {
            TIME_24H_RE.find(contextText)?.let { m ->
                val hh = m.groupValues[1].toInt()
                val mm = m.groupValues[2].toInt()
                val ss = m.groupValues[3].toIntOrNull() ?: 0
                String.format(Locale.US, "%02d:%02d:%02d", hh, mm, ss)
            }
        }

        if (hms != null) {
            return runCatching {
                val df = SimpleDateFormat("yyyy-MM-dd HH:mm:ss", Locale.US).apply {
                    timeZone = TimeZone.getTimeZone(tzId)
                    isLenient = false
                }
                df.parse("$dateStr $hms")?.time
            }.getOrNull() ?: (noonEpochMs(dateStr, tzId) + fallbackIndex * 1000L)
        }

        return noonEpochMs(dateStr, tzId) + (fallbackIndex * 1000L)
    }

    fun noonEpochMs(dateStr: String, tzId: String = "Asia/Kolkata"): Long {
        return runCatching {
            val df = SimpleDateFormat("yyyy-MM-dd HH:mm:ss", Locale.US).apply {
                timeZone = TimeZone.getTimeZone(tzId)
                isLenient = false
            }
            df.parse("$dateStr 12:00:00")?.time ?: System.currentTimeMillis()
        }.getOrDefault(System.currentTimeMillis())
    }

    private fun formatDate(epochMs: Long, tzId: String): String {
        val df = SimpleDateFormat("yyyy-MM-dd", Locale.US).apply {
            timeZone = TimeZone.getTimeZone(tzId)
        }
        return df.format(Date(epochMs))
    }
}
