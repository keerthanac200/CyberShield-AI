package com.cybershield.browser.data

import android.content.Context
import android.content.SharedPreferences
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.net.HttpURLConnection
import java.net.SocketTimeoutException
import java.net.URL
import java.net.UnknownHostException
import java.nio.charset.StandardCharsets
import java.security.KeyStore
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * Encrypted credential bundle persisted strictly via Android Keystore AES-256-GCM.
 * Access tokens are NEVER stored here (kept in memory only).
 */
internal data class PersistedRefreshSession(
    val installationId: String,
    val refreshToken: String,
)

/**
 * Cipher abstraction so encryption/decryption behavior is JVM unit-testable.
 * Implementations MUST fail closed (never return plaintext on failure).
 */
internal interface SessionCipher {
    fun encrypt(plaintext: String): String
    fun decrypt(encoded: String): String?
}

/**
 * Key-value preference abstraction for JVM unit testing without Robolectric.
 */
internal interface EncryptedPrefStorage {
    fun getString(key: String): String?
    fun putStringsSync(values: Map<String, String>)
    fun clearSync()
}

/**
 * Store for encrypted installation refresh credentials.
 */
internal interface SessionCredentialStore {
    fun load(): PersistedRefreshSession?
    fun save(session: PersistedRefreshSession)
    fun clear()
}

/**
 * Android Keystore-backed AES-256-GCM cipher (API 26+, zero external dependencies).
 * Produces `<iv_base64>:<ciphertext_and_tag_base64>`. Fails closed on error.
 */
class KeystoreAesGcmCipher(
    private val keyAlias: String = DEFAULT_KEY_ALIAS,
) : SessionCipher {

    private fun getOrCreateKey(): SecretKey {
        val keyStore = KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }
        val existing = keyStore.getKey(keyAlias, null) as? SecretKey
        if (existing != null) return existing

        val generator = KeyGenerator.getInstance(
            KeyProperties.KEY_ALGORITHM_AES,
            ANDROID_KEYSTORE,
        )
        val spec = KeyGenParameterSpec.Builder(
            keyAlias,
            KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT,
        )
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .setRandomizedEncryptionRequired(true)
            .build()
        generator.init(spec)
        return generator.generateKey()
    }

    override fun encrypt(plaintext: String): String {
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.ENCRYPT_MODE, getOrCreateKey())
        val iv = cipher.iv
        val ciphertext = cipher.doFinal(plaintext.toByteArray(StandardCharsets.UTF_8))
        val encoder = Base64.getEncoder().withoutPadding()
        return "${encoder.encodeToString(iv)}:${encoder.encodeToString(ciphertext)}"
    }

    override fun decrypt(encoded: String): String? {
        return try {
            val parts = encoded.split(":", limit = 2)
            if (parts.size != 2) return null
            val decoder = Base64.getDecoder()
            val iv = decoder.decode(parts[0])
            val ciphertext = decoder.decode(parts[1])
            val cipher = Cipher.getInstance(TRANSFORMATION)
            cipher.init(Cipher.DECRYPT_MODE, getOrCreateKey(), GCMParameterSpec(GCM_TAG_BITS, iv))
            String(cipher.doFinal(ciphertext), StandardCharsets.UTF_8)
        } catch (_: Exception) {
            null
        }
    }

    companion object {
        const val DEFAULT_KEY_ALIAS = "cybershield_session_refresh_key"
        private const val ANDROID_KEYSTORE = "AndroidKeyStore"
        private const val TRANSFORMATION = "AES/GCM/NoPadding"
        private const val GCM_TAG_BITS = 128
    }
}

/**
 * Stores encrypted refresh tokens and installation IDs in a dedicated app-private
 * SharedPreferences file excluded from Android cloud backup & device transfer.
 * Throws if encryption fails rather than silently falling back to plaintext.
 */
