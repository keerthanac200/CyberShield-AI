package com.cybershield.browser.data

import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.net.HttpURLConnection
import java.net.SocketTimeoutException
import java.net.URL
import java.net.UnknownHostException
import java.nio.charset.StandardCharsets

/**
 * Result wrapper for a remote URL scan attempt.
 */
sealed interface UrlScanOutcome {
    data class Success(val result: UrlScanResult) : UrlScanOutcome
    data class Failure(val reason: String) : UrlScanOutcome
}

/**
 * Abstraction for calling the CyberShield AI URL-scanning endpoint.
 */
fun interface UrlScannerApi {
    suspend fun scanUrl(url: String, includeAi: Boolean): UrlScanOutcome
}

internal data class ScannerHttpResponse(
    val statusCode: Int,
    val body: String? = null,
    val retryAfterHeader: String? = null,
)

internal fun interface ScannerHttpExecutor {
    fun execute(
        endpointUrl: String,
        payloadBytes: ByteArray,
        bearerToken: String?,
        connectTimeoutMs: Int,
        readTimeoutMs: Int,
    ): ScannerHttpResponse
}

/**
 * Native HTTPS client calling `POST /api/v1/analyze/url` using HttpURLConnection.
 *
 * - Uses Bearer authentication when configured and retries at most once on HTTP 401.
 * - Never falls back to legacy `X-Client-Id`.
 * - Zero third-party dependencies and zero embedded backend secrets.
 * - Strictly enforces HTTPS endpoint URLs and bounded response size.
 * - Never logs raw URLs, query parameters, or tokens.
 */
