package com.findos.forwarder

import android.content.Context
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

/**
 * Posts one captured notification to the FinDos backend.
 * WorkManager retries with exponential backoff when offline, on 429, or on 5xx / Render cold starts.
 */
class ForwardWorker(ctx: Context, params: WorkerParameters) : CoroutineWorker(ctx, params) {

    override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
        val base = Config.url(applicationContext)
        val key = Config.key(applicationContext)
        val pkg = inputData.getString("app_package").orEmpty()
        val rawTitle = inputData.getString("title").orEmpty()
        val rawBody = inputData.getString("body").orEmpty()
        val receivedAt = inputData.getLong("received_at", System.currentTimeMillis())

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

        if (base.isEmpty() || key.isEmpty()) {
            Config.recordSyncStatus(applicationContext, false, "Missing server URL or device key")
            Config.appendForwardLog(applicationContext, pkg, fallbackLabel, fallbackAmt, fallbackType, "Failed", false)
            return@withContext Result.failure()
        }

        val json = JSONObject()
            .put("app_package", pkg)
            .put("title", sanitized.title)
            .put("body", sanitized.body)
            .put("received_at", receivedAt)

        var conn: HttpURLConnection? = null
        try {
            conn = (URL("$base/api/transactions/ingest-notification").openConnection() as HttpURLConnection).apply {
                requestMethod = "POST"
                connectTimeout = 45_000 // Allows Render free-tier cold starts to wake up
                readTimeout = 45_000
                doOutput = true
                setRequestProperty("Content-Type", "application/json; charset=utf-8")
                setRequestProperty("Authorization", "Bearer $key")
            }
            conn.outputStream.use { it.write(json.toString().toByteArray(Charsets.UTF_8)) }
            val code = conn.responseCode
            val responseText = runCatching {
                val stream = if (code in 200..299) conn.inputStream else conn.errorStream
                stream?.bufferedReader()?.use { it.readText() }.orEmpty()
            }.getOrDefault("")

            when {
                code in 200..299 -> {
                    val resJson = runCatching { JSONObject(responseText) }.getOrNull()
                    val status = resJson?.optString("status", "ok") ?: "ok"
                    val txn = resJson?.optJSONObject("transaction")
                    val desc = txn?.optString("description")?.takeIf { it.isNotBlank() } ?: fallbackLabel
                    val amt = txn?.optString("amount")?.toDoubleOrNull() ?: fallbackAmt
                    val txnType = txn?.optString("transaction_type")?.takeIf { it.isNotBlank() } ?: fallbackType

                    Config.recordSyncStatus(applicationContext, true, "Notification $status ($code)")
                    if (status == "created") {
                        Config.appendForwardLog(applicationContext, pkg, desc, amt, txnType, "created", true)
                    } else if (status == "ignored") {
                        Config.appendForwardLog(applicationContext, pkg, desc, amt, txnType, "ignored", true)
                    }
                    Result.success()
                }
                code == 429 || code >= 500 -> {
                    Config.recordSyncStatus(applicationContext, false, "Server busy ($code), retrying...")
                    if (runAttemptCount >= 3) {
                        Config.appendForwardLog(applicationContext, pkg, fallbackLabel, fallbackAmt, fallbackType, "Failed", false)
                    }
                    Result.retry()
                }
                code == 401 -> {
                    Config.recordSyncStatus(applicationContext, false, "Device key invalid or revoked (401)")
                    Config.appendForwardLog(applicationContext, pkg, fallbackLabel, fallbackAmt, fallbackType, "Failed", false)
                    Result.failure()
                }
                else -> {
                    Config.recordSyncStatus(applicationContext, false, "Rejected ($code)")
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
        } finally {
            conn?.disconnect()
        }
    }
}
