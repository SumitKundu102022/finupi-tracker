package com.findos.forwarder

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.asSharedFlow
import java.security.KeyStore
import java.util.UUID
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

object AuthSessionBus {
    private val _revokedEvents = MutableSharedFlow<String>(extraBufferCapacity = 4)
    val revokedEvents = _revokedEvents.asSharedFlow()

    fun emitRevoked(reason: String) {
        _revokedEvents.tryEmit(reason)
    }
}

/**
 * Hardware-backed Android Keystore (AES-256-GCM) credential & session vault.
 * Never persists raw access/refresh tokens, device keys, or URLs in plaintext SharedPreferences.
 */
object TokenManager {

    private const val KEYSTORE_PROVIDER = "AndroidKeyStore"
    private const val MASTER_KEY_ALIAS = "findos_master_aes_v1"
    private const val VAULT_PREFS = "findos_secure_vault"
    private const val LEGACY_PREFS = "findos_forwarder"

    private const val GCM_TAG_BITS = 128
    private const val IV_BYTES = 12

    private const val K_ACCESS = "v_access"
    private const val K_REFRESH = "v_refresh"
    private const val K_DEVICE_KEY = "v_device_key"
    private const val K_DEVICE_SESSION_ID = "v_device_session_id"
    private const val K_USER_ID = "v_user_id"
    private const val K_USER_EMAIL = "v_user_email"
    private const val K_USER_NAME = "v_user_name"
    private const val K_SERVER_URL = "v_server_url"
    private const val K_FRONTEND_URL = "v_frontend_url"
    private const val K_REMEMBERED_EMAIL = "v_remembered_email"
    private const val K_REMEMBER_ME = "v_remember_me"
    private const val K_DEVICE_ID = "v_device_id"
    private const val K_REVOKED_NOTICE = "v_revoked_notice"

    private fun vault(ctx: Context) =
        ctx.applicationContext.getSharedPreferences(VAULT_PREFS, Context.MODE_PRIVATE)

