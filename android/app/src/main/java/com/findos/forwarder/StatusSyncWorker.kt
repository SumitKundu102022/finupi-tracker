package com.findos.forwarder

import android.content.Context
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/**
 * Fallback background worker that retries device-status updates when connectivity returns.
 */
class StatusSyncWorker(
    appContext: Context,
    params: WorkerParameters,
) : CoroutineWorker(appContext, params) {

    override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
        val mode = inputData.getString(KEY_MODE) ?: MODE_CURRENT
        if (mode == MODE_DISCONNECT) {
            val url = inputData.getString(KEY_URL).orEmpty()
            val key = inputData.getString(KEY_KEY).orEmpty()
            val expectedGen = inputData.getLong(KEY_PAIR_GEN, -1L)
            if (DeviceStatusReporter.currentPairGeneration(applicationContext) != expectedGen) {
                return@withContext Result.success()
            }
            return@withContext when (DeviceStatusReporter.postStatus(url, key, "disconnected")) {
                StatusSendOutcome.OK, StatusSendOutcome.UNAUTHORIZED -> Result.success()
                StatusSendOutcome.RETRY -> if (runAttemptCount < 6) Result.retry() else Result.failure()
            }
        }

        val state = DeviceStatusReporter.desiredState(applicationContext) ?: return@withContext Result.success()
        val url = Config.url(applicationContext)
        val key = Config.key(applicationContext)
        val gen = DeviceStatusReporter.currentPairGeneration(applicationContext)

        when (DeviceStatusReporter.postStatus(url, key, state)) {
            StatusSendOutcome.OK -> {
                DeviceStatusReporter.clearLastSignatureIfSameGen(applicationContext, url, key, state, gen)
                Result.success()
            }
            StatusSendOutcome.UNAUTHORIZED -> Result.success()
            StatusSendOutcome.RETRY -> if (runAttemptCount < 6) Result.retry() else Result.failure()
        }
    }

    companion object {
        const val KEY_MODE = "mode"
        const val KEY_URL = "url"
        const val KEY_KEY = "key"
        const val KEY_PAIR_GEN = "pair_gen"
        const val MODE_CURRENT = "current"
        const val MODE_DISCONNECT = "disconnect"
    }
}
