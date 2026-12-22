package com.findos.forwarder

import android.content.ComponentName
import android.content.Context
import android.provider.Settings
import androidx.core.app.NotificationManagerCompat
import androidx.work.Constraints
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.workDataOf
import org.json.JSONObject
import java.io.IOException
import java.security.MessageDigest
import java.util.concurrent.Executors

internal enum class StatusSendOutcome { OK, UNAUTHORIZED, RETRY }

/**
 * Reports notification permission (active/paused) and dashboard unlink/disconnect
 * transitions through ApiClient using hashed state signatures (never stores plaintext URLs/tokens).
 */
object DeviceStatusReporter {

    private const val SYNC_PREFS = "findos_status_sync"
    private const val KEY_PAIR_GEN = "pair_gen"
    private const val KEY_LAST_SIG_HASH = "last_sent_sig_hash"

    internal const val UNIQUE_CURRENT_WORK = "findos_sync_state"
    private val ioExecutor = Executors.newSingleThreadExecutor()

    private fun prefs(ctx: Context) =
        ctx.applicationContext.getSharedPreferences(SYNC_PREFS, Context.MODE_PRIVATE)

    private fun sigHash(url: String, cred: String, state: String): String {
        val digest = MessageDigest.getInstance("SHA-256")
            .digest("$url|$cred|$state".toByteArray(Charsets.UTF_8))
        return digest.joinToString("") { "%02x".format(it) }
    }

    @Synchronized
    fun markConfigChanged(ctx: Context) {
        val p = prefs(ctx)
        val nextGen = p.getLong(KEY_PAIR_GEN, 0L) + 1L
        p.edit()
            .putLong(KEY_PAIR_GEN, nextGen)
            .remove(KEY_LAST_SIG_HASH)
            .apply()
    }

    fun currentPairGeneration(ctx: Context): Long =
        prefs(ctx).getLong(KEY_PAIR_GEN, 0L)

    fun isNotificationGranted(ctx: Context): Boolean =
        NotificationManagerCompat.getEnabledListenerPackages(ctx.applicationContext)
            .contains(ctx.applicationContext.packageName)

    fun isAccessibilityGranted(ctx: Context): Boolean {
        val appCtx = ctx.applicationContext
        val enabled = Settings.Secure.getString(
            appCtx.contentResolver,
            Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES,
        ) ?: return false
        val expectedFlat = ComponentName(appCtx, PaymentConfirmationAccessibilityService::class.java).flattenToString()
        val expectedShort = ComponentName(appCtx, PaymentConfirmationAccessibilityService::class.java).flattenToShortString()
        return enabled.split(':').any { entry ->
            val trimmed = entry.trim()
            trimmed.equals(expectedFlat, ignoreCase = true) ||
                trimmed.equals(expectedShort, ignoreCase = true)
        }
    }

    fun isCaptureReady(ctx: Context): Boolean =
        isNotificationGranted(ctx) || isAccessibilityGranted(ctx)

    fun desiredState(ctx: Context): String? {
        val appCtx = ctx.applicationContext
        if (!TokenManager.hasLinkedSession(appCtx)) return null
        return if (isCaptureReady(appCtx)) "active" else "paused"
    }

    @Synchronized
    fun markPingReported(ctx: Context, baseUrl: String, key: String, state: String) {
        val hash = sigHash(baseUrl.trim().trimEnd('/'), key.trim(), state)
        prefs(ctx).edit().putString(KEY_LAST_SIG_HASH, hash).apply()
    }

    fun reportCurrentStateAsync(ctx: Context, force: Boolean = false) {
        val appCtx = ctx.applicationContext
        val state = desiredState(appCtx) ?: return
        val hash = sigHash(TokenManager.serverUrl(appCtx), TokenManager.bestAuthCredential(appCtx), state)
        if (!force && prefs(appCtx).getString(KEY_LAST_SIG_HASH, null) == hash) return

        val gen = currentPairGeneration(appCtx)
        ioExecutor.execute {
            val liveState = desiredState(appCtx) ?: return@execute
            if (currentPairGeneration(appCtx) != gen) return@execute
            val liveHash = sigHash(TokenManager.serverUrl(appCtx), TokenManager.bestAuthCredential(appCtx), liveState)
            if (!force && prefs(appCtx).getString(KEY_LAST_SIG_HASH, null) == liveHash) return@execute

            when (postCurrentStatus(appCtx, liveState)) {
                StatusSendOutcome.OK -> {
                    if (currentPairGeneration(appCtx) == gen) {
                        prefs(appCtx).edit().putString(KEY_LAST_SIG_HASH, liveHash).apply()
                    }
                }
                StatusSendOutcome.UNAUTHORIZED -> Unit
                StatusSendOutcome.RETRY -> enqueueCurrentStateRetry(appCtx)
            }
        }
    }

    fun handleListenerDisconnected(ctx: Context) {
        val appCtx = ctx.applicationContext
        if (!TokenManager.hasLinkedSession(appCtx)) return
        ioExecutor.execute {
            runCatching { Thread.sleep(200) }
            if (!TokenManager.hasLinkedSession(appCtx)) return@execute
            val state = desiredState(appCtx) ?: return@execute
            val hash = sigHash(TokenManager.serverUrl(appCtx), TokenManager.bestAuthCredential(appCtx), state)
            if (prefs(appCtx).getString(KEY_LAST_SIG_HASH, null) == hash) return@execute

            val gen = currentPairGeneration(appCtx)
            when (postCurrentStatus(appCtx, state)) {
                StatusSendOutcome.OK -> {
                    if (currentPairGeneration(appCtx) == gen) {
                        prefs(appCtx).edit().putString(KEY_LAST_SIG_HASH, hash).apply()
                    }
                }
                StatusSendOutcome.UNAUTHORIZED -> Unit
                StatusSendOutcome.RETRY -> enqueueCurrentStateRetry(appCtx)
            }
        }
    }

    fun reportUnlinkAsync(
        ctx: Context,
        prevUrl: String,
        prevAccess: String,
        prevRefresh: String,
        prevDeviceKey: String,
        deviceId: String,
    ) {
        ioExecutor.execute {
            ApiClient.mobileLogoutWithCaptured(
                baseUrl = prevUrl,
                accessToken = prevAccess,
                refreshToken = prevRefresh,
                deviceKey = prevDeviceKey,
                deviceId = deviceId,
            )
        }
    }

    internal fun recordSentSignatureIfSameGen(ctx: Context, expectedGen: Long, state: String) {
        synchronized(this) {
            if (currentPairGeneration(ctx) == expectedGen) {
                val hash = sigHash(TokenManager.serverUrl(ctx), TokenManager.bestAuthCredential(ctx), state)
                prefs(ctx).edit().putString(KEY_LAST_SIG_HASH, hash).apply()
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

    internal fun postCurrentStatus(ctx: Context, state: String): StatusSendOutcome {
        return try {
            val resp = ApiClient.authorizedRequest(
                ctx = ctx,
                path = "/api/transactions/device-status",
                method = "POST",
                jsonBody = JSONObject().put("state", state),
            )
            when {
                resp.isSuccessful -> StatusSendOutcome.OK
                resp.code == 400 || resp.code == 401 || resp.code == 403 -> StatusSendOutcome.UNAUTHORIZED
                else -> StatusSendOutcome.RETRY
            }
        } catch (_: IOException) {
            StatusSendOutcome.RETRY
        }
    }
}