class HttpUrlScannerClient internal constructor(
    private val endpointUrl: String,
    @Suppress("UNUSED_PARAMETER")
    private val clientIdProvider: (() -> String)? = null,
    private val connectTimeoutMs: Int = DEFAULT_CONNECT_TIMEOUT_MS,
    private val readTimeoutMs: Int = DEFAULT_READ_TIMEOUT_MS,
    private val accessTokenProvider: (suspend (forceRefresh: Boolean) -> String?)? = null,
    private val accessTokenResultProvider: (suspend (forceRefresh: Boolean) -> AccessTokenResult)? = null,
    internal val httpExecutor: ScannerHttpExecutor = DefaultScannerHttpExecutor,
) : UrlScannerApi {

    constructor(
        endpointUrl: String,
        clientIdProvider: (() -> String)? = null,
        connectTimeoutMs: Int = DEFAULT_CONNECT_TIMEOUT_MS,
        readTimeoutMs: Int = DEFAULT_READ_TIMEOUT_MS,
        accessTokenProvider: (suspend (forceRefresh: Boolean) -> String?)? = null,
        accessTokenResultProvider: (suspend (forceRefresh: Boolean) -> AccessTokenResult)? = null,
    ) : this(
        endpointUrl = endpointUrl,
        clientIdProvider = clientIdProvider,
        connectTimeoutMs = connectTimeoutMs,
        readTimeoutMs = readTimeoutMs,
        accessTokenProvider = accessTokenProvider,
        accessTokenResultProvider = accessTokenResultProvider,
        httpExecutor = DefaultScannerHttpExecutor,
    )

    private val hasAuthProvider: Boolean
        get() = accessTokenResultProvider != null || accessTokenProvider != null

    override suspend fun scanUrl(url: String, includeAi: Boolean): UrlScanOutcome =
        executeScan(
            url = url,
            includeAi = includeAi,
            allowRefreshRetry = true,
            overrideBearerToken = null,
        )

    private suspend fun resolveAccessToken(forceRefresh: Boolean): AccessTokenResult {
        return try {
            accessTokenResultProvider?.let { return it(forceRefresh) }
            val legacyToken = accessTokenProvider?.invoke(forceRefresh)?.trim().orEmpty()
            if (legacyToken.isNotEmpty()) {
                AccessTokenResult.Available(legacyToken)
            } else {
                AccessTokenResult.Unauthorized()
            }
        } catch (ce: CancellationException) {
            throw ce
        } catch (_: Exception) {
            AccessTokenResult.Unavailable
        }
    }

    private suspend fun executeScan(
        url: String,
        includeAi: Boolean,
        allowRefreshRetry: Boolean,
        overrideBearerToken: String?,
    ): UrlScanOutcome = withContext(Dispatchers.IO) {
        if (!endpointUrl.startsWith("https://")) {
            return@withContext UrlScanOutcome.Failure("Scanner endpoint must use HTTPS.")
        }

        val bearerToken: String? = when {
            overrideBearerToken != null -> overrideBearerToken
            !hasAuthProvider -> null
            else -> when (val tokenResult = resolveAccessToken(forceRefresh = false)) {
                is AccessTokenResult.Available -> tokenResult.token.trim().takeIf(String::isNotEmpty)
                    ?: return@withContext UrlScanOutcome.Failure(
                        mapAccessTokenFailureToScannerMessage(AccessTokenResult.Unauthorized()),
                    )

                else -> return@withContext UrlScanOutcome.Failure(
                    mapAccessTokenFailureToScannerMessage(tokenResult),
                )
            }
        }

        val payloadBytes = UrlScanJson.buildRequestJson(url, includeAi)
            .toByteArray(StandardCharsets.UTF_8)

        val response = try {
            httpExecutor.execute(
                endpointUrl = endpointUrl,
                payloadBytes = payloadBytes,
                bearerToken = bearerToken,
                connectTimeoutMs = connectTimeoutMs,
                readTimeoutMs = readTimeoutMs,
            )
        } catch (_: SocketTimeoutException) {
            return@withContext UrlScanOutcome.Failure(
                "Security scan timed out. The scanner service may be starting up.",
            )
        } catch (_: UnknownHostException) {
            return@withContext UrlScanOutcome.Failure(
                "You appear to be offline. Connect to the internet to scan this link.",
            )
        } catch (_: IOException) {
            return@withContext UrlScanOutcome.Failure(
                "Unable to reach CyberShield security scanner. Check your internet connection.",
            )
        } catch (_: Exception) {
            return@withContext UrlScanOutcome.Failure("Security scan could not be completed.")
        }

        val statusCode = response.statusCode
        if (statusCode == HttpURLConnection.HTTP_UNAUTHORIZED &&
            bearerToken != null &&
            allowRefreshRetry
        ) {
            return@withContext when (val refreshed = resolveAccessToken(forceRefresh = true)) {
                is AccessTokenResult.Available -> {
                    val newToken = refreshed.token.trim()
                    if (newToken.isEmpty()) {
                        UrlScanOutcome.Failure(
                            mapAccessTokenFailureToScannerMessage(AccessTokenResult.Unauthorized()),
                        )
                    } else {
                        executeScan(
                            url = url,
                            includeAi = includeAi,
                            allowRefreshRetry = false,
                            overrideBearerToken = newToken,
                        )
                    }
                }

                else -> UrlScanOutcome.Failure(mapAccessTokenFailureToScannerMessage(refreshed))
            }
        }

        if (statusCode != HttpURLConnection.HTTP_OK) {
            return@withContext UrlScanOutcome.Failure(
                mapScannerHttpError(statusCode, response.retryAfterHeader),
            )
        }

        val body = response.body
            ?: return@withContext UrlScanOutcome.Failure(
                "CyberShield scanner returned an unexpected response format.",
            )
        val parsed = UrlScanJson.parseResponseJson(
            rawJson = body,
            fallbackSanitizedUrl = UrlScanJson.redactForDisplay(url),
        ) ?: return@withContext UrlScanOutcome.Failure(
            "CyberShield scanner returned an unexpected response format.",
        )

        UrlScanOutcome.Success(parsed)
    }

    companion object {
        const val HEADER_CLIENT_ID = "X-Client-Id"
        const val DEFAULT_CONNECT_TIMEOUT_MS = 15_000
        const val DEFAULT_READ_TIMEOUT_MS = 25_000
        internal const val MAX_RESPONSE_BYTES = 64 * 1024
    }
}

