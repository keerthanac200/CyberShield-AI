package com.cybershield.browser.data

import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.SocketTimeoutException
import java.net.URL
import java.net.URLEncoder
import java.net.UnknownHostException
import java.nio.charset.StandardCharsets
import java.util.UUID

/**
 * Typed outcome wrapper for persistent Reports API calls.
 */
sealed interface ReportsOutcome<out T> {
    data class Success<T>(val data: T) : ReportsOutcome<T>
    data class Offline(val message: String) : ReportsOutcome<Nothing>
    data class Timeout(val message: String) : ReportsOutcome<Nothing>
    data class NotFound(val message: String) : ReportsOutcome<Nothing>
    data class ServiceUnavailable(val message: String) : ReportsOutcome<Nothing>
    data class Error(val httpCode: Int?, val message: String) : ReportsOutcome<Nothing>
}

/**
 * Abstraction for the client-scoped CyberShield AI Reports API.
 */
interface ReportsApi {
    suspend fun listReports(
        analysisType: AnalysisType? = null,
        riskLevel: String? = null,
        page: Int = 1,
        pageSize: Int = 20,
    ): ReportsOutcome<ReportListPage>

    suspend fun getSummary(
        analysisType: AnalysisType? = null,
    ): ReportsOutcome<ReportSummary>

    suspend fun getReportDetail(
        reportId: String,
    ): ReportsOutcome<ReportDetail>

    suspend fun deleteReport(
        reportId: String,
    ): ReportsOutcome<ReportDeleteResult>

    suspend fun deleteAllReports(): ReportsOutcome<ReportBulkDeleteResult> =
        ReportsOutcome.Error(httpCode = null, message = "Bulk deletion is unavailable.")
}

/**
 * Native HTTPS client for `/api/v1/reports` endpoints using `HttpURLConnection`.
 *
 * - Authenticates via verified `Authorization: Bearer <access_token>` (never trusts `X-Client-Id`).
 * - Retries once on HTTP 401 after requesting a token refresh.
 * - Strictly enforces HTTPS base URLs and bounded response sizes.
 * - Disables redirects and avoids logging request/response payloads or tokens.
 */
