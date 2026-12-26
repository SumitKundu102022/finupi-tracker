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
}