internal class KeystoreEncryptedSessionStore(
    private val storage: EncryptedPrefStorage,
    private val cipher: SessionCipher,
) : SessionCredentialStore {

    override fun load(): PersistedRefreshSession? {
        val encId = storage.getString(KEY_INSTALLATION_ID) ?: return null
        val encRefresh = storage.getString(KEY_REFRESH_TOKEN) ?: return null
        val installationId = cipher.decrypt(encId)?.trim().orEmpty()
        val refreshToken = cipher.decrypt(encRefresh)?.trim().orEmpty()
        if (installationId.isEmpty() || refreshToken.isEmpty()) {
            clear()
            return null
        }
        return PersistedRefreshSession(installationId = installationId, refreshToken = refreshToken)
    }

    override fun save(session: PersistedRefreshSession) {
        val encId = cipher.encrypt(session.installationId)
        val encRefresh = cipher.encrypt(session.refreshToken)
        storage.putStringsSync(
            mapOf(
                KEY_INSTALLATION_ID to encId,
                KEY_REFRESH_TOKEN to encRefresh,
            ),
        )
    }

    override fun clear() {
        storage.clearSync()
    }

    companion object {
        const val PREFS_NAME = "cybershield_auth_secure"
        private const val KEY_INSTALLATION_ID = "enc_installation_id"
        private const val KEY_REFRESH_TOKEN = "enc_refresh_token"

        fun create(context: Context): KeystoreEncryptedSessionStore {
            val prefs: SharedPreferences = context.applicationContext.getSharedPreferences(
                PREFS_NAME,
                Context.MODE_PRIVATE,
            )
            return KeystoreEncryptedSessionStore(
                storage = object : EncryptedPrefStorage {
                    override fun getString(key: String): String? = prefs.getString(key, null)

                    override fun putStringsSync(values: Map<String, String>) {
                        val editor = prefs.edit()
                        values.forEach { (k, v) -> editor.putString(k, v) }
                        if (!editor.commit()) {
                            throw IOException("Failed to persist encrypted session credentials.")
                        }
                    }

                    override fun clearSync() {
                        prefs.edit().clear().commit()
                    }
                },
                cipher = KeystoreAesGcmCipher(),
            )
        }
    }
}

internal data class AuthTokenBundle(
    val installationId: String,
    val accessToken: String,
    val refreshToken: String,
    val expiresInSeconds: Long,
)

sealed interface AccessTokenResult {
    data class Available(val token: String) : AccessTokenResult
    data class Unauthorized(val isReuseDetected: Boolean = false) : AccessTokenResult
    data object Forbidden : AccessTokenResult
    data class RateLimited(val retryAfterHeader: String? = null) : AccessTokenResult
    data class ServiceUnavailable(val httpCode: Int? = null) : AccessTokenResult
    data class ServerError(val httpCode: Int) : AccessTokenResult
    data object Offline : AccessTokenResult
    data object Timeout : AccessTokenResult
    data object Unavailable : AccessTokenResult
}

internal sealed interface AuthHttpOutcome {
    data class Success(val bundle: AuthTokenBundle) : AuthHttpOutcome
    data class Unauthorized(val isReuseDetected: Boolean) : AuthHttpOutcome
    data object Forbidden : AuthHttpOutcome
    data class RateLimited(val retryAfterHeader: String? = null) : AuthHttpOutcome
    data class ServiceUnavailable(val httpCode: Int? = null) : AuthHttpOutcome
    data class ServerError(val httpCode: Int) : AuthHttpOutcome
    data object Offline : AuthHttpOutcome
    data object Timeout : AuthHttpOutcome
    data object Unavailable : AuthHttpOutcome
}

