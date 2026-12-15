package com.findos.forwarder

import android.content.Context
import android.os.Build
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

data class ApiResponse(
    val code: Int,
    val body: String,
    val json: JSONObject?,
) {
    val isSuccessful: Boolean get() = code in 200..299
    fun errorMessage(fallback: String = "Request failed ($code)"): String =
        json?.optString("error")?.takeIf { it.isNotBlank() } ?: fallback
}

sealed class AuthResult {
    data class Success(val email: String, val name: String) : AuthResult()
    data class Failure(val message: String) : AuthResult()
}

/**
 * Shared HTTPS API client with Bearer token injection and single-flight 401 token refresh.
 * Clears encrypted session credentials automatically if a device is revoked server-side.
 */
object ApiClient {

    private const val TIMEOUT_MS = 45_000
    private val refreshLock = Any()

    fun deviceDisplayName(): String {
        val model = Build.MODEL?.trim().orEmpty()
        val brand = Build.MANUFACTURER?.trim().orEmpty()
        return when {
            model.isBlank() -> "Android Phone"
            brand.isBlank() || model.startsWith(brand, ignoreCase = true) -> model.take(60)
            else -> "$brand $model".replaceFirstChar { it.uppercase() }.take(60)
        }
    }

    fun fetchMeta(baseUrl: String): JSONObject? {
        val clean = baseUrl.trim().trimEnd('/')
        if (!clean.startsWith("https://") && !clean.startsWith("http://")) return null
        val resp = rawRequest("$clean/api/meta", "GET", null, null)
        return if (resp.isSuccessful) resp.json else null
    }

    fun refreshFrontendUrlBestEffort(ctx: Context, baseUrl: String) {
        val meta = runCatching { fetchMeta(baseUrl) }.getOrNull() ?: return
        val front = meta.optString("frontend_url", "").trim()
        if (front.isNotBlank()) {
            TokenManager.saveFrontendUrl(ctx, front)
        }
    }

    fun mobileLogin(
        ctx: Context,
        baseUrl: String,
        email: String,
        password: String,
        rememberEmail: Boolean,
        notificationsGranted: Boolean,
    ): AuthResult {
        val cleanUrl = baseUrl.trim().trimEnd('/')
        val payload = JSONObject()
            .put("email", email.trim())
            .put("password", password)
            .put("deviceId", TokenManager.deviceId(ctx))
            .put("deviceName", deviceDisplayName())
            .put("notificationsGranted", notificationsGranted)

        return try {
            val res = rawRequest("$cleanUrl/api/auth/mobile-login", "POST", payload.toString(), null)
            if (res.isSuccessful && res.json != null) {
                persistAuthPayload(ctx, cleanUrl, res.json, rememberEmail)
            } else {
                AuthResult.Failure(res.errorMessage("Invalid email or password"))
            }
        } catch (e: IOException) {
            AuthResult.Failure(safeNetworkMessage(cleanUrl, e))
        }
    }

    fun pairWithCode(
        ctx: Context,
        baseUrl: String,
        email: String,
        pairingCode: String,
        rememberEmail: Boolean,
        notificationsGranted: Boolean,
    ): AuthResult {
        val cleanUrl = baseUrl.trim().trimEnd('/')
        val payload = JSONObject()
            .put("email", email.trim())
            .put("pairingCode", pairingCode.trim())
            .put("deviceId", TokenManager.deviceId(ctx))
            .put("deviceName", deviceDisplayName())
            .put("notificationsGranted", notificationsGranted)

        return try {
            val res = rawRequest("$cleanUrl/api/auth/pair-device", "POST", payload.toString(), null)
            if (res.isSuccessful && res.json != null) {
                persistAuthPayload(ctx, cleanUrl, res.json, rememberEmail)
            } else {
                AuthResult.Failure(res.errorMessage("Invalid or expired pairing code"))
            }
        } catch (e: IOException) {
            AuthResult.Failure(safeNetworkMessage(cleanUrl, e))
        }
    }

    fun verifyAndSavePairingKey(
        ctx: Context,
        baseUrl: String,
        deviceKey: String,
        syncState: String,
    ): Pair<Boolean, String> {
        val cleanUrl = baseUrl.trim().trimEnd('/')
        val cleanKey = deviceKey.trim()
        return try {
            val res = rawRequest(
                "$cleanUrl/api/transactions/ping?state=$syncState",
                "GET",
                null,
                cleanKey,
                mapOf("X-Findos-Sync-State" to syncState),
            )
            when (res.code) {
                in 200..299 -> {
                    TokenManager.savePairingKeySession(ctx, cleanUrl, cleanKey)
                    DeviceStatusReporter.markConfigChanged(ctx)
                    DeviceStatusReporter.markPingReported(ctx, cleanUrl, cleanKey, syncState)
                    true to "Connected! Server reachable and device key verified."
                }
                401 -> false to "Server reachable, but device key is invalid or revoked (401)."
                else -> false to "Server responded with HTTP ${res.code}."
            }
        } catch (e: IOException) {
            false to safeNetworkMessage(cleanUrl, e)
        }
    }

