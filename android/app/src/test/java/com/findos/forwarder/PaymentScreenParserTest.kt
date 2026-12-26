package com.findos.forwarder

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.TimeZone

class PaymentScreenParserTest {

    // 2026-12-23 12:30:00 IST
    private val capturedAtMs = 1798009200000L

    @Test
    fun parsesGPayGreenTickWithSplitCurrencyAndUpiTransactionId() {
        val nodes = listOf(
            "₹",
            "250.00",
            "Paid to",
            "Swiggy",
            "Completed",
            "23 Dec 2026, 12:30 pm",
            "UPI transaction ID",
            "634522033402",
            "Done",
        )
        val parsed = PaymentScreenParser.parseScreen(
            appPackage = "com.google.android.apps.nbu.paisa.user",
            rawNodes = nodes,
            capturedAtMs = capturedAtMs,
        )
        assertNotNull(parsed)
        assertEquals("250.00", parsed!!.amount)
        assertEquals("DEBITED", parsed.transactionType)
        assertEquals("Swiggy", parsed.party)
        assertEquals("634522033402", parsed.refNo)
        assertEquals("2026-12-23", parsed.date)
    }

    @Test
    fun parsesPhonePeGreenTickAndPrefersTwelveDigitUtr() {
        val nodes = listOf(
            "Transaction Successful",
            "23 Dec 2026 at 12:30 PM",
            "Paid to",
            "Ramesh Kumar",
            "₹150",
            "Transaction ID",
            "T2612231230001234",
            "UTR",
            "671338182580",
            "Share Receipt",
        )
        val parsed = PaymentScreenParser.parseScreen(
            appPackage = "com.phonepe.app",
            rawNodes = nodes,
            capturedAtMs = capturedAtMs,
        )
        assertNotNull(parsed)
        assertEquals("150.00", parsed!!.amount)
        assertEquals("Ramesh Kumar", parsed.party)
        assertEquals("671338182580", parsed.refNo)
    }

    @Test
    fun parsesPaytmGreenTickConfirmation() {
        val nodes = listOf(
            "Paid Successfully",
            "₹420.00",
            "To",
            "Metro Cash",
            "UPI Ref No: 634599887766",
            "View Details",
        )
        val parsed = PaymentScreenParser.parseScreen(
            appPackage = "net.one97.paytm",
            rawNodes = nodes,
            capturedAtMs = capturedAtMs,
        )
        assertNotNull(parsed)
        assertEquals("420.00", parsed!!.amount)
        assertEquals("Metro Cash", parsed.party)
        assertEquals("634599887766", parsed.refNo)
    }

    @Test
    fun parsesSuperMoneyGreenTickIgnoringCashbackBanner() {
        val nodes = listOf(
            "Payment Successful",
            "₹99.00",
            "Paid to",
            "Chai Point",
            "UPI Ref ID",
            "634511223344",
            "You won ₹4.50 cashback!",
            "Done",
        )
        val parsed = PaymentScreenParser.parseScreen(
            appPackage = "money.super.payments",
            rawNodes = nodes,
            capturedAtMs = capturedAtMs,
        )
        assertNotNull(parsed)
        assertEquals("99.00", parsed!!.amount)
        assertEquals("Chai Point", parsed.party)
        assertEquals("634511223344", parsed.refNo)
    }

    @Test
    fun rejectsCheckoutPinPendingAndFailedScreens() {
        assertNull(
            PaymentScreenParser.parseScreen(
                "com.google.android.apps.nbu.paisa.user",
                listOf("Paying Swiggy", "₹250.00", "Proceed to pay"),
                capturedAtMs = capturedAtMs,
            )
        )
        assertNull(
            PaymentScreenParser.parseScreen(
                "com.phonepe.app",
                listOf("Enter 6-digit UPI PIN", "₹150.00", "Paying Ramesh Kumar"),
                capturedAtMs = capturedAtMs,
            )
        )
        assertNull(
            PaymentScreenParser.parseScreen(
                "net.one97.paytm",
                listOf("Payment processing", "₹420.00", "Paid to Metro Cash"),
                capturedAtMs = capturedAtMs,
            )
        )
        assertNull(
            PaymentScreenParser.parseScreen(
                "money.super.payments",
                listOf("Payment failed", "₹99.00", "Paid to Chai Point"),
                capturedAtMs = capturedAtMs,
            )
        )
    }