internal fun mapAuthHttpError(
    statusCode: Int,
    errorBody: String,
    retryAfterHeader: String?,
): AuthHttpOutcome = when (statusCode) {
    HttpErrorUtils.HTTP_UNAUTHORIZED -> AuthHttpOutcome.Unauthorized(
        isReuseDetected = errorBody.contains("reuse", ignoreCase = true),
    )

    HttpErrorUtils.HTTP_FORBIDDEN -> AuthHttpOutcome.Forbidden

    HttpErrorUtils.HTTP_TOO_MANY_REQUESTS -> AuthHttpOutcome.RateLimited(
        retryAfterHeader = retryAfterHeader,
    )

    HttpErrorUtils.HTTP_SERVICE_UNAVAILABLE -> AuthHttpOutcome.ServiceUnavailable(
        httpCode = HttpErrorUtils.HTTP_SERVICE_UNAVAILABLE,
    )

    in 500..599 -> AuthHttpOutcome.ServerError(httpCode = statusCode)

    else -> AuthHttpOutcome.Unavailable
}

internal fun AuthHttpOutcome.toAccessTokenFailure(): AccessTokenResult = when (this) {
    is AuthHttpOutcome.Success -> AccessTokenResult.Available(bundle.accessToken)
    is AuthHttpOutcome.Unauthorized -> AccessTokenResult.Unauthorized(isReuseDetected)
    AuthHttpOutcome.Forbidden -> AccessTokenResult.Forbidden
    is AuthHttpOutcome.RateLimited -> AccessTokenResult.RateLimited(retryAfterHeader)
    is AuthHttpOutcome.ServiceUnavailable -> AccessTokenResult.ServiceUnavailable(httpCode)
    is AuthHttpOutcome.ServerError -> AccessTokenResult.ServerError(httpCode)
    AuthHttpOutcome.Offline -> AccessTokenResult.Offline
    AuthHttpOutcome.Timeout -> AccessTokenResult.Timeout
    AuthHttpOutcome.Unavailable -> AccessTokenResult.Unavailable
}

internal interface AuthTransport {
    suspend fun createSession(): AuthHttpOutcome
    suspend fun refreshSession(refreshToken: String): AuthHttpOutcome
    suspend fun logout(accessToken: String?, refreshToken: String?): Boolean
}

/**
 * Native HTTPS client for `/api/v1/auth/session`, `/refresh`, and `/logout`.
 * Enforces HTTPS, disables redirects, never logs tokens or payloads.
 */