    fun mobileLogoutBestEffort(ctx: Context) {
        mobileLogoutWithCaptured(
            baseUrl = TokenManager.serverUrl(ctx),
            accessToken = TokenManager.accessToken(ctx),
            refreshToken = TokenManager.refreshToken(ctx),
            deviceKey = TokenManager.deviceKey(ctx),
            deviceId = TokenManager.deviceId(ctx),
        )
    }

    private enum class RefreshOutcome { REFRESHED, UNAUTHORIZED, NETWORK_ERROR }

    /**
     * Executes an authenticated request using Bearer accessToken (or upik_ deviceKey when QR-paired).
     * On 401, attempts a single-flight refresh via /api/auth/mobile-refresh and retries once.
     * Clears local credentials and emits a revocation event only when server rejects refresh/auth permanently.
     */
    fun authorizedRequest(
        ctx: Context,
        path: String,
        method: String = "GET",
        jsonBody: JSONObject? = null,
        extraHeaders: Map<String, String> = emptyMap(),
    ): ApiResponse {
        val baseUrl = TokenManager.serverUrl(ctx)
        val cred = TokenManager.bestAuthCredential(ctx)
        if ((!baseUrl.startsWith("https://") && !baseUrl.startsWith("http://")) || cred.isBlank()) {
            return ApiResponse(401, """{"error":"Missing linked session"}""", null)
        }

        val fullUrl = "$baseUrl${if (path.startsWith("/")) path else "/$path"}"
        val bodyStr = jsonBody?.toString()
        val first = rawRequest(fullUrl, method, bodyStr, cred, extraHeaders)
        if (first.code != 401) return first

        if (TokenManager.refreshToken(ctx).isNotBlank()) {
            when (refreshSingleFlight(ctx, cred)) {
                RefreshOutcome.REFRESHED -> {
                    val nextCred = TokenManager.bestAuthCredential(ctx)
                    if (nextCred.isNotBlank()) {
                        val retried = rawRequest(fullUrl, method, bodyStr, nextCred, extraHeaders)
                        if (retried.code != 401) return retried
                    }
                }
                RefreshOutcome.NETWORK_ERROR -> {
                    throw IOException("Network unavailable while refreshing session")
                }
                RefreshOutcome.UNAUTHORIZED -> Unit
            }
        }

        val reason = "Session expired or this device was revoked on the website. Please sign in again."
        TokenManager.clearSession(ctx, reason)
        AuthSessionBus.emitRevoked(reason)
        return first
    }

    fun mobileLogoutWithCaptured(
        baseUrl: String,
        accessToken: String,
        refreshToken: String,
        deviceKey: String,
        deviceId: String,
    ) {
        if (!baseUrl.startsWith("https://") && !baseUrl.startsWith("http://")) return
        var activeToken = accessToken
        if (activeToken.isNotBlank()) {
            val body = JSONObject().put("deviceId", deviceId).toString()
            val first = runCatching { rawRequest("$baseUrl/api/auth/mobile-logout", "POST", body, activeToken) }.getOrNull()
            if (first?.code == 401 && refreshToken.isNotBlank()) {
                val ref = runCatching {
                    rawRequest(
                        "$baseUrl/api/auth/mobile-refresh",
                        "POST",
                        JSONObject().put("refreshToken", refreshToken).toString(),
                        null,
                    )
                }.getOrNull()
                val nextAccess = ref?.json?.optString("accessToken", "").orEmpty()
                if (ref?.isSuccessful == true && nextAccess.isNotBlank()) {
                    activeToken = nextAccess
                    runCatching { rawRequest("$baseUrl/api/auth/mobile-logout", "POST", body, activeToken) }
                    return
                }
            } else if (first?.isSuccessful == true) {
                return
            }
        }
        if (deviceKey.startsWith("upik_")) {
            val body = JSONObject().put("state", "disconnected").toString()
            runCatching { rawRequest("$baseUrl/api/transactions/device-status", "POST", body, deviceKey) }
        }
    }

