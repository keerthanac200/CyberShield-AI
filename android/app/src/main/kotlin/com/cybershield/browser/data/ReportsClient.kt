package com.cybershield.browser.data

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
 * - Sends the installation's persistent `X-Client-Id` UUID on every request.
 * - Strictly enforces HTTPS base URLs and bounded response sizes.
 * - Disables redirects and avoids logging request/response payloads.
 */
class HttpReportsClient(
    baseUrl: String,
    private val clientIdProvider: () -> String,
    private val connectTimeoutMs: Int = DEFAULT_CONNECT_TIMEOUT_MS,
    private val readTimeoutMs: Int = DEFAULT_READ_TIMEOUT_MS,
) : ReportsApi {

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

    private suspend fun <T> executeJsonRequest(
        method: String,
        pathAndQuery: String,
        parser: (String) -> T?,
    ): ReportsOutcome<T> = withContext(Dispatchers.IO) {
        if (!normalizedBaseUrl.startsWith("https://")) {
            return@withContext ReportsOutcome.Error(
                httpCode = null,
                message = "Reports endpoint must use HTTPS.",
            )
        }

        val clientId = clientIdProvider().trim()
        if (canonicalizeUuid(clientId) == null) {
            return@withContext ReportsOutcome.Error(
                httpCode = null,
                message = "Invalid client identifier.",
            )
        }

        var connection: HttpURLConnection? = null
        try {
            val fullUrl = "$normalizedBaseUrl$pathAndQuery"
            connection = (URL(fullUrl).openConnection() as HttpURLConnection).apply {
                requestMethod = method
                doInput = true
                doOutput = false
                useCaches = false
                instanceFollowRedirects = false
                connectTimeout = connectTimeoutMs
                readTimeout = readTimeoutMs
                setRequestProperty("Accept", "application/json")
                setRequestProperty(HttpUrlScannerClient.HEADER_CLIENT_ID, clientId)
            }

            when (val statusCode = connection.responseCode) {
                HttpURLConnection.HTTP_OK -> {
                    val body = readBoundedUtf8(connection.inputStream, MAX_RESPONSE_BYTES)
                    val parsed = parser(body)
                        ?: return@withContext ReportsOutcome.Error(
                            httpCode = statusCode,
                            message = "Received an unexpected response from the reports service.",
                        )
                    ReportsOutcome.Success(parsed)
                }

                else -> mapReportsHttpError(statusCode, connection.getHeaderField("Retry-After"))
            }
        } catch (_: SocketTimeoutException) {
            ReportsOutcome.Timeout(
                "Reports request timed out. The server may be waking up—please retry.",
            )
        } catch (_: UnknownHostException) {
            ReportsOutcome.Offline(
                "You appear to be offline. Connect to the internet to load saved reports.",
            )
        } catch (_: IOException) {
            ReportsOutcome.Offline(
                "Unable to reach CyberShield reports service. Check your connection and retry.",
            )
        } catch (_: Exception) {
            ReportsOutcome.Error(
                httpCode = null,
                message = "Unable to complete reports request right now.",
            )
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
        private const val MAX_RESPONSE_BYTES = 256 * 1024
    }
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
        "Report storage is temporarily unavailable. Please try again shortly.",
    )

    HttpErrorUtils.HTTP_TOO_MANY_REQUESTS -> ReportsOutcome.Error(
        httpCode = HttpErrorUtils.HTTP_TOO_MANY_REQUESTS,
        message = HttpErrorUtils.formatRateLimitMessage(
            serviceName = "CyberShield reports service",
            retryAfterHeader = retryAfterHeader,
            now = now,
        ),
    )

    HttpErrorUtils.HTTP_PAYLOAD_TOO_LARGE -> ReportsOutcome.Error(
        httpCode = HttpErrorUtils.HTTP_PAYLOAD_TOO_LARGE,
        message = "This request is too large for the reports service. Please narrow your request and try again.",
    )

    else -> ReportsOutcome.Error(
        httpCode = statusCode,
        message = "Reports service returned HTTP $statusCode.",
    )
}
