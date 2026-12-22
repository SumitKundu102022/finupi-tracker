package com.findos.forwarder

import android.content.Context
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.IOException

/**
 * Posts one captured notification to the FinDos backend via ApiClient.
 * Attaches encrypted Bearer accessToken/deviceKey and handles single-flight 401 refresh.
 */
class ForwardWorker(ctx: Context, params: WorkerParameters) : CoroutineWorker(ctx, params) {

    override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
        val pkg = inputData.getString("app_package").orEmpty()
        val rawTitle = inputData.getString("title").orEmpty()
        val rawBody = inputData.getString("body").orEmpty()
        val receivedAt = inputData.getLong("received_at", System.currentTimeMillis())
        val captureSource = inputData.getString("capture_source")?.takeIf { it.isNotBlank() } ?: "notification"
        val externalRef = inputData.getString("external_ref")?.trim().orEmpty()

        if (TransactionParser.looksSensitive("$rawTitle $rawBody")) {
            Config.appendFilteredOtpLog(applicationContext, pkg)
            return@withContext Result.failure()
        }

        val parsed = TransactionParser.parseTransaction(pkg, rawTitle, rawBody, receivedAt)
            ?: return@withContext Result.failure()
        val sanitized = TransactionParser.buildSanitizedPayload(parsed)

        val fallbackAmt = parsed.amount.toDoubleOrNull()
        val fallbackType = parsed.transactionType
        val fallbackLabel = parsed.party.ifBlank { Config.appLabel(pkg) }

        if (!TokenManager.hasLinkedSession(applicationContext)) {
            Config.recordSyncStatus(applicationContext, false, "Phone is not signed in or linked")
            Config.appendForwardLog(applicationContext, pkg, fallbackLabel, fallbackAmt, fallbackType, "Failed", false)
            return@withContext Result.failure()
        }

        val json = JSONObject()
            .put("app_package", pkg)
            .put("title", sanitized.title)
            .put("body", sanitized.body)
            .put("received_at", receivedAt)
            .put("capture_source", captureSource)
        if (externalRef.isNotBlank()) {
            json.put("external_ref", externalRef)
        }

        try {
            val resp = ApiClient.authorizedRequest(
                ctx = applicationContext,
                path = "/api/transactions/ingest-notification",
                method = "POST",
                jsonBody = json,
            )

            when {
                resp.isSuccessful -> {
                    val status = resp.json?.optString("status", "ok") ?: "ok"
                    val txn = resp.json?.optJSONObject("transaction")
                    val desc = txn?.optString("description")?.takeIf { it.isNotBlank() } ?: fallbackLabel
                    val amt = txn?.optString("amount")?.toDoubleOrNull() ?: fallbackAmt
                    val txnType = txn?.optString("transaction_type")?.takeIf { it.isNotBlank() } ?: fallbackType

                    Config.recordSyncStatus(applicationContext, true, "Notification $status (${resp.code})")
                    if (status == "created") {
                        Config.appendForwardLog(applicationContext, pkg, desc, amt, txnType, "created", true)
                    } else if (status == "ignored") {
                        Config.appendForwardLog(applicationContext, pkg, desc, amt, txnType, "ignored", true)
                    }
                    Result.success()
                }
                resp.code == 429 || resp.code >= 500 -> {
                    Config.recordSyncStatus(applicationContext, false, "Server busy (${resp.code}), retrying...")
                    if (runAttemptCount >= 3) {
                        Config.appendForwardLog(applicationContext, pkg, fallbackLabel, fallbackAmt, fallbackType, "Failed", false)
                    }
                    Result.retry()
                }
                resp.code == 401 -> {
                    Config.recordSyncStatus(applicationContext, false, "Session expired or device revoked (401)")
                    Config.appendForwardLog(applicationContext, pkg, fallbackLabel, fallbackAmt, fallbackType, "Failed", false)
                    Result.failure()
                }
                else -> {
                    Config.recordSyncStatus(applicationContext, false, "Rejected (${resp.code})")
                    Config.appendForwardLog(applicationContext, pkg, fallbackLabel, fallbackAmt, fallbackType, "Failed", false)
                    Result.failure()
                }
            }
        } catch (e: IOException) {
            Config.recordSyncStatus(applicationContext, false, "Network error (${e.javaClass.simpleName}), retrying...")
            if (runAttemptCount >= 3) {
                Config.appendForwardLog(applicationContext, pkg, fallbackLabel, fallbackAmt, fallbackType, "Failed", false)
            }
            Result.retry()
        }
    }
}