class HttpReportsClient internal constructor(
    baseUrl: String,
    private val accessTokenProvider: (suspend (forceRefresh: Boolean) -> String?)? = null,
    private val connectTimeoutMs: Int = DEFAULT_CONNECT_TIMEOUT_MS,
    private val readTimeoutMs: Int = DEFAULT_READ_TIMEOUT_MS,
    private val accessTokenResultProvider: (suspend (forceRefresh: Boolean) -> AccessTokenResult)? = null,
    internal val httpExecutor: ReportsHttpExecutor = DefaultReportsHttpExecutor,
) : ReportsApi {

    constructor(
        baseUrl: String,
        accessTokenProvider: (suspend (forceRefresh: Boolean) -> String?)? = null,
        connectTimeoutMs: Int = DEFAULT_CONNECT_TIMEOUT_MS,
        readTimeoutMs: Int = DEFAULT_READ_TIMEOUT_MS,
        accessTokenResultProvider: (suspend (forceRefresh: Boolean) -> AccessTokenResult)? = null,
    ) : this(
        baseUrl = baseUrl,
        accessTokenProvider = accessTokenProvider,
        connectTimeoutMs = connectTimeoutMs,
        readTimeoutMs = readTimeoutMs,
        accessTokenResultProvider = accessTokenResultProvider,
        httpExecutor = DefaultReportsHttpExecutor,
    )

    private val normalizedBaseUrl = baseUrl.trim().trimEnd('/')

    override suspend fun listReports(
        analysisType: AnalysisType?,
        riskLevel: String?,
        page: Int,
        pageSize: Int,
    ): ReportsOutcome<ReportListPage> {
        val params = ArrayList<String>(4)
        if (analysisType != null) {
            params.add("analysis_type=${encode(analysisType.apiValue)}")
        }
        val normalizedRisk = riskLevel?.trim()?.lowercase()?.takeIf(String::isNotEmpty)
        if (normalizedRisk != null) {
            params.add("risk_level=${encode(normalizedRisk)}")
        }
        params.add("page=${page.coerceAtLeast(1)}")
        params.add("page_size=${pageSize.coerceIn(1, 100)}")
        val path = "/api/v1/reports?${params.joinToString("&")}"
        return executeJsonRequest(
            method = "GET",
            pathAndQuery = path,
            parser = ReportsJson::parseReportList,
        )
    }

    override suspend fun getSummary(
        analysisType: AnalysisType?,
    ): ReportsOutcome<ReportSummary> {
        val path = if (analysisType != null) {
            "/api/v1/reports/summary?analysis_type=${encode(analysisType.apiValue)}"
        } else {
            "/api/v1/reports/summary"
        }
        return executeJsonRequest(
            method = "GET",
            pathAndQuery = path,
            parser = ReportsJson::parseReportSummary,
        )
    }

    override suspend fun getReportDetail(
        reportId: String,
    ): ReportsOutcome<ReportDetail> {
        val canonicalId = canonicalizeUuid(reportId)
            ?: return ReportsOutcome.Error(httpCode = null, message = "Invalid report identifier.")
        return executeJsonRequest(
            method = "GET",
            pathAndQuery = "/api/v1/reports/$canonicalId",
            parser = ReportsJson::parseReportDetail,
        )
    }

    override suspend fun deleteReport(
        reportId: String,
    ): ReportsOutcome<ReportDeleteResult> {
        val canonicalId = canonicalizeUuid(reportId)
            ?: return ReportsOutcome.Error(httpCode = null, message = "Invalid report identifier.")
        return executeJsonRequest(
            method = "DELETE",
            pathAndQuery = "/api/v1/reports/$canonicalId",
            parser = ReportsJson::parseDeleteResult,
        )
    }

    override suspend fun deleteAllReports(): ReportsOutcome<ReportBulkDeleteResult> {
        return executeJsonRequest(
            method = "DELETE",
            pathAndQuery = "/api/v1/reports",
            parser = ReportsJson::parseBulkDeleteResult,
        )
    }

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

    private suspend fun <T> executeJsonRequest(
        method: String,
        pathAndQuery: String,
        parser: (String) -> T?,
        allowRefreshRetry: Boolean = true,
        overrideAccessToken: String? = null,
    ): ReportsOutcome<T> = withContext(Dispatchers.IO) {
        if (!normalizedBaseUrl.startsWith("https://")) {
            return@withContext ReportsOutcome.Error(
                httpCode = null,
                message = "Reports endpoint must use HTTPS.",
            )
        }

        val accessToken = if (overrideAccessToken != null) {
            overrideAccessToken
        } else {
            when (val tokenResult = resolveAccessToken(forceRefresh = false)) {
                is AccessTokenResult.Available -> tokenResult.token.trim().takeIf(String::isNotEmpty)
                    ?: return@withContext mapAccessTokenFailureToReportsOutcome(AccessTokenResult.Unauthorized())

                else -> return@withContext mapAccessTokenFailureToReportsOutcome(tokenResult)
            }
        }

        val response = try {
            httpExecutor.execute(
                url = "$normalizedBaseUrl$pathAndQuery",
                method = method,
                accessToken = accessToken,
                connectTimeoutMs = connectTimeoutMs,
                readTimeoutMs = readTimeoutMs,
            )
        } catch (_: SocketTimeoutException) {
            return@withContext ReportsOutcome.Timeout(
                "Reports request timed out. The server may be waking up—please retry.",
            )
        } catch (_: UnknownHostException) {
            return@withContext ReportsOutcome.Offline(
                "You appear to be offline. Connect to the internet to load saved reports.",
            )
        } catch (_: IOException) {
            return@withContext ReportsOutcome.Offline(
                "Unable to reach CyberShield reports service. Check your connection and retry.",
            )
        } catch (_: Exception) {
            return@withContext ReportsOutcome.Error(
                httpCode = null,
                message = "Unable to complete reports request right now.",
            )
        }

        when (val statusCode = response.statusCode) {
            HttpURLConnection.HTTP_OK -> {
                val body = response.body
                    ?: return@withContext ReportsOutcome.Error(
                        httpCode = statusCode,
                        message = "Received an unexpected response from the reports service.",
                    )
                val parsed = parser(body)
                    ?: return@withContext ReportsOutcome.Error(
                        httpCode = statusCode,
                        message = "Received an unexpected response from the reports service.",
                    )
                ReportsOutcome.Success(parsed)
            }

            HttpURLConnection.HTTP_UNAUTHORIZED -> {
                if (allowRefreshRetry) {
                    return@withContext when (val refreshed = resolveAccessToken(forceRefresh = true)) {
                        is AccessTokenResult.Available -> {
                            val newToken = refreshed.token.trim()
                            if (newToken.isEmpty()) {
                                mapAccessTokenFailureToReportsOutcome(AccessTokenResult.Unauthorized())
                            } else {
                                executeJsonRequest(
                                    method = method,
                                    pathAndQuery = pathAndQuery,
                                    parser = parser,
                                    allowRefreshRetry = false,
                                    overrideAccessToken = newToken,
                                )
                            }
                        }

                        else -> mapAccessTokenFailureToReportsOutcome(refreshed)
                    }
                }
                mapReportsHttpError(statusCode, response.retryAfterHeader)
            }

            else -> mapReportsHttpError(statusCode, response.retryAfterHeader)
        }
    }

    private fun encode(value: String): String = URLEncoder.encode(value, StandardCharsets.UTF_8.name())

    private fun canonicalizeUuid(value: String): String? {
        return try {
            UUID.fromString(value.trim()).toString()
        } catch (_: IllegalArgumentException) {
            null
        }
    }

    companion object {
        const val DEFAULT_CONNECT_TIMEOUT_MS = 15_000
        const val DEFAULT_READ_TIMEOUT_MS = 25_000
        internal const val MAX_RESPONSE_BYTES = 256 * 1024
    }
}

