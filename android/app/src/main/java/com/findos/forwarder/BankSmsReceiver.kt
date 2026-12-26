package com.findos.forwarder

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.provider.Telephony

/**
 * Receives incoming SMS broadcasts when the user enables optional Missed SMS Backup.
 * Reassembles multipart SMS and filters strictly on-device via SmsInboxSync/TransactionParser.
 */
class BankSmsReceiver : BroadcastReceiver() {

    override fun onReceive(context: Context?, intent: Intent?) {
        if (context == null || intent == null) return
        if (intent.action != Telephony.Sms.Intents.SMS_RECEIVED_ACTION) return
        if (!Config.isConfigured(context)) return

        val parts = runCatching { Telephony.Sms.Intents.getMessagesFromIntent(intent) }.getOrNull()
        if (parts.isNullOrEmpty()) return

        val groupedBodies = linkedMapOf<String, StringBuilder>()
        val groupedTimestamps = linkedMapOf<String, Long>()
        for (sms in parts) {
            val sender = sms?.displayOriginatingAddress?.trim().orEmpty()
            val text = sms?.displayMessageBody.orEmpty()
            if (text.isEmpty()) continue
            val ts = sms?.timestampMillis?.takeIf { it > 0L } ?: System.currentTimeMillis()
            groupedBodies.getOrPut(sender) { StringBuilder() }.append(text)
            if (sender !in groupedTimestamps) groupedTimestamps[sender] = ts
        }

        for ((sender, bodyBuilder) in groupedBodies) {
            val ts = groupedTimestamps[sender] ?: System.currentTimeMillis()
            SmsInboxSync.enqueueSmsTransaction(context, sender, bodyBuilder.toString(), ts)
        }
    }
}
