package com.findos.forwarder

import android.app.Notification
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.workDataOf
import java.util.concurrent.TimeUnit

class UpiNotificationListener : NotificationListenerService() {

    override fun onListenerConnected() {
        super.onListenerConnected()
        DeviceStatusReporter.reportCurrentStateAsync(applicationContext)
    }

    override fun onListenerDisconnected() {
        super.onListenerDisconnected()
        DeviceStatusReporter.handleListenerDisconnected(applicationContext)
    }

    override fun onNotificationPosted(sbn: StatusBarNotification) {
        val pkg = sbn.packageName
        if (pkg.isBlank() || !Config.isAllowed(pkg)) return
        if (!Config.isConfigured(applicationContext)) return

        val flags = sbn.notification.flags
        if ((flags and Notification.FLAG_GROUP_SUMMARY) != 0) return
        if ((flags and Notification.FLAG_ONGOING_EVENT) != 0) return

        val extras = sbn.notification.extras ?: return
        val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString().orEmpty().trim()
        val bigText = extras.getCharSequence(Notification.EXTRA_BIG_TEXT)?.toString().orEmpty().trim()
        val plainText = extras.getCharSequence(Notification.EXTRA_TEXT)?.toString().orEmpty().trim()
        val lines = extras.getCharSequenceArray(Notification.EXTRA_TEXT_LINES)
            ?.mapNotNull { it?.toString()?.trim() }
            ?.filter { it.isNotEmpty() }
            .orEmpty()

        val summaryLike = SUMMARY_TEXT_RE.matches(plainText)
        val candidates: List<Pair<String, Boolean>> =
            if (lines.isNotEmpty() && (bigText.isEmpty() || summaryLike)) {
                lines.map { it to true }
            } else {
                listOf(bigText.ifEmpty { plainText } to false)
            }

        for ((body, isStackedLine) in candidates) {
            if (title.isEmpty() && body.isEmpty()) continue
            if (TransactionParser.looksSensitive("$title $body")) {
                val otpFingerprint = "$pkg|otp|${sbn.key}|${sbn.postTime}"
                if (!Config.seenRecentlyOrMark(applicationContext, otpFingerprint)) {
                    Config.appendFilteredOtpLog(applicationContext, pkg)
                }
                continue
            }

            val parsed = TransactionParser.parseTransaction(pkg, title, body, sbn.postTime) ?: continue
            val sanitized = TransactionParser.buildSanitizedPayload(parsed)

            val fingerprint = if (isStackedLine) {
                "$pkg|line|${sanitized.title}|${sanitized.body}"
            } else {
                "$pkg|${sbn.key}|${sbn.postTime}|${sanitized.title}|${sanitized.body}"
            }
            if (Config.seenRecentlyOrMark(applicationContext, fingerprint)) continue

            val request = OneTimeWorkRequestBuilder<ForwardWorker>()
                .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
                .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
                .setInputData(
                    workDataOf(
                        "app_package" to pkg,
                        "title" to sanitized.title,
                        "body" to sanitized.body,
                        "received_at" to sbn.postTime,
                    ),
                )
                .build()
            WorkManager.getInstance(applicationContext).enqueue(request)
        }
    }

    companion object {
        private val SUMMARY_TEXT_RE = Regex("""^\d+\s+new\s+messages?$""", RegexOption.IGNORE_CASE)
    }
}