    @Test
    fun rejectsHistoryListsAndOldReceipts() {
        assertNull(
            PaymentScreenParser.parseScreen(
                "com.google.android.apps.nbu.paisa.user",
                listOf("Transaction history", "Paid to Swiggy", "₹250", "Paid to Zomato", "₹180"),
                hasScrollableList = true,
                capturedAtMs = capturedAtMs,
            )
        )
        assertNull(
            PaymentScreenParser.parseScreen(
                "com.phonepe.app",
                listOf("Paid to Tea Stall", "₹20", "Paid to Metro", "₹20"),
                hasScrollableList = true,
                capturedAtMs = capturedAtMs,
            )
        )
        assertNull(
            PaymentScreenParser.parseScreen(
                "com.google.android.apps.nbu.paisa.user",
                listOf("Paid ₹250.00", "Paid to Swiggy", "Completed", "12 Dec 2026"),
                capturedAtMs = capturedAtMs,
            )
        )
        assertNull(
            PaymentScreenParser.parseScreen(
                "net.one97.paytm",
                listOf("Paid Successfully", "₹120.00", "To Cafe", "Yesterday"),
                capturedAtMs = capturedAtMs,
            )
        )
    }

    @Test
    fun allowsPastDateWhenExplicitlySharedAsReceipt() {
        val parsed = PaymentScreenParser.parseScreen(
            appPackage = "com.google.android.apps.nbu.paisa.user",
            rawNodes = listOf("Paid ₹250.00", "Paid to", "Swiggy", "Completed", "12 Dec 2026", "UPI transaction ID", "634522033402"),
            capturedAtMs = capturedAtMs,
            allowPastDate = true,
        )
        assertNotNull(parsed)
        assertEquals("250.00", parsed!!.amount)
        assertEquals("2026-12-12", parsed.date)
        assertEquals("634522033402", parsed.refNo)
    }

    @Test
    fun sanitizedPayloadFromScreenRoundTripsCleanlyThroughTransactionParser() {
        val parsed = PaymentScreenParser.parseScreen(
            appPackage = "money.super.payments",
            rawNodes = listOf("Payment Successful", "₹149.50", "Paid to", "Zomato", "UTR 634577889900"),
            capturedAtMs = capturedAtMs,
        )!!
        val sanitized = TransactionParser.buildSanitizedPayload(parsed)
        val reparsed = TransactionParser.parseTransaction(
            appPackage = "money.super.payments",
            title = sanitized.title,
            body = sanitized.body,
            receivedAtMs = capturedAtMs,
        )
        assertNotNull(reparsed)
        assertEquals("149.50", reparsed!!.amount)
        assertEquals("DEBITED", reparsed.transactionType)
        assertEquals("Zomato", reparsed.party)
        assertEquals("634577889900", reparsed.refNo)
        assertTrue(sanitized.body.contains("Zomato"))
    }

    @Test
    fun parsesSharedCreditReceiptAsCredited() {
        val parsed = PaymentScreenParser.parseScreen(
            appPackage = "com.google.android.apps.nbu.paisa.user",
            rawNodes = listOf(
                "₹",
                "100.00",
                "Received from Santosh Kumar",
                "Completed",
                "19 Nov 2026, 03:22 pm",
                "UPI transaction ID",
                "618088368169",
                "Paid to State Bank of India 8350",
            ),
            capturedAtMs = capturedAtMs,
            allowPastDate = true,
        )
        assertNotNull(parsed)
        assertEquals("CREDITED", parsed!!.transactionType)
        assertEquals("100.00", parsed.amount)
        assertEquals("Santosh Kumar", parsed.party)
        assertEquals("618088368169", parsed.refNo)
        assertEquals("2026-11-19", parsed.date)
    }
}
