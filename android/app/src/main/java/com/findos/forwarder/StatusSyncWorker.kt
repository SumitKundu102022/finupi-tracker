package com.findos.forwarder

import android.content.Context
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/**
 * Fallback WorkManager job that retries active/paused sync status when connectivity returns.
 */
class StatusSyncWorker(
    appContext: Context,
    params: WorkerParameters,
) : CoroutineWorker(appContext, params) {

    override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
        val state = DeviceStatusReporter.desiredState(applicationContext) ?: return@withContext Result.success()
        val gen = DeviceStatusReporter.currentPairGeneration(applicationContext)

        when (DeviceStatusReporter.postCurrentStatus(applicationContext, state)) {
            StatusSendOutcome.OK -> {
                DeviceStatusReporter.recordSentSignatureIfSameGen(applicationContext, gen, state)
                Result.success()
            }
            StatusSendOutcome.UNAUTHORIZED -> Result.success()
            StatusSendOutcome.RETRY -> if (runAttemptCount < 6) Result.retry() else Result.failure()
        }
    }

    companion object {
        const val KEY_MODE = "mode"
        const val MODE_CURRENT = "current"
    }
}
