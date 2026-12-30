package com.cybershield.browser.data

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.net.HttpURLConnection
import java.net.SocketTimeoutException
import java.net.URL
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

/**
 * Native HTTPS client calling `POST /api/v1/analyze/url` using HttpURLConnection.
 *
 * - Zero third-party dependencies and zero embedded backend secrets.
 * - Strictly enforces HTTPS endpoint URLs and bounded response size.
 * - Never logs raw URLs or query parameters.
 */
class HttpUrlScannerClient(
    private val endpointUrl: String,
    private val clientIdProvider: (() -> String)? = null,
    private val connectTimeoutMs: Int = DEFAULT_CONNECT_TIMEOUT_MS,
    private val readTimeoutMs: Int = DEFAULT_READ_TIMEOUT_MS,
) : UrlScannerApi {

    override suspend fun scanUrl(url: String, includeAi: Boolean): UrlScanOutcome =
        withContext(Dispatchers.IO) {
            if (!endpointUrl.startsWith("https://")) {
                return@withContext UrlScanOutcome.Failure("Scanner endpoint must use HTTPS.")
            }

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
                    val clientId = clientIdProvider?.invoke()?.trim().orEmpty()
                    if (clientId.isNotEmpty()) {
                        setRequestProperty(HEADER_CLIENT_ID, clientId)
                    }
                }

                val payloadBytes = UrlScanJson.buildRequestJson(url, includeAi)
                    .toByteArray(StandardCharsets.UTF_8)
                connection.setFixedLengthStreamingMode(payloadBytes.size)
                connection.outputStream.use { out ->
                    out.write(payloadBytes)
                    out.flush()
                }

                val statusCode = connection.responseCode
                if (statusCode != HttpURLConnection.HTTP_OK) {
                    return@withContext UrlScanOutcome.Failure(
                        mapScannerHttpError(statusCode, connection.getHeaderField("Retry-After")),
                    )
                }

                val body = readBoundedUtf8(connection.inputStream, MAX_RESPONSE_BYTES)
                val parsed = UrlScanJson.parseResponseJson(
                    rawJson = body,
                    fallbackSanitizedUrl = UrlScanJson.redactForDisplay(url),
                ) ?: return@withContext UrlScanOutcome.Failure(
                    "CyberShield scanner returned an unexpected response format."
                )

                UrlScanOutcome.Success(parsed)
            } catch (_: SocketTimeoutException) {
                UrlScanOutcome.Failure(
                    "Security scan timed out. The scanner service may be starting up."
                )
            } catch (_: IOException) {
                UrlScanOutcome.Failure(
                    "Unable to reach CyberShield security scanner. Check your internet connection."
                )
            } catch (_: Exception) {
                UrlScanOutcome.Failure("Security scan could not be completed.")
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

    companion object {
        const val HEADER_CLIENT_ID = "X-Client-Id"
        const val DEFAULT_CONNECT_TIMEOUT_MS = 15_000
        const val DEFAULT_READ_TIMEOUT_MS = 25_000
        private const val MAX_RESPONSE_BYTES = 64 * 1024
    }
}

internal fun mapScannerHttpError(
    statusCode: Int,
    retryAfterHeader: String?,
    now: java.time.Instant = java.time.Instant.now(),
): String = when (statusCode) {
    HttpErrorUtils.HTTP_TOO_MANY_REQUESTS -> HttpErrorUtils.formatRateLimitMessage(
        serviceName = "CyberShield scanner",
        retryAfterHeader = retryAfterHeader,
        now = now,
    )

    HttpErrorUtils.HTTP_PAYLOAD_TOO_LARGE ->
        "This URL is too long to scan. Please check the link and try a shorter address."

    else -> "CyberShield scanner returned HTTP $statusCode."
}