    private fun refreshSingleFlight(ctx: Context, failedAccessToken: String): RefreshOutcome {
        synchronized(refreshLock) {
            val currentAccess = TokenManager.accessToken(ctx)
            if (currentAccess.isNotBlank() && currentAccess != failedAccessToken) {
                return RefreshOutcome.REFRESHED
            }
            val refresh = TokenManager.refreshToken(ctx)
            val baseUrl = TokenManager.serverUrl(ctx)
            if (refresh.isBlank() || (!baseUrl.startsWith("https://") && !baseUrl.startsWith("http://"))) {
                return RefreshOutcome.UNAUTHORIZED
            }

            return try {
                val res = rawRequest(
                    "$baseUrl/api/auth/mobile-refresh",
                    "POST",
                    JSONObject().put("refreshToken", refresh).toString(),
                    null,
                )
                if (res.isSuccessful && res.json != null) {
                    val nextAccess = res.json.optString("accessToken", "")
                    val nextRefresh = res.json.optString("refreshToken", "")
                    val userObj = res.json.optJSONObject("user")
                    if (nextAccess.isNotBlank() && nextRefresh.isNotBlank()) {
                        TokenManager.updateTokens(
                            ctx = ctx,
                            accessToken = nextAccess,
                            refreshToken = nextRefresh,
                            userId = userObj?.optString("id"),
                            userEmail = userObj?.optString("email"),
                            userName = userObj?.optString("name"),
                        )
                        RefreshOutcome.REFRESHED
                    } else {
                        RefreshOutcome.UNAUTHORIZED
                    }
                } else if (res.code == 401 || res.code == 403) {
                    RefreshOutcome.UNAUTHORIZED
                } else {
                    RefreshOutcome.NETWORK_ERROR
                }
            } catch (_: IOException) {
                RefreshOutcome.NETWORK_ERROR
            }
        }
    }

    private fun persistAuthPayload(
        ctx: Context,
        cleanUrl: String,
        json: JSONObject,
        rememberEmail: Boolean,
    ): AuthResult {
        val access = json.optString("accessToken", "")
        val refresh = json.optString("refreshToken", "")
        val deviceKey = json.optString("deviceKey", "")
        val userObj = json.optJSONObject("user")
        val devObj = json.optJSONObject("device")

        val uid = userObj?.optString("id", "").orEmpty()
        val uEmail = userObj?.optString("email", "").orEmpty()
        val uName = userObj?.optString("name", "").orEmpty()
        val devSessionId = devObj?.optString("id", "").orEmpty()

        if (access.isBlank() || refresh.isBlank() || uid.isBlank() || uEmail.isBlank()) {
            return AuthResult.Failure("Unexpected server response while linking device")
        }

        TokenManager.saveAccountSession(
            ctx = ctx,
            serverUrl = cleanUrl,
            accessToken = access,
            refreshToken = refresh,
            deviceKey = deviceKey,
            deviceSessionId = devSessionId,
            userId = uid,
            userEmail = uEmail,
            userName = uName,
            rememberEmail = rememberEmail,
        )
        DeviceStatusReporter.markConfigChanged(ctx)
        refreshFrontendUrlBestEffort(ctx, cleanUrl)
        return AuthResult.Success(email = uEmail, name = uName)
    }

    private fun rawRequest(
        fullUrl: String,
        method: String,
        body: String?,
        bearerToken: String?,
        extraHeaders: Map<String, String> = emptyMap(),
    ): ApiResponse {
        var conn: HttpURLConnection? = null
        return try {
            conn = (URL(fullUrl).openConnection() as HttpURLConnection).apply {
                requestMethod = method
                connectTimeout = TIMEOUT_MS
                readTimeout = TIMEOUT_MS
                if (!bearerToken.isNullOrBlank()) {
                    setRequestProperty("Authorization", "Bearer $bearerToken")
                }
                for ((k, v) in extraHeaders) {
                    setRequestProperty(k, v)
                }
                if (body != null) {
                    doOutput = true
                    setRequestProperty("Content-Type", "application/json; charset=utf-8")
                }
            }
            if (body != null) {
                conn.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
            }
            val code = conn.responseCode
            val text = runCatching {
                val stream = if (code in 200..299) conn.inputStream else conn.errorStream
                stream?.bufferedReader()?.use { it.readText() }.orEmpty()
            }.getOrDefault("")
            val parsedJson = runCatching { if (text.isNotBlank()) JSONObject(text) else null }.getOrNull()
            ApiResponse(code, text, parsedJson)
        } finally {
            conn?.disconnect()
        }
    }

    fun safeNetworkMessage(baseUrl: String, e: Exception): String {
        val host = runCatching { URL(baseUrl).host }.getOrNull().orEmpty()
        val raw = e.message ?: e.javaClass.simpleName
        val sanitized = if (host.isNotBlank()) raw.replace(host, "server", ignoreCase = true) else raw
        return "Connection failed: $sanitized"
    }
}
