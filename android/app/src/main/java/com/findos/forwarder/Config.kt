package com.findos.forwarder

import android.content.Context
import android.net.Uri
import org.json.JSONObject
import java.security.MessageDigest
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * Stores FinDos pairing config, decides which apps' notifications may leave the device,
 * and keeps lightweight sync diagnostics + notification dedup state.
 */
object Config {
    private const val PREFS = "findos_forwarder"
    private const val KEY_URL = "url"
    private const val KEY_DEVICE_KEY = "key"
    private const val KEY_SYNC_TEXT = "last_sync_text"
    private const val KEY_SEEN_HASHES = "seen_hashes"
    private const val MAX_SEEN_HASHES = 60

    // Major Indian UPI, banking, and OEM SMS apps where payment alerts arrive.
    private val ALLOWED_PACKAGES = setOf(
        // UPI & Payment Apps
        "com.google.android.apps.nbu.paisa.user", // Google Pay
        "com.phonepe.app",                         // PhonePe
        "com.phonepe.app.business",                // PhonePe Business
        "net.one97.paytm",                         // Paytm
        "com.paytm.merchants",                     // Paytm for Business
        "in.org.npci.upiapp",                      // BHIM
        "money.super.payments",                    // Super.money
        "com.dreamplug.androidapp",                // CRED
        "in.amazon.mShop.android.shopping",        // Amazon Pay
        "com.mobikwik_new",                        // MobiKwik
        "com.freecharge.android",                  // Freecharge
        "money.jupiter",                           // Jupiter
        "com.epifi.paisa",                         // Fi Money
        "indwin.c3.shareapp",                      // Slice
        "com.naviapp",                             // Navi
        "com.fampay.in",                           // FamPay
        "org.altruist.BajajExperia",               // Bajaj Finserv
        "com.samsung.android.spay",                // Samsung Pay / Wallet
        "com.myairtelapp",                         // Airtel Thanks
        "com.jio.myjio",                           // JioPay
        "com.tatadigital.tcp",                     // Tata Neu

        // Indian Bank Apps
        "com.snapwork.hdfc",                       // HDFC MobileBanking
        "com.hdfc.payzapp",                        // HDFC PayZapp
        "com.csam.icici.bank.imobile",             // ICICI iMobile Pay
        "com.sbi.lotusintouch",                    // SBI YONO
        "com.sbi.SBIFreedomPlus",                  // YONO Lite SBI
        "com.axis.mobile",                         // Axis Mobile
        "com.msf.kbank.mobile",                    // Kotak Mobile Banking
        "com.kotak811mobilebankingapp.instanext",  // Kotak 811
        "com.idfcfirstbank.optimus",               // IDFC FIRST Bank

        // SMS & Messaging Apps (where bank debit/credit SMS arrive)
        "com.google.android.apps.messaging",       // Google Messages
        "com.samsung.android.messaging",           // Samsung Messages
        "com.android.mms",                         // Stock AOSP / OEM SMS
        "com.oplus.mms",                           // OnePlus / Oppo / Realme SMS
        "com.coloros.mms",                         // ColorOS SMS
        "com.oneplus.mms",                         // OnePlus OxygenOS SMS
        "com.miui.mms",                            // Xiaomi / Redmi / POCO SMS
        "com.vivo.mms",                            // Vivo / iQOO SMS
        "com.microsoft.android.smsorganizer",      // Microsoft SMS Organizer
        "com.truecaller",                          // Truecaller SMS
    )

    fun isAllowed(pkg: String): Boolean =
        pkg in ALLOWED_PACKAGES || pkg.contains("superpay", ignoreCase = true)

    // Client-side privacy guard: OTPs and PINs never leave the phone.
    fun looksSensitive(text: String): Boolean =
        Regex(
            """\b(otp|one[- ]time\s+(?:password|pin)|verification\s+code|do\s+not\s+share|never\s+share|cvv)\b""",
            RegexOption.IGNORE_CASE,
        ).containsMatchIn(text)

    fun save(ctx: Context, baseUrl: String, deviceKey: String) {
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
            .putString(KEY_URL, baseUrl.trim().trimEnd('/'))
            .putString(KEY_DEVICE_KEY, deviceKey.trim())
            .apply()
    }

    fun url(ctx: Context): String {
        val saved = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .getString(KEY_URL, "")
            .orEmpty()
            .trim()
            .trimEnd('/')
        if (saved.isNotEmpty()) return saved
        return BuildConfig.DEFAULT_SERVER_URL.trim().trimEnd('/')
    }

    fun key(ctx: Context): String =
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .getString(KEY_DEVICE_KEY, "")
            .orEmpty()
            .trim()

    fun recordSyncStatus(ctx: Context, ok: Boolean, message: String) {
        val ts = SimpleDateFormat("dd MMM, HH:mm:ss", Locale.getDefault()).format(Date())
        val prefix = if (ok) "OK" else "Error"
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
            .putString(KEY_SYNC_TEXT, "$prefix ($ts): $message")
            .apply()
    }

    fun lastSyncStatus(ctx: Context): String =
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .getString(KEY_SYNC_TEXT, "No notifications forwarded yet.")
            ?: "No notifications forwarded yet."

    /**
     * Parses QR or deep-link pairing payloads:
     *   1) findos://pair?url=https://...&key=upik_...
     *   2) {"url":"https://...","key":"upik_..."}
     */
    fun parsePairingData(raw: String): Pair<String, String>? {
        val trimmed = raw.trim()
        if (trimmed.isEmpty()) return null

        if (trimmed.startsWith("findos://", ignoreCase = true)) {
            val uri = Uri.parse(trimmed)
            val url = uri.getQueryParameter("url")?.trim()?.trimEnd('/') ?: return null
            val key = uri.getQueryParameter("key")?.trim() ?: return null
            return if (isValidPair(url, key)) url to key else null
        }

        if (trimmed.startsWith("{")) {
            return try {
                val obj = JSONObject(trimmed)
                val url = obj.optString("url", "").trim().trimEnd('/')
                val key = obj.optString("key", "").trim()
                if (isValidPair(url, key)) url to key else null
            } catch (_: Exception) {
                null
            }
        }
        return null
    }

    private fun isValidPair(url: String, key: String): Boolean {
        val validUrl = url.startsWith("https://", ignoreCase = true) || url.startsWith("http://", ignoreCase = true)
        return validUrl && key.startsWith("upik_")
    }

    /** Prevents re-forwarding the exact same notification update or already-seen stacked SMS lines. */
    @Synchronized
    fun seenRecentlyOrMark(ctx: Context, fingerprint: String): Boolean {
        val hash = sha256Short(fingerprint)
        val prefs = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val existing = prefs.getString(KEY_SEEN_HASHES, "").orEmpty()
            .split(',')
            .filter { it.isNotEmpty() }
            .toMutableList()

        if (hash in existing) return true
        existing.add(hash)
        while (existing.size > MAX_SEEN_HASHES) {
            existing.removeAt(0)
        }
        prefs.edit().putString(KEY_SEEN_HASHES, existing.joinToString(",")).apply()
        return false
    }

    private fun sha256Short(input: String): String {
        val bytes = MessageDigest.getInstance("SHA-256").digest(input.toByteArray(Charsets.UTF_8))
        return bytes.take(12).joinToString("") { "%02x".format(it) }
    }
}