internal class HttpAuthTransport(
    baseUrl: String,
    private val connectTimeoutMs: Int = 15_000,
    private val readTimeoutMs: Int = 25_000,
) : AuthTransport {

    private val normalizedBaseUrl = baseUrl.trim().trimEnd('/')

    override suspend fun createSession(): AuthHttpOutcome = postJson("/api/v1/auth/session", "{}")

    override suspend fun refreshSession(refreshToken: String): AuthHttpOutcome {
        val body = JSONObject().put("refresh_token", refreshToken).toString()
        return postJson("/api/v1/auth/refresh", body)
    }

    override suspend fun logout(accessToken: String?, refreshToken: String?): Boolean = withContext(Dispatchers.IO) {
        if (!normalizedBaseUrl.startsWith("https://")) return@withContext false
        var conn: HttpURLConnection? = null
        try {
            val payload = JSONObject().apply {
                if (!refreshToken.isNullOrBlank()) put("refresh_token", refreshToken)
            }.toString().toByteArray(StandardCharsets.UTF_8)
            conn = (URL("$normalizedBaseUrl/api/v1/auth/logout").openConnection() as HttpURLConnection).apply {
                requestMethod = "POST"
                doOutput = true
                doInput = true
                useCaches = false
                instanceFollowRedirects = false
                connectTimeout = connectTimeoutMs
                readTimeout = readTimeoutMs
                setRequestProperty("Content-Type", "application/json; charset=UTF-8")
                setRequestProperty("Accept", "application/json")
                if (!accessToken.isNullOrBlank()) {
                    setRequestProperty("Authorization", "Bearer $accessToken")
                }
            }
            conn.setFixedLengthStreamingMode(payload.size)
            conn.outputStream.use { it.write(payload) }
            val code = conn.responseCode
            code in 200..299
        } catch (_: Exception) {
            // Best-effort server revocation; caller always clears local credentials.
            false
        } finally {
            conn?.disconnect()
        }
    }

    private suspend fun postJson(path: String, jsonBody: String): AuthHttpOutcome = withContext(Dispatchers.IO) {
        if (!normalizedBaseUrl.startsWith("https://")) return@withContext AuthHttpOutcome.Unavailable
        var conn: HttpURLConnection? = null
        try {
            val bytes = jsonBody.toByteArray(StandardCharsets.UTF_8)
            conn = (URL("$normalizedBaseUrl$path").openConnection() as HttpURLConnection).apply {
                requestMethod = "POST"
                doOutput = true
                doInput = true
                useCaches = false
                instanceFollowRedirects = false
                connectTimeout = connectTimeoutMs
                readTimeout = readTimeoutMs
                setRequestProperty("Content-Type", "application/json; charset=UTF-8")
                setRequestProperty("Accept", "application/json")
            }
            conn.setFixedLengthStreamingMode(bytes.size)
            conn.outputStream.use { it.write(bytes) }
            when (val code = conn.responseCode) {
                HttpURLConnection.HTTP_OK, HttpURLConnection.HTTP_CREATED -> {
                    val body = readBounded(conn.inputStream, MAX_RESPONSE_BYTES)
                    parseTokenBundle(body)?.let { AuthHttpOutcome.Success(it) }
                        ?: AuthHttpOutcome.Unavailable
                }
                else -> {
                    val errBody = if (code == HttpURLConnection.HTTP_UNAUTHORIZED) {
                        conn.errorStream?.let { runCatching { readBounded(it, 4096) }.getOrNull() }.orEmpty()
                    } else {
                        ""
                    }
                    mapAuthHttpError(
                        statusCode = code,
                        errorBody = errBody,
                        retryAfterHeader = conn.getHeaderField("Retry-After"),
                    )
                }
            }
        } catch (_: SocketTimeoutException) {
            AuthHttpOutcome.Timeout
        } catch (_: UnknownHostException) {
            AuthHttpOutcome.Offline
        } catch (_: IOException) {
            AuthHttpOutcome.Offline
        } catch (_: Exception) {
            AuthHttpOutcome.Unavailable
        } finally {
            conn?.disconnect()
        }
    }

    private fun parseTokenBundle(raw: String): AuthTokenBundle? {
        return try {
            val json = JSONObject(raw)
            val id = json.optString("installation_id").trim()
            val access = json.optString("access_token").trim()
            val refresh = json.optString("refresh_token").trim()
            val expiresIn = json.optLong("expires_in", 900L)
            if (id.isEmpty() || access.isEmpty() || refresh.isEmpty()) return null
            AuthTokenBundle(
                installationId = id,
                accessToken = access,
                refreshToken = refresh,
                expiresInSeconds = expiresIn.coerceAtLeast(60L),
            )
        } catch (_: Exception) {
            null
        }
    }

    private fun readBounded(stream: java.io.InputStream, maxBytes: Int): String {
        val out = ByteArrayOutputStream()
        val buf = ByteArray(4096)
        var total = 0
        stream.use { input ->
            while (true) {
                val n = input.read(buf)
                if (n == -1) break
                total += n
                if (total > maxBytes) throw IOException("Auth response too large.")
                out.write(buf, 0, n)
            }
        }
        return out.toString(StandardCharsets.UTF_8.name())
    }

    companion object {
        private const val MAX_RESPONSE_BYTES = 32 * 1024
    }
}

/**
 * Thread-safe, single-flight installation session manager.
 *
 * - Keeps access tokens strictly in memory.
 * - Persists ONLY Keystore-encrypted refresh tokens.
 * - Serializes refresh rotations with a Mutex so concurrent requests never race or trigger reuse.
 * - Clears local credentials immediately on reuse/revocation/logout.
 * - Never logs access tokens or refresh tokens.
 */
