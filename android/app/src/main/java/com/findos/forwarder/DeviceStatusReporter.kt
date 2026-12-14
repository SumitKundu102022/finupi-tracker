package com.findos.forwarder

import android.content.Context
import androidx.core.app.NotificationManagerCompat
import androidx.work.Constraints
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.workDataOf
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

internal enum class StatusSendOutcome { OK, UNAUTHORIZED, RETRY }

/**
 * Reports notification permission (active/paused) and dashboard disconnect
 * transitions to the backend so the FinDos web status pill stays accurate.
 */
object DeviceStatusReporter {

    private const val SYNC_PREFS = "findos_status_sync"
    private const val KEY_PAIR_GEN = "pair_gen"
    private const val KEY_LAST_SIG = "last_sent_sig"

    internal const val UNIQUE_CURRENT_WORK = "findos_sync_state"
    internal const val UNIQUE_DISCONNECT_WORK = "findos_disconnect_sync"

    private val ioExecutor = Executors.newSingleThreadExecutor()

    private fun prefs(ctx: Context) =
        ctx.applicationContext.getSharedPreferences(SYNC_PREFS, Context.MODE_PRIVATE)

    @Synchronized
    fun markConfigChanged(ctx: Context) {
        val p = prefs(ctx)
        val nextGen = p.getLong(KEY_PAIR_GEN, 0L) + 1L
        p.edit()
            .putLong(KEY_PAIR_GEN, nextGen)
            .remove(KEY_LAST_SIG)
            .apply()
    }

    fun currentPairGeneration(ctx: Context): Long =
        prefs(ctx).getLong(KEY_PAIR_GEN, 0L)

    fun isNotificationGranted(ctx: Context): Boolean =
        NotificationManagerCompat.getEnabledListenerPackages(ctx.applicationContext)
            .contains(ctx.applicationContext.packageName)

    fun desiredState(ctx: Context): String? {
        val appCtx = ctx.applicationContext
        if (!Config.isConfigured(appCtx)) return null
        return if (isNotificationGranted(appCtx)) "active" else "paused"
    }

    @Synchronized
    fun markPingReported(ctx: Context, baseUrl: String, key: String, state: String) {
        val cleanUrl = baseUrl.trim().trimEnd('/')
        val cleanKey = key.trim()
        prefs(ctx).edit()
            .putString(KEY_LAST_SIG, "$cleanUrl|$cleanKey|$state")
            .apply()
    }

    fun reportCurrentStateAsync(ctx: Context, force: Boolean = false) {
        val appCtx = ctx.applicationContext
        val state = desiredState(appCtx) ?: return
        val url = Config.url(appCtx)
        val key = Config.key(appCtx)
        val sig = "$url|$key|$state"

        if (!force && prefs(appCtx).getString(KEY_LAST_SIG, null) == sig) return

        val gen = currentPairGeneration(appCtx)
        ioExecutor.execute {
            val liveState = desiredState(appCtx) ?: return@execute
            if (currentPairGeneration(appCtx) != gen) return@execute
            val liveUrl = Config.url(appCtx)
            val liveKey = Config.key(appCtx)
            val liveSig = "$liveUrl|$liveKey|$liveState"
            if (!force && prefs(appCtx).getString(KEY_LAST_SIG, null) == liveSig) return@execute

            when (postStatus(liveUrl, liveKey, liveState)) {
                StatusSendOutcome.OK -> {
                    if (currentPairGeneration(appCtx) == gen) {
                        prefs(appCtx).edit().putString(KEY_LAST_SIG, liveSig).apply()
                    }
                }
                StatusSendOutcome.UNAUTHORIZED -> Unit
                StatusSendOutcome.RETRY -> enqueueCurrentStateRetry(appCtx)
            }
        }
    }

    fun handleListenerDisconnected(ctx: Context) {
        val appCtx = ctx.applicationContext
        if (!Config.isConfigured(appCtx)) return
        ioExecutor.execute {
            // Brief settle delay so temporary system rebinds keep enabled status, while real revocation shows !granted.
            runCatching { Thread.sleep(200) }
            if (!Config.isConfigured(appCtx)) return@execute
            val state = desiredState(appCtx) ?: return@execute
            val url = Config.url(appCtx)
            val key = Config.key(appCtx)
            val sig = "$url|$key|$state"
            if (prefs(appCtx).getString(KEY_LAST_SIG, null) == sig) return@execute

            val gen = currentPairGeneration(appCtx)
            when (postStatus(url, key, state)) {
                StatusSendOutcome.OK -> {
                    if (currentPairGeneration(appCtx) == gen) {
                        prefs(appCtx).edit().putString(KEY_LAST_SIG, sig).apply()
                    }
                }
                StatusSendOutcome.UNAUTHORIZED -> Unit
                StatusSendOutcome.RETRY -> enqueueCurrentStateRetry(appCtx)
            }
        }
    }