private object DefaultScannerHttpExecutor : ScannerHttpExecutor {
    override fun execute(
        endpointUrl: String,
        payloadBytes: ByteArray,
        bearerToken: String?,
        connectTimeoutMs: Int,
        readTimeoutMs: Int,
    ): ScannerHttpResponse {
        var connection: HttpURLConnection? = null
        try {
            connection = (URL(endpointUrl).openConnection() as HttpURLConnection).apply {
                requestMethod = "POST"
                doOutput = true
                doInput = true
                useCaches = false
                instanceFollowRedirects = false
                connectTimeout = connectTimeoutMs
                readTimeout = readTimeoutMs
                setRequestProperty("Content-Type", "application/json; charset=UTF-8")
                setRequestProperty("Accept", "application/json")
                if (!bearerToken.isNullOrBlank()) {
                    setRequestProperty("Authorization", "Bearer $bearerToken")
                }
            }

            connection.setFixedLengthStreamingMode(payloadBytes.size)
            connection.outputStream.use { out ->
                out.write(payloadBytes)
                out.flush()
            }

            val statusCode = connection.responseCode
            val retryAfter = connection.getHeaderField("Retry-After")
            val body = if (statusCode == HttpURLConnection.HTTP_OK) {
                readBoundedUtf8(connection.inputStream, HttpUrlScannerClient.MAX_RESPONSE_BYTES)
            } else {
                null
            }
            return ScannerHttpResponse(
                statusCode = statusCode,
                body = body,
                retryAfterHeader = retryAfter,
            )
        } finally {
            connection?.disconnect()
        }
    }

    private fun readBoundedUtf8(stream: java.io.InputStream, maxBytes: Int): String {
        val output = ByteArrayOutputStream()
        val buffer = ByteArray(4096)
        var total = 0
        stream.use { input ->
            while (true) {
                val read = input.read(buffer)
                if (read == -1) break
                total += read
                if (total > maxBytes) {
                    throw IOException("Scanner response exceeded maximum allowed size.")
                }
                output.write(buffer, 0, read)
            }
        }
        return output.toString(StandardCharsets.UTF_8.name())
    }
}

internal fun mapAccessTokenFailureToScannerMessage(
    failure: AccessTokenResult,
    now: java.time.Instant = java.time.Instant.now(),
): String = when (failure) {
    AccessTokenResult.Offline ->
        "You appear to be offline. Connect to the internet to scan this link."

    AccessTokenResult.Timeout ->
        "Authentication timed out before scanning this link. Please retry."

    is AccessTokenResult.RateLimited -> HttpErrorUtils.formatRateLimitMessage(
        serviceName = "CyberShield authentication service",
        retryAfterHeader = failure.retryAfterHeader,
        now = now,
    )

    is AccessTokenResult.ServiceUnavailable ->
        "CyberShield authentication service is temporarily unavailable (HTTP 503). Please try again shortly."

    is AccessTokenResult.ServerError -> HttpErrorUtils.formatCommonHttpErrorMessage(
        serviceName = "CyberShield authentication service",
        statusCode = failure.httpCode,
        now = now,
    ) ?: "CyberShield authentication service returned HTTP ${failure.httpCode}."

    AccessTokenResult.Forbidden -> HttpErrorUtils.formatCommonHttpErrorMessage(
        serviceName = "CyberShield scanner",
        statusCode = HttpErrorUtils.HTTP_FORBIDDEN,
        now = now,
    ) ?: "Access to CyberShield scanner was denied (HTTP 403)."

    is AccessTokenResult.Unauthorized ->
        "Your session expired and could not be refreshed before scanning this link. Please retry."

    AccessTokenResult.Unavailable ->
        "CyberShield authentication service is temporarily unavailable. Please try again shortly."

    is AccessTokenResult.Available ->
        "Security scan could not be completed."
}

internal fun mapScannerHttpError(
    statusCode: Int,
    retryAfterHeader: String?,
    now: java.time.Instant = java.time.Instant.now(),
): String = when (statusCode) {
    HttpErrorUtils.HTTP_PAYLOAD_TOO_LARGE ->
        "This URL is too long to scan. Please check the link and try a shorter address."

    else -> HttpErrorUtils.formatCommonHttpErrorMessage(
        serviceName = "CyberShield scanner",
        statusCode = statusCode,
        retryAfterHeader = retryAfterHeader,
        now = now,
    ) ?: "CyberShield scanner returned HTTP $statusCode."
}