    @Synchronized
    private fun getOrCreateMasterKey(): SecretKey {
        val ks = KeyStore.getInstance(KEYSTORE_PROVIDER).apply { load(null) }
        val existing = ks.getKey(MASTER_KEY_ALIAS, null) as? SecretKey
        if (existing != null) return existing

        val gen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEYSTORE_PROVIDER)
        val spec = KeyGenParameterSpec.Builder(
            MASTER_KEY_ALIAS,
            KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT,
        )
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .build()
        gen.init(spec)
        return gen.generateKey()
    }

    private fun encryptString(plain: String): String {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, getOrCreateMasterKey())
        val iv = cipher.iv
        val ciphertext = cipher.doFinal(plain.toByteArray(Charsets.UTF_8))
        val combined = ByteArray(iv.size + ciphertext.size)
        System.arraycopy(iv, 0, combined, 0, iv.size)
        System.arraycopy(ciphertext, 0, combined, iv.size, ciphertext.size)
        return Base64.encodeToString(combined, Base64.NO_WRAP)
    }

    private fun decryptString(encoded: String): String? {
        return runCatching {
            val combined = Base64.decode(encoded, Base64.NO_WRAP)
            if (combined.size <= IV_BYTES) return null
            val iv = combined.copyOfRange(0, IV_BYTES)
            val ciphertext = combined.copyOfRange(IV_BYTES, combined.size)
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.DECRYPT_MODE, getOrCreateMasterKey(), GCMParameterSpec(GCM_TAG_BITS, iv))
            String(cipher.doFinal(ciphertext), Charsets.UTF_8)
        }.getOrNull()
    }

    @Synchronized
    private fun putSecret(ctx: Context, key: String, value: String?) {
        val edit = vault(ctx).edit()
        if (value.isNullOrEmpty()) {
            edit.remove(key)
        } else {
            edit.putString(key, encryptString(value))
        }
        edit.apply()
    }

    @Synchronized
    private fun getSecret(ctx: Context, key: String): String {
        migrateLegacyPlaintextIfNeeded(ctx)
        val raw = vault(ctx).getString(key, null) ?: return ""
        val decrypted = decryptString(raw)
        if (decrypted == null) {
            // Keystore entry invalidated (e.g. cloud backup restore onto new hardware): drop corrupt entry.
            vault(ctx).edit().remove(key).apply()
            return ""
        }
        return decrypted
    }

    @Synchronized
    private fun migrateLegacyPlaintextIfNeeded(ctx: Context) {
        val legacy = ctx.applicationContext.getSharedPreferences(LEGACY_PREFS, Context.MODE_PRIVATE)
        val hasLegacyUrl = legacy.contains("url")
        val hasLegacyKey = legacy.contains("key")
        if (!hasLegacyUrl && !hasLegacyKey) return

        val oldUrl = legacy.getString("url", "").orEmpty().trim().trimEnd('/')
        val oldKey = legacy.getString("key", "").orEmpty().trim()
        val edit = vault(ctx).edit()
        if (oldUrl.isNotEmpty() && !vault(ctx).contains(K_SERVER_URL)) {
            edit.putString(K_SERVER_URL, encryptString(oldUrl))
        }
        if (oldKey.startsWith("upik_") && !vault(ctx).contains(K_DEVICE_KEY)) {
            edit.putString(K_DEVICE_KEY, encryptString(oldKey))
        }
        edit.apply()

        legacy.edit()
            .remove("url")
            .remove("key")
            .apply()
    }

    @Synchronized
    fun deviceId(ctx: Context): String {
        val existing = getSecret(ctx, K_DEVICE_ID)
        if (existing.isNotBlank()) return existing
        val generated = UUID.randomUUID().toString()
        putSecret(ctx, K_DEVICE_ID, generated)
        return generated
    }

    fun defaultServerUrl(): String {
        val buildDefault = BuildConfig.DEFAULT_SERVER_URL.trim().trimEnd('/')
        return if (buildDefault == "https://your-findos-api.onrender.com") "" else buildDefault
    }

    fun serverUrl(ctx: Context): String {
        val stored = getSecret(ctx, K_SERVER_URL).trim().trimEnd('/')
        return if (stored.isNotEmpty()) stored else defaultServerUrl()
    }

    fun hasCustomServerUrl(ctx: Context): Boolean {
        val stored = getSecret(ctx, K_SERVER_URL).trim().trimEnd('/')
        val def = defaultServerUrl()
        return stored.isNotEmpty() && stored != def
    }

    fun saveServerUrl(ctx: Context, baseUrl: String) {
        val clean = baseUrl.trim().trimEnd('/')
        putSecret(ctx, K_SERVER_URL, clean)
    }

    fun frontendUrl(ctx: Context): String {
        val cached = getSecret(ctx, K_FRONTEND_URL).trim().trimEnd('/')
        if (cached.isNotEmpty()) return cached
        val api = serverUrl(ctx)
        return if (api.contains("finupi-tracker-backend.onrender.com")) {
            "https://finupi-tracker.vercel.app/"
        } else {
            api
        }
    }

    fun saveFrontendUrl(ctx: Context, url: String) {
        val clean = url.trim().trimEnd('/')
        if (clean.startsWith("https://") || clean.startsWith("http://")) {
            putSecret(ctx, K_FRONTEND_URL, clean)
        }
    }

    fun accessToken(ctx: Context): String = getSecret(ctx, K_ACCESS)
    fun refreshToken(ctx: Context): String = getSecret(ctx, K_REFRESH)
    fun deviceKey(ctx: Context): String = getSecret(ctx, K_DEVICE_KEY)
    fun deviceSessionId(ctx: Context): String = getSecret(ctx, K_DEVICE_SESSION_ID)
    fun userId(ctx: Context): String = getSecret(ctx, K_USER_ID)
    fun userEmail(ctx: Context): String = getSecret(ctx, K_USER_EMAIL)
    fun userName(ctx: Context): String = getSecret(ctx, K_USER_NAME)

    fun rememberedEmail(ctx: Context): String = getSecret(ctx, K_REMEMBERED_EMAIL)
    fun isRememberMeEnabled(ctx: Context): Boolean = vault(ctx).getBoolean(K_REMEMBER_ME, true)

    fun bestAuthCredential(ctx: Context): String {
        val jwt = accessToken(ctx)
        if (jwt.isNotBlank()) return jwt
        return deviceKey(ctx)
    }

    fun hasLinkedSession(ctx: Context): Boolean {
        val url = serverUrl(ctx)
        if (!url.startsWith("https://") && !url.startsWith("http://")) return false
        return accessToken(ctx).isNotBlank() ||
            refreshToken(ctx).isNotBlank() ||
            deviceKey(ctx).startsWith("upik_")
    }

    fun isAccountLinked(ctx: Context): Boolean =
        hasLinkedSession(ctx) && userEmail(ctx).isNotBlank()

    @Synchronized
    fun saveAccountSession(
        ctx: Context,
        serverUrl: String,
        accessToken: String,
        refreshToken: String,
        deviceKey: String,
        deviceSessionId: String,
        userId: String,
        userEmail: String,
        userName: String,
        rememberEmail: Boolean,
    ) {
        val cleanUrl = serverUrl.trim().trimEnd('/')
        putSecret(ctx, K_SERVER_URL, cleanUrl)
        putSecret(ctx, K_ACCESS, accessToken.trim())
        putSecret(ctx, K_REFRESH, refreshToken.trim())
        if (deviceKey.startsWith("upik_")) {
            putSecret(ctx, K_DEVICE_KEY, deviceKey.trim())
        }
        putSecret(ctx, K_DEVICE_SESSION_ID, deviceSessionId.trim())
        putSecret(ctx, K_USER_ID, userId.trim())
        putSecret(ctx, K_USER_EMAIL, userEmail.trim())
        putSecret(ctx, K_USER_NAME, userName.trim())
        putSecret(ctx, K_REVOKED_NOTICE, null)

        vault(ctx).edit().putBoolean(K_REMEMBER_ME, rememberEmail).apply()
        putSecret(ctx, K_REMEMBERED_EMAIL, if (rememberEmail) userEmail.trim() else null)

        ctx.applicationContext.getSharedPreferences(LEGACY_PREFS, Context.MODE_PRIVATE)
            .edit().remove("url").remove("key").apply()
    }

    @Synchronized
    fun updateTokens(
        ctx: Context,
        accessToken: String,
        refreshToken: String,
        userId: String? = null,
        userEmail: String? = null,
        userName: String? = null,
    ) {
        putSecret(ctx, K_ACCESS, accessToken.trim())
        putSecret(ctx, K_REFRESH, refreshToken.trim())
        if (!userId.isNullOrBlank()) putSecret(ctx, K_USER_ID, userId.trim())
        if (!userEmail.isNullOrBlank()) putSecret(ctx, K_USER_EMAIL, userEmail.trim())
        if (!userName.isNullOrBlank()) putSecret(ctx, K_USER_NAME, userName.trim())
    }

    @Synchronized
    fun savePairingKeySession(ctx: Context, serverUrl: String, deviceKey: String) {
        putSecret(ctx, K_SERVER_URL, serverUrl.trim().trimEnd('/'))
        putSecret(ctx, K_DEVICE_KEY, deviceKey.trim())
        putSecret(ctx, K_ACCESS, null)
        putSecret(ctx, K_REFRESH, null)
        putSecret(ctx, K_DEVICE_SESSION_ID, null)
        putSecret(ctx, K_USER_ID, null)
        putSecret(ctx, K_USER_EMAIL, null)
        putSecret(ctx, K_USER_NAME, null)
        putSecret(ctx, K_REVOKED_NOTICE, null)

        ctx.applicationContext.getSharedPreferences(LEGACY_PREFS, Context.MODE_PRIVATE)
            .edit().remove("url").remove("key").apply()
    }

    @Synchronized
    fun clearSession(ctx: Context, revokedNotice: String? = null) {
        putSecret(ctx, K_ACCESS, null)
        putSecret(ctx, K_REFRESH, null)
        putSecret(ctx, K_DEVICE_KEY, null)
        putSecret(ctx, K_DEVICE_SESSION_ID, null)
        putSecret(ctx, K_USER_ID, null)
        putSecret(ctx, K_USER_EMAIL, null)
        putSecret(ctx, K_USER_NAME, null)
        if (!revokedNotice.isNullOrBlank()) {
            putSecret(ctx, K_REVOKED_NOTICE, revokedNotice)
        } else {
            putSecret(ctx, K_REVOKED_NOTICE, null)
        }
        ctx.applicationContext.getSharedPreferences(LEGACY_PREFS, Context.MODE_PRIVATE)
            .edit().remove("url").remove("key").remove("last_sync_text").apply()
    }

    @Synchronized
    fun consumeRevokedNotice(ctx: Context): String? {
        val msg = getSecret(ctx, K_REVOKED_NOTICE).ifBlank { return null }
        putSecret(ctx, K_REVOKED_NOTICE, null)
        return msg
    }
}