    fun reportDisconnectAsync(ctx: Context, prevUrl: String, prevKey: String, disconnectGen: Long) {
        val appCtx = ctx.applicationContext
        val cleanUrl = prevUrl.trim().trimEnd('/')
        val cleanKey = prevKey.trim()
        if ((!cleanUrl.startsWith("https://") && !cleanUrl.startsWith("http://")) ||
            !cleanKey.startsWith("upik_")
        ) {
            return
        }

        ioExecutor.execute {
            if (currentPairGeneration(appCtx) != disconnectGen) return@execute
            when (postStatus(cleanUrl, cleanKey, "disconnected")) {
                StatusSendOutcome.OK, StatusSendOutcome.UNAUTHORIZED -> Unit
                StatusSendOutcome.RETRY -> {
                    if (currentPairGeneration(appCtx) == disconnectGen) {
                        enqueueDisconnectRetry(appCtx, cleanUrl, cleanKey, disconnectGen)
                    }
                }
            }
        }
    }

    internal fun clearLastSignatureIfSameGen(ctx: Context, url: String, key: String, state: String, expectedGen: Long) {
        synchronized(this) {
            if (currentPairGeneration(ctx) == expectedGen) {
                prefs(ctx).edit().putString(KEY_LAST_SIG, "$url|$key|$state").apply()
            }
        }
    }

    private fun enqueueCurrentStateRetry(appCtx: Context) {
        val req = OneTimeWorkRequestBuilder<StatusSyncWorker>()
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
            .setInputData(workDataOf(StatusSyncWorker.KEY_MODE to StatusSyncWorker.MODE_CURRENT))
            .build()
        WorkManager.getInstance(appCtx).enqueueUniqueWork(
            UNIQUE_CURRENT_WORK,
            ExistingWorkPolicy.REPLACE,
            req,
        )
    }

    private fun enqueueDisconnectRetry(appCtx: Context, url: String, key: String, pairGen: Long) {
        val req = OneTimeWorkRequestBuilder<StatusSyncWorker>()
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
            .setInputData(
                workDataOf(
                    StatusSyncWorker.KEY_MODE to StatusSyncWorker.MODE_DISCONNECT,
                    StatusSyncWorker.KEY_URL to url,
                    StatusSyncWorker.KEY_KEY to key,
                    StatusSyncWorker.KEY_PAIR_GEN to pairGen,
                ),
            )
            .build()
        WorkManager.getInstance(appCtx).enqueueUniqueWork(
            UNIQUE_DISCONNECT_WORK,
            ExistingWorkPolicy.REPLACE,
            req,
        )
    }

    internal fun postStatus(baseUrl: String, key: String, state: String): StatusSendOutcome {
        val cleanUrl = baseUrl.trim().trimEnd('/')
        val cleanKey = key.trim()
        if ((!cleanUrl.startsWith("https://") && !cleanUrl.startsWith("http://")) ||
            !cleanKey.startsWith("upik_")
        ) {
            return StatusSendOutcome.UNAUTHORIZED
        }

        var conn: HttpURLConnection? = null
        return try {
            val payload = JSONObject().put("state", state).toString().toByteArray(Charsets.UTF_8)
            conn = (URL("$cleanUrl/api/transactions/device-status").openConnection() as HttpURLConnection).apply {
                requestMethod = "POST"
                connectTimeout = 45_000
                readTimeout = 45_000
                doOutput = true
                setRequestProperty("Content-Type", "application/json; charset=utf-8")
                setRequestProperty("Authorization", "Bearer $cleanKey")
            }
            conn.outputStream.use { it.write(payload) }
            when (conn.responseCode) {
                in 200..299 -> StatusSendOutcome.OK
                400, 401, 403 -> StatusSendOutcome.UNAUTHORIZED
                else -> StatusSendOutcome.RETRY
            }
        } catch (_: Exception) {
            StatusSendOutcome.RETRY
        } finally {
            conn?.disconnect()
        }
    }
}
