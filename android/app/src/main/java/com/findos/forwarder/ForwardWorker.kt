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
        if (base.isEmpty() || key.isEmpty()) {
            Config.recordSyncStatus(applicationContext, false, "Missing server URL or device key")
            return@withContext Result.failure()
        }

        val json = JSONObject()
            .put("app_package", inputData.getString("app_package").orEmpty())
            .put("title", inputData.getString("title").orEmpty())
            .put("body", inputData.getString("body").orEmpty())
            .put("received_at", inputData.getLong("received_at", System.currentTimeMillis()))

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
                    val status = runCatching { JSONObject(responseText).optString("status", "ok") }.getOrDefault("ok")
                    Config.recordSyncStatus(applicationContext, true, "Notification $status ($code)")
                    Result.success()
                }
                code == 429 || code >= 500 -> {
                    Config.recordSyncStatus(applicationContext, false, "Server busy ($code), retrying...")
                    Result.retry()
                }
                code == 401 -> {
                    Config.recordSyncStatus(applicationContext, false, "Device key invalid or revoked (401)")
                    Result.failure()
                }
                else -> {
                    Config.recordSyncStatus(applicationContext, false, "Rejected ($code)")
                    Result.failure()
                }
            }
        } catch (e: IOException) {
            Config.recordSyncStatus(applicationContext, false, "Network error (${e.javaClass.simpleName}), retrying...")
            Result.retry()
        } finally {
            conn?.disconnect()
        }
    }
}