internal data class ReportsHttpResponse(
    val statusCode: Int,
    val body: String? = null,
    val retryAfterHeader: String? = null,
)

internal fun interface ReportsHttpExecutor {
    fun execute(
        url: String,
        method: String,
        accessToken: String,
        connectTimeoutMs: Int,
        readTimeoutMs: Int,
    ): ReportsHttpResponse
}

private object DefaultReportsHttpExecutor : ReportsHttpExecutor {
    override fun execute(
        url: String,
        method: String,
        accessToken: String,
        connectTimeoutMs: Int,
        readTimeoutMs: Int,
    ): ReportsHttpResponse {
        var connection: HttpURLConnection? = null
        try {
            connection = (URL(url).openConnection() as HttpURLConnection).apply {
                requestMethod = method
                doInput = true
                doOutput = false
                useCaches = false
                instanceFollowRedirects = false
                connectTimeout = connectTimeoutMs
                readTimeout = readTimeoutMs
                setRequestProperty("Accept", "application/json")
                setRequestProperty("Authorization", "Bearer $accessToken")
            }
            val statusCode = connection.responseCode
            val retryAfter = connection.getHeaderField("Retry-After")
            val body = if (statusCode == HttpURLConnection.HTTP_OK) {
                readBoundedUtf8(connection.inputStream, HttpReportsClient.MAX_RESPONSE_BYTES)
            } else {
                null
            }
            return ReportsHttpResponse(statusCode = statusCode, body = body, retryAfterHeader = retryAfter)
        } finally {
            connection?.disconnect()
        }
    }

    private fun readBoundedUtf8(stream: InputStream, maxBytes: Int): String {
        val output = ByteArrayOutputStream()
        val buffer = ByteArray(4096)
        var total = 0
        stream.use { input ->
            while (true) {
                val read = input.read(buffer)
                if (read == -1) break
                total += read
                if (total > maxBytes) {
                    throw IOException("Reports response exceeded maximum allowed size.")
                }
                output.write(buffer, 0, read)
            }
        }
        return output.toString(StandardCharsets.UTF_8.name())
    }
}

