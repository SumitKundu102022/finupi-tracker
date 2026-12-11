package com.findos.forwarder

import android.content.Context
import android.net.Uri
import org.json.JSONArray
import org.json.JSONObject
import java.security.MessageDigest
import java.text.NumberFormat
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale

data class ForwardLog(
    val timestampMs: Long,
    val appLabel: String,
    val isSms: Boolean,
    val displayTitle: String,
    val amount: Double?,       // positive numeric value if known
    val txnType: String,       // "CREDITED" | "DEBITED" | ""
    val status: String,        // "created" | "duplicate" | "ignored" | "Failed" | "Filtered"
    val ok: Boolean,
)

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
    private const val KEY_FORWARD_LOGS = "forward_logs"
    private const val KEY_TODAY_DATE = "today_date"
    private const val KEY_TODAY_COUNT = "today_count"
    private const val KEY_LAST_FWD_AT = "last_fwd_at"
    private const val KEY_LAST_FWD_APP = "last_fwd_app"
    private const val MAX_SEEN_HASHES = 60
    private const val MAX_FORWARD_LOGS = 50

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

    fun isSmsPackage(pkg: String): Boolean {
        val p = pkg.lowercase(Locale.ROOT)
        return "messag" in p || "mms" in p || "sms" in p || "truecaller" in p
    }

    fun appLabel(pkg: String): String {
        val p = pkg.lowercase(Locale.ROOT)
        return when {
            "nbu.paisa" in p || "googlepay" in p || "gpay" in p -> "GPay"
            "superpay" in p || "money.super.payments" in p -> "SuperPay"
            "phonepe" in p -> "PhonePe"
            "paytm" in p -> "Paytm"
            "npci" in p || "bhim" in p -> "BHIM"
            "dreamplug" in p -> "CRED"
            "amazon" in p -> "Amazon Pay"
            "mobikwik" in p -> "MobiKwik"
            "freecharge" in p -> "Freecharge"
            "jupiter" in p -> "Jupiter"
            "epifi" in p -> "Fi"
            "indwin" in p -> "Slice"
            "naviapp" in p -> "Navi"
            "fampay" in p -> "FamPay"
            "hdfc" in p || "payzapp" in p -> "HDFC"
            "icici" in p -> "ICICI"
            "sbi" in p -> "SBI"
            "axis" in p -> "Axis"
            "kotak" in p -> "Kotak"
            "idfc" in p -> "IDFC"
            isSmsPackage(p) -> "Bank SMS"
            else -> pkg.ifBlank { "Unknown" }
        }
    }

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

    fun disconnect(ctx: Context) {
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
            .putString(KEY_URL, "")
            .remove(KEY_DEVICE_KEY)
            .remove(KEY_SYNC_TEXT)
            .apply()
    }

    fun url(ctx: Context): String {
        val prefs = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        if (prefs.contains(KEY_URL)) {
            return prefs.getString(KEY_URL, "").orEmpty().trim().trimEnd('/')
        }
        val buildDefault = BuildConfig.DEFAULT_SERVER_URL.trim().trimEnd('/')
        return if (buildDefault == "https://your-findos-api.onrender.com") "" else buildDefault
    }

    fun key(ctx: Context): String =
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .getString(KEY_DEVICE_KEY, "")
            .orEmpty()
            .trim()

    fun isConfigured(ctx: Context): Boolean {
        val u = url(ctx)
        val k = key(ctx)
        return (u.startsWith("https://") || u.startsWith("http://")) && k.startsWith("upik_")
    }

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

    /** Records an OTP/PIN blocked on-device without storing any sensitive message digits or text. */
    fun appendFilteredOtpLog(ctx: Context, appPackage: String) {
        appendForwardEntry(
            ctx = ctx,
            appPackage = appPackage,
            displayTitle = "OTP message",
            amount = null,
            txnType = "",
            status = "Filtered",
            ok = false,
            countTowardsToday = false,
        )
    }

    fun appendForwardLog(
        ctx: Context,
        appPackage: String,
        displayTitle: String,
        amount: Double?,
        txnType: String,
        status: String,
        ok: Boolean,
    ) {
        appendForwardEntry(
            ctx = ctx,
            appPackage = appPackage,
            displayTitle = displayTitle,
            amount = amount,
            txnType = txnType,
            status = status,
            ok = ok,
            countTowardsToday = ok && status != "ignored",
        )
    }

    @Synchronized
    private fun appendForwardEntry(
        ctx: Context,
        appPackage: String,
        displayTitle: String,
        amount: Double?,
        txnType: String,
        status: String,
        ok: Boolean,
        countTowardsToday: Boolean,
    ) {
        val now = System.currentTimeMillis()
        val label = appLabel(appPackage)
        val isSms = isSmsPackage(appPackage)
        val prefs = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val todayStr = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date(now))
        val prevDate = prefs.getString(KEY_TODAY_DATE, "")
        val prevCount = if (prevDate == todayStr) prefs.getInt(KEY_TODAY_COUNT, 0) else 0

        val arr = runCatching { JSONArray(prefs.getString(KEY_FORWARD_LOGS, "[]")) }.getOrDefault(JSONArray())
        val updated = JSONArray()
        val obj = JSONObject()
            .put("ts", now)
            .put("app", label)
            .put("sms", isSms)
            .put("title", displayTitle.take(100))
            .put("type", txnType)
            .put("status", status)
            .put("ok", ok)
        if (amount != null && amount > 0) obj.put("amount", amount)
        updated.put(obj)

        for (i in 0 until minOf(arr.length(), MAX_FORWARD_LOGS - 1)) {
            updated.put(arr.get(i))
        }

        val ed = prefs.edit()
            .putString(KEY_FORWARD_LOGS, updated.toString())
            .putString(KEY_TODAY_DATE, todayStr)
            .putInt(KEY_TODAY_COUNT, if (countTowardsToday) prevCount + 1 else prevCount)

        if (countTowardsToday) {
            ed.putLong(KEY_LAST_FWD_AT, now)
                .putString(KEY_LAST_FWD_APP, label)
        }
        ed.apply()
    }

    fun todayForwardCount(ctx: Context): Int {
        val prefs = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val todayStr = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date())
        return if (prefs.getString(KEY_TODAY_DATE, "") == todayStr) prefs.getInt(KEY_TODAY_COUNT, 0) else 0
    }

    fun lastForwardedSummary(ctx: Context): Pair<String, String> {
        val prefs = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val ts = prefs.getLong(KEY_LAST_FWD_AT, 0L)
        if (ts <= 0L) return "—" to "Nothing yet"
        val diffMin = ((System.currentTimeMillis() - ts) / 60_000L).coerceAtLeast(0L)
        val rel = when {
            diffMin < 1 -> "Just now"
            diffMin < 60 -> "${diffMin}m ago"
            diffMin < 1440 -> "${diffMin / 60}h ago"
            else -> "${diffMin / 1440}d ago"
        }
        val app = prefs.getString(KEY_LAST_FWD_APP, "Synced") ?: "Synced"
        return rel to app
    }

    fun forwardLogs(ctx: Context): List<ForwardLog> {
        val prefs = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val arr = runCatching { JSONArray(prefs.getString(KEY_FORWARD_LOGS, "[]")) }.getOrDefault(JSONArray())
        val out = mutableListOf<ForwardLog>()
        for (i in 0 until arr.length()) {
            val o = arr.optJSONObject(i) ?: continue
            val rawAmt = if (o.has("amount")) o.optDouble("amount", -1.0) else -1.0
            out.add(
                ForwardLog(
                    timestampMs = o.optLong("ts", 0L),
                    appLabel = o.optString("app", "Unknown"),
                    isSms = o.optBoolean("sms", false),
                    displayTitle = o.optString("title", "Notification"),
                    amount = if (rawAmt > 0) rawAmt else null,
                    txnType = o.optString("type", ""),
                    status = o.optString("status", "created"),
                    ok = o.optBoolean("ok", true),
                ),
            )
        }
        return out
    }

    fun clearForwardLogs(ctx: Context) {
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
            .remove(KEY_FORWARD_LOGS)
            .apply()
    }

    /** Formats ₹ amount in Indian numbering (e.g., ₹87,500.00). */
    fun formatInr(amount: Double): String {
        val nf = NumberFormat.getNumberInstance(Locale("en", "IN")).apply {
            minimumFractionDigits = 2
            maximumFractionDigits = 2
        }
        return "₹${nf.format(amount)}"
    }

    /** Formats relative date + 24h time like "Today, 11:43", "Yesterday, 17:40", "2 days ago, 14:45". */
    fun formatLogTimestamp(ts: Long): String {
        if (ts <= 0L) return ""
        val calNow = Calendar.getInstance()
        val calItem = Calendar.getInstance().apply { timeInMillis = ts }

        fun dayStart(c: Calendar): Long {
            val copy = c.clone() as Calendar
            copy.set(Calendar.HOUR_OF_DAY, 0)
            copy.set(Calendar.MINUTE, 0)
            copy.set(Calendar.SECOND, 0)
            copy.set(Calendar.MILLISECOND, 0)
            return copy.timeInMillis
        }

        val diffDays = ((dayStart(calNow) - dayStart(calItem)) / 86_400_000L).toInt()
        val dayLabel = when {
            diffDays <= 0 -> "Today"
            diffDays == 1 -> "Yesterday"
            else -> "$diffDays days ago"
        }
        val timePart = SimpleDateFormat("HH:mm", Locale.getDefault()).format(Date(ts))
        return "$dayLabel, $timePart"
    }

    /** Lightweight fallback amount & direction parser for Failed/Ignored previews. */
    fun extractPreviewAmountAndType(text: String): Pair<Double?, String> {
        val m = Regex("""(?:₹|\bRs\.?|\bINR)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)""", RegexOption.IGNORE_CASE)
            .find(text)
        val amt = m?.groupValues?.getOrNull(1)?.replace(",", "")?.toDoubleOrNull()
        val lower = text.lowercase(Locale.ROOT)
        val type = when {
            Regex("""\b(credited|received|paid\s+you|sent\s+you|deposited|refund)\b""").containsMatchIn(lower) -> "CREDITED"
            Regex("""\b(debited|paid|sent|spent|withdrawn|deducted|transferred)\b""").containsMatchIn(lower) -> "DEBITED"
            else -> ""
        }
        return amt to type
    }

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
