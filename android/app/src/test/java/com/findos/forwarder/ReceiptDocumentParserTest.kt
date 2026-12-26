package com.findos.forwarder

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ReceiptDocumentParserTest {

    // 2026-12-26 12:30:00 IST
    private val nowMs = 1798268400000L

    @Test
    fun reconstructsScrambledColumnOcrBoxesAndParsesAttachedStatementPdf() {
        // Simulate ML Kit reading columns separately instead of row-by-row
        val ocrBoxes = listOf(
            // Column 1: Names
            OcrTextLine("Name", 40, 100, 100, 120),
            OcrTextLine("POOJA SUPER MARKET", 40, 140, 220, 160),
            OcrTextLine("Vannakam Vibes", 40, 180, 190, 200),
            OcrTextLine("KUMBHAR MAHIPATI UTTAM", 40, 220, 260, 240),
            // Column 2: Bank
            OcrTextLine("Bank", 280, 100, 330, 120),
            OcrTextLine("SBI 8350", 280, 141, 350, 161),
            OcrTextLine("SBI 8350", 280, 179, 350, 199),
            OcrTextLine("SBI 8350", 280, 221, 350, 241),
            // Column 3: Amount
            OcrTextLine("Amount", 380, 100, 440, 120),
            OcrTextLine("-51.00", 380, 140, 430, 160),
            OcrTextLine("-85.00", 380, 180, 430, 200),
            OcrTextLine("-64.47", 380, 220, 430, 240),
            // Column 4: Date
            OcrTextLine("Date", 460, 100, 500, 120),
            OcrTextLine("25 November 2026", 460, 140, 590, 160),
            OcrTextLine("25 November 2026", 460, 180, 590, 200),
            OcrTextLine("25 November 2026", 460, 220, 590, 240),
            // Column 5: Status
            OcrTextLine("Status", 620, 100, 670, 120),
            OcrTextLine("SUCCESS", 620, 140, 700, 160),
            OcrTextLine("SUCCESS", 620, 180, 700, 200),
            OcrTextLine("SUCCESS", 620, 220, 700, 240),
            // Header & Footer
            OcrTextLine("Transaction History", 40, 20, 250, 50),
            OcrTextLine("25 November 2026 to 25 November 2026", 40, 65, 340, 85),
            OcrTextLine("Powered by UPI YES BANK", 240, 270, 500, 290),
        )

        val rows = ReceiptDocumentParser.reconstructHorizontalLines(ocrBoxes)
        val parsed = ReceiptDocumentParser.parseDocument(rows, nowMs = nowMs)

        assertTrue(parsed.isStatement)
        assertEquals("money.super.payments", parsed.detectedPackage)
        assertEquals(3, parsed.items.size)

        assertEquals("POOJA SUPER MARKET", parsed.items[0].party)
        assertEquals("51.00", parsed.items[0].amount)
        assertEquals("DEBITED", parsed.items[0].transactionType)
        assertEquals("2026-11-25", parsed.items[0].date)

        assertEquals("Vannakam Vibes", parsed.items[1].party)
        assertEquals("85.00", parsed.items[1].amount)

        assertEquals("KUMBHAR MAHIPATI UTTAM", parsed.items[2].party)
        assertEquals("64.47", parsed.items[2].amount)

        // Deterministic timestamps allow duplicate rejection when the same PDF is shared twice
        assertTrue(parsed.items[0].receivedAtMs != parsed.items[1].receivedAtMs)
    }

    @Test
    fun supportsCreditsAndSkipsFailedRowsInStatements() {
        val lines = listOf(
            "Transaction History",
            "Name | Bank | Amount | Date | Status",
            "Rahul Sharma | SBI 8350 | +250.00 | 25 November 2026 | SUCCESS",
            "Failed Merchant | SBI 8350 | -999.00 | 25 November 2026 | FAILED",
            "Tea Point | SBI 8350 | -20.00 | 25 November 2026 | SUCCESS",
        )
        val parsed = ReceiptDocumentParser.parseDocument(lines, nowMs = nowMs)

        assertTrue(parsed.isStatement)
        assertEquals(2, parsed.items.size)
        assertEquals("CREDITED", parsed.items[0].transactionType)
        assertEquals("250.00", parsed.items[0].amount)
        assertEquals("Rahul Sharma", parsed.items[0].party)
        assertEquals("DEBITED", parsed.items[1].transactionType)
        assertEquals("20.00", parsed.items[1].amount)
    }

    @Test
    fun parsesSingleGreenTickReceiptWithPastDatePreserved() {
        val lines = listOf(
            "Google Pay",
            "Paid ₹149.50",
            "Paid to",
            "Zomato",
            "Completed",
            "12 Dec 2026, 08:15 pm",
            "UPI transaction ID",
            "634577889900",
        )
        val parsed = ReceiptDocumentParser.parseDocument(lines, nowMs = nowMs)

        assertFalse(parsed.isStatement)
        assertEquals("com.google.android.apps.nbu.paisa.user", parsed.detectedPackage)
        assertEquals(1, parsed.items.size)
        assertEquals("149.50", parsed.items[0].amount)
        assertEquals("Zomato", parsed.items[0].party)
        assertEquals("2026-12-12", parsed.items[0].date)
        assertEquals("634577889900", parsed.items[0].refNo)
    }

    @Test
    fun blocksSensitiveOtpDocuments() {
        val lines = listOf(
            "Your OTP is 482910 for Rs. 500.00 payment. Do not share.",
        )
        val parsed = ReceiptDocumentParser.parseDocument(lines, nowMs = nowMs)
        assertTrue(parsed.items.isEmpty())
    }

    @Test
    fun parsesMultiPageGooglePayTransactionStatementPdf() {
        val lines = listOf(
            "Transaction statement",
            "6299871682,",
            "sumitkundu10012001@gmail.com",
            "Transaction statement period | Sent | Received",
            "01 November 2026 - 30 November 2026 | ₹2,461 | ₹5,100",
            "Date & time | Transaction details | Amount",
            "01 Nov, 2026 | Self transfer to State Bank of India 8350 | ₹1,000",
            "10:51 AM | UPI reference number: 667151382752",
            "Paid by HDFC Bank 9008",
            "04 Nov, 2026 | Paid to PUNE MAHANAGAR PARIVAHAN MAHAMANDAL LTD | ₹10",
            "04:37 PM | UPI reference number: 630815713388",
            "Paid by State Bank of India 8350",
            "06 Nov, 2026 | Paid to OpenAI LLC | ₹399",
            "03:23 AM | UPI reference number: 645245457092",
            "Paid by State Bank of India 8350",
            "13 Nov, 2026 | Self transfer to State Bank of India 8350 | ₹2,000",
            "07:01 PM | UPI reference number: 132813485601",
            "Paid by HDFC Bank 9008",
            "13 Nov, 2026 | Paid to Sumana Kundu | ₹2,000",
            "07:03 PM | UPI reference number: 631750672086",
            "Paid by State Bank of India 8350",
            "16 Nov, 2026 | Paid to FLEXIRIDE SOLUTIONS PRIVATE LIMITED | ₹1",
            "10:37 AM | UPI reference number: 632059558975",
            "Paid by State Bank of India 8350",
            "17 Nov, 2026 | Paid to Mukesh kirana shop 1 | ₹51",
            "10:56 PM | UPI reference number: 632140154778",
            "Paid by State Bank of India 8350",
            "19 Nov, 2026 | Received from Santosh Kumar | ₹100",
            "03:22 PM | UPI reference number: 618088368169",
            "Paid to State Bank of India 8350",
            "27 Nov, 2026 | Received from ANIKET SURESH SAVKAR | ₹5,000",
            "12:54 PM | UPI reference number: 575005755966",
            "Paid to State Bank of India 8350",
            "Note: This statement reflects payments made by you on the Google Pay app.",
            "Powered by UPI | Page 3 of 3",
        )

        val parsed = ReceiptDocumentParser.parseDocument(lines, nowMs = nowMs)

        assertTrue(parsed.isStatement)
        assertEquals("com.google.android.apps.nbu.paisa.user", parsed.detectedPackage)
        assertEquals(9, parsed.items.size)

        // Summary amounts (₹2,461 / ₹5,100) must NOT appear as rows
        assertFalse(parsed.items.any { it.amount == "2461.00" || it.amount == "5100.00" })

        val selfRows = parsed.items.filter { it.isSelfTransfer }
        assertEquals(2, selfRows.size)
        assertEquals("1000.00", selfRows[0].amount)
        assertEquals("667151382752", selfRows[0].refNo)

        val nonSelfDebits = parsed.items.filter { !it.isSelfTransfer && it.transactionType == "DEBITED" }
        assertEquals(5, nonSelfDebits.size)
        assertEquals(2461.0, nonSelfDebits.sumOf { it.amount.toDouble() }, 0.01)
        assertEquals("PUNE MAHANAGAR PARIVAHAN MAHAMANDAL LTD", nonSelfDebits[0].party)
        assertEquals("630815713388", nonSelfDebits[0].refNo)
        assertEquals("2026-11-04", nonSelfDebits[0].date)
        assertEquals("OpenAI LLC", nonSelfDebits[1].party)
        assertEquals("399.00", nonSelfDebits[1].amount)

        val credits = parsed.items.filter { it.transactionType == "CREDITED" }
        assertEquals(2, credits.size)
        assertEquals(5100.0, credits.sumOf { it.amount.toDouble() }, 0.01)
        assertEquals("Santosh Kumar", credits[0].party)
        assertEquals("ANIKET SURESH SAVKAR", credits[1].party)
        assertEquals("575005755966", credits[1].refNo)
    }

    @Test
    fun parsesGPayOcrPagesWhenRupeeSymbolIsDroppedOrGarbledAndBaselinesSkew() {
        val page1 = OcrPage(
            width = 1000,
            lines = listOf(
                // Top summary above header must be ignored even if currency looks bare
                OcrTextLine("Transaction statement period", 40, 120, 320, 145),
                OcrTextLine("Sent", 560, 120, 620, 145),
                OcrTextLine("Received", 810, 120, 910, 145),
                OcrTextLine("01 November 2026 - 30 November 2026", 40, 155, 360, 180),
                OcrTextLine("2,461", 560, 155, 620, 180),
                OcrTextLine("5,100", 830, 155, 900, 180),

                // Table header
                OcrTextLine("Date & time", 40, 220, 140, 244),
                OcrTextLine("Transaction details", 240, 220, 440, 244),
                OcrTextLine("Amount", 880, 220, 960, 244),

                // Row 1: slight vertical baseline skew + dropped rupee symbol
                OcrTextLine("01 Nov, 2026", 40, 286, 150, 306),
                OcrTextLine("Self transfer to State Bank of India 8350", 240, 276, 620, 302),
                OcrTextLine("1,000", 895, 280, 960, 302),
                OcrTextLine("10:51 AM", 40, 320, 120, 338),
                OcrTextLine("UPI reference number: 667151382752", 240, 316, 560, 338),
                OcrTextLine("Paid by HDFC Bank 9008", 240, 352, 460, 374),

                // Row 2: garbled '?' for rupee symbol
                OcrTextLine("04 Nov, 2026", 40, 410, 150, 430),
                OcrTextLine("Paid to PUNE MAHANAGAR PARIVAHAN MAHAMANDAL LTD", 240, 404, 730, 428),
                OcrTextLine("?10", 915, 406, 960, 428),
                OcrTextLine("04:37 PM", 40, 442, 120, 460),
                OcrTextLine("UPI reference number: 630815713388", 240, 440, 560, 462),
                OcrTextLine("Paid by State Bank of India 8350", 240, 476, 520, 498),

                // Row 3: garbled 'F' for rupee symbol + multi-row decimal/integer mix
                OcrTextLine("06 Nov, 2026", 40, 534, 150, 554),
                OcrTextLine("Paid to OpenAI LLC", 240, 528, 420, 552),
                OcrTextLine("F399", 905, 530, 960, 552),
                OcrTextLine("03:23 AM", 40, 566, 120, 584),
                OcrTextLine("UPI reference number: 645245457092", 240, 564, 560, 586),
                OcrTextLine("Paid by State Bank of India 8350", 240, 600, 520, 622),
            ),
        )

        val parsed = ReceiptDocumentParser.parseOcrPages(listOf(page1), nowMs = nowMs)

        assertTrue(parsed.isStatement)
        assertEquals("com.google.android.apps.nbu.paisa.user", parsed.detectedPackage)
        assertEquals(3, parsed.items.size)

        assertEquals(true, parsed.items[0].isSelfTransfer)
        assertEquals("1000.00", parsed.items[0].amount)
        assertEquals("667151382752", parsed.items[0].refNo)

        assertEquals(false, parsed.items[1].isSelfTransfer)
        assertEquals("PUNE MAHANAGAR PARIVAHAN MAHAMANDAL LTD", parsed.items[1].party)
        assertEquals("10.00", parsed.items[1].amount)
        assertEquals("630815713388", parsed.items[1].refNo)

        assertEquals("OpenAI LLC", parsed.items[2].party)
        assertEquals("399.00", parsed.items[2].amount)
        assertEquals("645245457092", parsed.items[2].refNo)
    }

    @Test
    fun splitsPdfGlyphRunsIntoExactColumnsAndParsesGPayAmounts() {
        val glyphs = mutableListOf<PositionedGlyph>()
        val scale = 2160f / 595f
        val charW = 5.2f * scale
        val spaceW = 3.0f * scale
        val lineH = 9.0f * scale

        fun addCell(text: String, startXPt: Float, yPt: Float, kernFirstRupee: Boolean = false) {
            var curX = startXPt * scale
            text.forEachIndexed { idx, ch ->
                if (ch == ' ') {
                    curX += spaceW
                } else {
                    glyphs.add(
                        PositionedGlyph(
                            text = ch.toString(),
                            x = curX,
                            y = yPt * scale,
                            width = charW,
                            height = lineH,
                            spaceWidth = spaceW,
                        ),
                    )
                    curX += charW
                    if (kernFirstRupee && idx == 0 && ch == '₹') {
                        curX += spaceW * 0.5f
                    }
                }
            }
        }

        // Top summary row (should be ignored)
        addCell("Transaction statement period", 24f, 110f)
        addCell("Sent", 340f, 110f)
        addCell("Received", 490f, 110f)
        addCell("01 November 2026 - 30 November 2026", 24f, 128f)
        addCell("₹2,461", 340f, 128f)
        addCell("₹5,100", 490f, 128f)

        // Header
        addCell("Date & time", 24f, 165f)
        addCell("Transaction details", 140f, 165f)
        addCell("Amount", 535f, 165f)

        // Row 1: Self transfer ₹1,000
        addCell("01 Nov, 2026", 24f, 195f)
        addCell("Self transfer to State Bank of India 8350", 140f, 195f)
        addCell("₹1,000", 538f, 195f)
        addCell("10:51 AM", 24f, 211f)
        addCell("UPI reference number: 667151382752", 140f, 211f)
        addCell("Paid by HDFC Bank 9008", 140f, 227f)

        // Row 2: PUNE MAHANAGAR ₹10 (tight ₹)
        addCell("04 Nov, 2026", 24f, 255f)
        addCell("Paid to PUNE MAHANAGAR PARIVAHAN MAHAMANDAL LTD", 140f, 255f)
        addCell("₹10", 550f, 255f)
        addCell("04:37 PM", 24f, 271f)
        addCell("UPI reference number: 630815713388", 140f, 271f)
        addCell("Paid by State Bank of India 8350", 140f, 287f)

        // Row 3: OpenAI LLC ₹399 (slight kerning after ₹)
        addCell("06 Nov, 2026", 24f, 315f)
        addCell("Paid to OpenAI LLC", 140f, 315f)
        addCell("₹399", 545f, 315f, kernFirstRupee = true)
        addCell("03:23 AM", 24f, 331f)
        addCell("UPI reference number: 645245457092", 140f, 331f)
        addCell("Paid by State Bank of India 8350", 140f, 347f)

        // Row 4: Sumana Kundu ₹2,000
        addCell("13 Nov, 2026", 24f, 375f)
        addCell("Paid to Sumana Kundu", 140f, 375f)
        addCell("₹2,000", 538f, 375f)
        addCell("07:03 PM", 24f, 391f)
        addCell("UPI reference number: 631750672086", 140f, 391f)
        addCell("Paid by State Bank of India 8350", 140f, 407f)

        // Row 5: Self transfer ₹7,500
        addCell("13 Nov, 2026", 24f, 435f)
        addCell("Self transfer to State Bank of India 8350", 140f, 435f)
        addCell("₹7,500", 538f, 435f)
        addCell("08:25 PM", 24f, 451f)
        addCell("UPI reference number: 132818721010", 140f, 451f)
        addCell("Paid by HDFC Bank 9008", 140f, 467f)

        // Row 6: FLEXIRIDE ₹1
        addCell("16 Nov, 2026", 24f, 495f)
        addCell("Paid to FLEXIRIDE SOLUTIONS PRIVATE LIMITED", 140f, 495f)
        addCell("₹1", 554f, 495f)
        addCell("10:37 AM", 24f, 511f)
        addCell("UPI reference number: 632059558975", 140f, 511f)
        addCell("Paid by State Bank of India 8350", 140f, 527f)

        // Row 7: Received ₹5,000
        addCell("27 Nov, 2026", 24f, 555f)
        addCell("Received from ANIKET SURESH SAVKAR", 140f, 555f)
        addCell("₹5,000", 538f, 555f)
        addCell("12:54 PM", 24f, 571f)
        addCell("UPI reference number: 575005755966", 140f, 571f)
        addCell("Paid to State Bank of India 8350", 140f, 587f)

        val ocrLines = ReceiptDocumentParser.splitGlyphRunsToOcrLines(glyphs)
        val parsed = ReceiptDocumentParser.parseOcrPages(
            listOf(OcrPage(ocrLines, 2160)),
            nowMs = nowMs,
        )

        assertTrue(parsed.isStatement)
        assertEquals(7, parsed.items.size)

        assertEquals(true, parsed.items[0].isSelfTransfer)
        assertEquals("1000.00", parsed.items[0].amount)

        assertEquals(false, parsed.items[1].isSelfTransfer)
        assertEquals("PUNE MAHANAGAR PARIVAHAN MAHAMANDAL LTD", parsed.items[1].party)
        assertEquals("10.00", parsed.items[1].amount)

        assertEquals("OpenAI LLC", parsed.items[2].party)
        assertEquals("399.00", parsed.items[2].amount)

        assertEquals("Sumana Kundu", parsed.items[3].party)
        assertEquals("2000.00", parsed.items[3].amount)

        assertEquals(true, parsed.items[4].isSelfTransfer)
        assertEquals("7500.00", parsed.items[4].amount)

        assertEquals("FLEXIRIDE SOLUTIONS PRIVATE LIMITED", parsed.items[5].party)
        assertEquals("1.00", parsed.items[5].amount)

        assertEquals("CREDITED", parsed.items[6].transactionType)
        assertEquals("ANIKET SURESH SAVKAR", parsed.items[6].party)
        assertEquals("5000.00", parsed.items[6].amount)
    }

    @Test
    fun preservesWordSpacesEvenWhenPdfWidthOfSpaceIsOverstated() {
        val glyphs = mutableListOf<PositionedGlyph>()
        val scale = 2160f / 595f
        val charW = 5.5f * scale
        val actualWordGap = 2.56f * scale
        val inflatedSpaceW = 6.70f * scale
        val lineH = 8.5f * scale

        fun addTightCell(text: String, startXPt: Float, yPt: Float) {
            var curX = startXPt * scale
            text.forEach { ch ->
                if (ch == ' ') {
                    curX += actualWordGap
                } else {
                    glyphs.add(
                        PositionedGlyph(
                            text = ch.toString(),
                            x = curX,
                            y = yPt * scale,
                            width = charW,
                            height = lineH,
                            spaceWidth = inflatedSpaceW,
                        ),
                    )
                    curX += charW
                }
            }
        }

        addTightCell("Date & time", 30f, 120f)
        addTightCell("Transaction details", 145f, 120f)
        addTightCell("Amount", 535f, 120f)

        // Self transfer with understated space gap and overstated widthOfSpace
        addTightCell("19 Nov, 2026", 30f, 155f)
        addTightCell("Self transfer to State Bank of India 8350", 145f, 155f)
        addTightCell("₹500", 545f, 155f)
        addTightCell("10:55 AM", 30f, 171f)
        addTightCell("UPI reference number: 632334453323", 145f, 171f)
        addTightCell("Paid by HDFC Bank 9008", 145f, 187f)

        // Received credit followed by "Paid to State Bank of India 8350" settlement line
        addTightCell("27 Nov, 2026", 30f, 220f)
        addTightCell("Received from ANIKET SURESH SAVKAR", 145f, 220f)
        addTightCell("₹5,000", 538f, 220f)
        addTightCell("12:54 PM", 30f, 236f)
        addTightCell("UPI reference number: 575005755966", 145f, 236f)
        addTightCell("Paid to State Bank of India 8350", 145f, 252f)

        val ocrLines = ReceiptDocumentParser.splitGlyphRunsToOcrLines(glyphs)
        val parsed = ReceiptDocumentParser.parseOcrPages(
            listOf(OcrPage(ocrLines, 2160)),
            nowMs = nowMs,
        )

        assertTrue(parsed.isStatement)
        assertEquals(2, parsed.items.size)

        assertEquals(true, parsed.items[0].isSelfTransfer)
        assertEquals("DEBITED", parsed.items[0].transactionType)
        assertEquals("500.00", parsed.items[0].amount)

        assertEquals(false, parsed.items[1].isSelfTransfer)
        assertEquals("CREDITED", parsed.items[1].transactionType)
        assertEquals("ANIKET SURESH SAVKAR", parsed.items[1].party)
        assertEquals("5000.00", parsed.items[1].amount)
    }
}