class InstallationAuthManager internal constructor(
    private val store: SessionCredentialStore,
    private val transport: AuthTransport,
    private val nowSeconds: () -> Long = { System.currentTimeMillis() / 1000L },
) {
    private val mutex = Mutex()

    @Volatile
    private var cachedAccessToken: String? = null

    @Volatile
    private var cachedExpiryEpochSeconds: Long = 0L

    /**
     * Returns a typed access-token outcome preserving offline, timeout, rate-limit,
     * forbidden, server-error, and unauthorized states so callers never misclassify
     * transient outages as HTTP 401.
     */
    suspend fun getAccessTokenResult(forceRefresh: Boolean = false): AccessTokenResult = mutex.withLock {
        val now = nowSeconds()
        val existing = cachedAccessToken
        if (!forceRefresh && existing != null && cachedExpiryEpochSeconds - EXPIRY_BUFFER_SECONDS > now) {
            return@withLock AccessTokenResult.Available(existing)
        }

        val persisted = try {
            store.load()
        } catch (ce: CancellationException) {
            throw ce
        } catch (_: Exception) {
            return@withLock AccessTokenResult.Unavailable
        }
        if (persisted != null) {
            return@withLock when (val outcome = transport.refreshSession(persisted.refreshToken)) {
                is AuthHttpOutcome.Success -> try {
                    AccessTokenResult.Available(applyBundle(outcome.bundle, now))
                } catch (ce: CancellationException) {
                    throw ce
                } catch (_: Exception) {
                    AccessTokenResult.Unavailable
                }
                is AuthHttpOutcome.Unauthorized -> {
                    clearInMemoryAndDisk()
                    AccessTokenResult.Unauthorized(isReuseDetected = outcome.isReuseDetected)
                }
                else -> outcome.toAccessTokenFailure()
            }
        }

        if (forceRefresh) return@withLock AccessTokenResult.Unauthorized()

        return@withLock when (val created = transport.createSession()) {
            is AuthHttpOutcome.Success -> try {
                AccessTokenResult.Available(applyBundle(created.bundle, now))
            } catch (ce: CancellationException) {
                throw ce
            } catch (_: Exception) {
                AccessTokenResult.Unavailable
            }
            else -> created.toAccessTokenFailure()
        }
    }

    /**
     * Returns a valid in-memory access token, refreshing or minting a session if needed.
     * Returns null when unavailable or when a refresh token was revoked/replayed (local store cleared).
     */
    suspend fun getAccessToken(forceRefresh: Boolean = false): String? =
        (getAccessTokenResult(forceRefresh) as? AccessTokenResult.Available)?.token

    /**
     * Revokes the remote session family (best-effort) and ALWAYS wipes local credentials.
     * Returns true when remote revocation succeeded (or no session existed), false otherwise.
     */
    suspend fun logout(): Boolean = mutex.withLock {
        val access = cachedAccessToken
        val refresh = runCatching { store.load()?.refreshToken }.getOrNull()
        var remoteRevoked = (access == null && refresh == null)
        try {
            if (access != null || refresh != null) {
                remoteRevoked = transport.logout(access, refresh)
            }
        } finally {
            clearInMemoryAndDisk()
        }
        remoteRevoked
    }

    private fun applyBundle(bundle: AuthTokenBundle, now: Long): String {
        store.save(
            PersistedRefreshSession(
                installationId = bundle.installationId,
                refreshToken = bundle.refreshToken,
            ),
        )
        cachedAccessToken = bundle.accessToken
        cachedExpiryEpochSeconds = now + bundle.expiresInSeconds
        return bundle.accessToken
    }

    private fun clearInMemoryAndDisk() {
        cachedAccessToken = null
        cachedExpiryEpochSeconds = 0L
        runCatching { store.clear() }
    }

    companion object {
        private const val EXPIRY_BUFFER_SECONDS = 30L

        fun create(context: Context, baseUrl: String): InstallationAuthManager =
            InstallationAuthManager(
                store = KeystoreEncryptedSessionStore.create(context),
                transport = HttpAuthTransport(baseUrl = baseUrl),
            )
    }
}