internal fun mapAccessTokenFailureToReportsOutcome(
    failure: AccessTokenResult,
    now: java.time.Instant = java.time.Instant.now(),
): ReportsOutcome<Nothing> = when (failure) {
    AccessTokenResult.Offline -> ReportsOutcome.Offline(
        "You appear to be offline. Connect to the internet to load saved reports.",
    )

    AccessTokenResult.Timeout -> ReportsOutcome.Timeout(
        "Authentication timed out. The server may be waking up—please retry.",
    )

    is AccessTokenResult.RateLimited -> ReportsOutcome.Error(
        httpCode = HttpErrorUtils.HTTP_TOO_MANY_REQUESTS,
        message = HttpErrorUtils.formatRateLimitMessage(
            serviceName = "CyberShield authentication service",
            retryAfterHeader = failure.retryAfterHeader,
            now = now,
        ),
    )

    is AccessTokenResult.ServiceUnavailable -> ReportsOutcome.ServiceUnavailable(
        "Authentication service is temporarily unavailable (HTTP 503). Please try again shortly.",
    )

    is AccessTokenResult.ServerError -> ReportsOutcome.Error(
        httpCode = failure.httpCode,
        message = HttpErrorUtils.formatCommonHttpErrorMessage(
            serviceName = "CyberShield authentication service",
            statusCode = failure.httpCode,
            now = now,
        ) ?: "CyberShield authentication service returned HTTP ${failure.httpCode}.",
    )

    AccessTokenResult.Forbidden -> ReportsOutcome.Error(
        httpCode = HttpErrorUtils.HTTP_FORBIDDEN,
        message = HttpErrorUtils.formatCommonHttpErrorMessage(
            serviceName = "CyberShield reports service",
            statusCode = HttpErrorUtils.HTTP_FORBIDDEN,
            now = now,
        ) ?: "Access to CyberShield reports service was denied (HTTP 403).",
    )

    is AccessTokenResult.Unauthorized -> ReportsOutcome.Error(
        httpCode = HttpErrorUtils.HTTP_UNAUTHORIZED,
        message = "Your session expired. Please retry to start a new session.",
    )

    AccessTokenResult.Unavailable -> ReportsOutcome.ServiceUnavailable(
        "Authentication service is temporarily unavailable. Please try again shortly.",
    )

    is AccessTokenResult.Available -> ReportsOutcome.Error(
        httpCode = null,
        message = "Unable to complete reports request right now.",
    )
}

internal fun mapReportsHttpError(
    statusCode: Int,
    retryAfterHeader: String?,
    now: java.time.Instant = java.time.Instant.now(),
): ReportsOutcome<Nothing> = when (statusCode) {
    HttpURLConnection.HTTP_NOT_FOUND -> ReportsOutcome.NotFound(
        "This report was not found or has already been deleted.",
    )

    HttpURLConnection.HTTP_UNAVAILABLE -> ReportsOutcome.ServiceUnavailable(
        HttpErrorUtils.formatCommonHttpErrorMessage(
            serviceName = "Report storage",
            statusCode = HttpURLConnection.HTTP_UNAVAILABLE,
            now = now,
        ) ?: "Report storage is temporarily unavailable. Please try again shortly.",
    )

    HttpErrorUtils.HTTP_UNAUTHORIZED -> ReportsOutcome.Error(
        httpCode = HttpErrorUtils.HTTP_UNAUTHORIZED,
        message = "Your session expired. Please retry to start a new session.",
    )

    HttpErrorUtils.HTTP_PAYLOAD_TOO_LARGE -> ReportsOutcome.Error(
        httpCode = HttpErrorUtils.HTTP_PAYLOAD_TOO_LARGE,
        message = "This request is too large for the reports service. Please narrow your request and try again.",
    )

    else -> ReportsOutcome.Error(
        httpCode = statusCode,
        message = HttpErrorUtils.formatCommonHttpErrorMessage(
            serviceName = "CyberShield reports service",
            statusCode = statusCode,
            retryAfterHeader = retryAfterHeader,
            now = now,
        ) ?: "Reports service returned HTTP $statusCode.",
    )
}
