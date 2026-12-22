package com.findos.forwarder

import android.accessibilityservice.AccessibilityService
import android.os.Handler
import android.os.Looper
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.workDataOf
import java.util.Locale
import java.util.concurrent.TimeUnit

/**
 * Opt-in fallback reader strictly scoped via payment_accessibility_config.xml to supported
 * UPI apps (GPay, PhonePe, Paytm, Super.money, BHIM, CRED, Amazon Pay).
 *
 * Captures completed green-tick payment confirmation screens when both the app push
 * notification and bank debit SMS fail to arrive.
 */
class PaymentConfirmationAccessibilityService : AccessibilityService() {

    private val handler = Handler(Looper.getMainLooper())
    private var pendingCheck: Runnable? = null
    private var lastEventPkg: String = ""

    override fun onServiceConnected() {
        super.onServiceConnected()
        DeviceStatusReporter.reportCurrentStateAsync(applicationContext)
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        if (event == null) return
        val pkg = event.packageName?.toString()?.trim().orEmpty()
        if (pkg.isEmpty() || !Config.isScreenConfirmationPackage(pkg)) return
        if (!Config.isConfigured(applicationContext)) return

        lastEventPkg = pkg
        pendingCheck?.let { handler.removeCallbacks(it) }
        val task = Runnable {
            if (lastEventPkg == pkg) {
                evaluateActiveWindow(pkg)
            }
        }
        pendingCheck = task
        handler.postDelayed(task, DEBOUNCE_MS)
    }

    override fun onInterrupt() {
        pendingCheck?.let { handler.removeCallbacks(it) }
        pendingCheck = null
    }

    override fun onDestroy() {
        pendingCheck?.let { handler.removeCallbacks(it) }
        pendingCheck = null
        super.onDestroy()
        DeviceStatusReporter.reportCurrentStateAsync(applicationContext)
    }

    private fun evaluateActiveWindow(expectedPkg: String) {
        val root = try {
            rootInActiveWindow
        } catch (_: Exception) {
            null
        } ?: return

        val rootPkg = root.packageName?.toString()?.trim().orEmpty()
        if (rootPkg != expectedPkg) return

        val texts = mutableListOf<String>()
        var hasScrollableList = false
        var hasPasswordInput = false

        fun walk(node: AccessibilityNodeInfo?, depth: Int) {
            if (node == null || depth > MAX_DEPTH || texts.size >= MAX_NODES || hasPasswordInput) return
            if (node.isPassword) {
                hasPasswordInput = true
                return
            }
            if (!node.isVisibleToUser) return

            val cls = node.className?.toString().orEmpty()
            if (cls.contains("RecyclerView", ignoreCase = true) || cls.contains("ListView", ignoreCase = true)) {
                hasScrollableList = true
            }

            // Skip editable text boxes so checkout input fields aren't treated as confirmation amounts
            if (!cls.contains("EditText", ignoreCase = true)) {
                node.text?.toString()?.trim()?.takeIf { it.isNotEmpty() }?.let { texts.add(it) }
                node.contentDescription?.toString()?.trim()?.takeIf { it.isNotEmpty() && texts.lastOrNull() != it }?.let {
                    texts.add(it)
                }
            }

            val count = node.childCount
            for (i in 0 until count) {
                if (texts.size >= MAX_NODES || hasPasswordInput) break
                val child = try {
                    node.getChild(i)
                } catch (_: Exception) {
                    null
                }
                if (child != null) {
                    walk(child, depth + 1)
                }
            }
        }

        walk(root, 0)
        if (hasPasswordInput || texts.isEmpty()) return

        val capturedAtMs = System.currentTimeMillis()
        val parsed = PaymentScreenParser.parseScreen(
            appPackage = rootPkg,
            rawNodes = texts,
            hasScrollableList = hasScrollableList,
            capturedAtMs = capturedAtMs,
        ) ?: return

        val sanitized = TransactionParser.buildSanitizedPayload(parsed)
        val fingerprint = if (!parsed.refNo.isNullOrBlank()) {
            "screen|ref|${parsed.refNo.uppercase(Locale.ROOT)}"
        } else {
            "screen|$rootPkg|${parsed.amount}|${parsed.party.lowercase(Locale.ROOT)}|${capturedAtMs / 120_000L}"
        }
        if (Config.seenRecentlyOrMark(applicationContext, fingerprint)) return

        val request = OneTimeWorkRequestBuilder<ForwardWorker>()
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
            .setInputData(
                workDataOf(
                    "app_package" to rootPkg,
                    "title" to sanitized.title,
                    "body" to sanitized.body,
                    "received_at" to capturedAtMs,
                    "capture_source" to "screen",
                    "external_ref" to parsed.refNo.orEmpty(),
                ),
            )
            .build()
        WorkManager.getInstance(applicationContext).enqueue(request)
    }

    companion object {
        private const val DEBOUNCE_MS = 450L
        private const val MAX_DEPTH = 24
        private const val MAX_NODES = 120
    }
}
