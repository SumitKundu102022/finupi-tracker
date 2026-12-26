package com.findos.forwarder

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.provider.Telephony
import androidx.core.content.ContextCompat
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.workDataOf
import java.util.Locale
import java.util.concurrent.TimeUnit

/**
 * Opt-in on-device SMS fallback that catches bank debit/credit SMS when notification
 * listeners are suppressed by DND, RCS grouping, or OEM battery rules.
 * OTPs and non-transaction messages are filtered strictly on-device.
 */
object SmsInboxSync {

    fun hasSmsPermission(ctx: Context): Boolean {
        val readOk = ContextCompat.checkSelfPermission(ctx, Manifest.permission.READ_SMS) == PackageManager.PERMISSION_GRANTED
        val recvOk = ContextCompat.checkSelfPermission(ctx, Manifest.permission.RECEIVE_SMS) == PackageManager.PERMISSION_GRANTED
        return readOk && recvOk
    }

    fun hasReadSmsPermission(ctx: Context): Boolean =
        ContextCompat.checkSelfPermission(ctx, Manifest.permission.READ_SMS) == PackageManager.PERMISSION_GRANTED

    private fun defaultSmsPackage(ctx: Context): String =
        runCatching { Telephony.Sms.getDefaultSmsPackage(ctx) }
            .getOrNull()
            ?.takeIf { it.isNotBlank() }
            ?: "com.android.mms"

    fun enqueueSmsTransaction(
        ctx: Context,
        sender: String,
        body: String,
        receivedAtMs: Long,
    ): Boolean {
        val appCtx = ctx.applicationContext
        if (!Config.isConfigured(appCtx)) return false
        val pkg = defaultSmsPackage(appCtx)

        if (TransactionParser.looksSensitive("$sender $body")) {
            val otpFp = "sms|otp|$sender|$receivedAtMs"
            if (!Config.seenRecentlyOrMark(appCtx, otpFp)) {
                Config.appendFilteredOtpLog(appCtx, pkg)
            }
            return false
        }

        val parsed = TransactionParser.parseTransaction(pkg, sender, body, receivedAtMs) ?: return false
        val sanitized = TransactionParser.buildSanitizedPayload(parsed)

        val fingerprint = if (!parsed.refNo.isNullOrBlank()) {
            "sms|ref|${parsed.refNo.uppercase(Locale.ROOT)}"
        } else {
            "sms|$receivedAtMs|${sanitized.title}|${sanitized.body}"
        }
        if (Config.seenRecentlyOrMark(appCtx, fingerprint)) return false

        val request = OneTimeWorkRequestBuilder<ForwardWorker>()
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
            .setInputData(
                workDataOf(
                    "app_package" to pkg,
                    "title" to sanitized.title,
                    "body" to sanitized.body,
                    "received_at" to receivedAtMs,
                    "capture_source" to "sms_inbox",
                    "external_ref" to parsed.refNo.orEmpty(),
                ),
            )
            .build()
        WorkManager.getInstance(appCtx).enqueue(request)
        return true
    }

    /** Scans recent SMS inbox messages locally on-device for missed bank debit/credit SMS. */
    fun syncRecentBankSms(ctx: Context, lookbackHours: Long = 24L): Int {
        val appCtx = ctx.applicationContext
        if (!hasReadSmsPermission(appCtx) || !Config.isConfigured(appCtx)) return 0

        val cutoffMs = System.currentTimeMillis() - lookbackHours * 3_600_000L
        var enqueued = 0
        var scanned = 0

        val cursor = runCatching {
            appCtx.contentResolver.query(
                Telephony.Sms.Inbox.CONTENT_URI,
                arrayOf(Telephony.Sms.ADDRESS, Telephony.Sms.BODY, Telephony.Sms.DATE),
                "${Telephony.Sms.DATE} >= ?",
                arrayOf(cutoffMs.toString()),
                "${Telephony.Sms.DATE} DESC",
            )
        }.getOrNull() ?: return 0

        cursor.use { c ->
            val addrIdx = c.getColumnIndex(Telephony.Sms.ADDRESS)
            val bodyIdx = c.getColumnIndex(Telephony.Sms.BODY)
            val dateIdx = c.getColumnIndex(Telephony.Sms.DATE)
            while (c.moveToNext() && scanned < 120) {
                scanned += 1
                val sender = if (addrIdx >= 0) c.getString(addrIdx).orEmpty().trim() else ""
                val body = if (bodyIdx >= 0) c.getString(bodyIdx).orEmpty().trim() else ""
                val dateMs = if (dateIdx >= 0) c.getLong(dateIdx) else System.currentTimeMillis()
                if (body.isNotEmpty() && enqueueSmsTransaction(appCtx, sender, body, dateMs)) {
                    enqueued += 1
                }
            }
        }
        return enqueued
    }
}
