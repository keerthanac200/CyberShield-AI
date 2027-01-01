package com.cybershield.browser.data

import java.time.Duration
import java.time.Instant
import java.time.ZonedDateTime
import java.time.format.DateTimeFormatter

/**
 * Shared, pure-Kotlin helpers for safe HTTP `429` (`Retry-After`) and `413` error handling.
 * Never throws on malformed, negative, missing, or unreasonably large headers.
 */
internal object HttpErrorUtils {
    const val HTTP_UNAUTHORIZED = 401
    const val HTTP_FORBIDDEN = 403
    const val HTTP_PAYLOAD_TOO_LARGE = 413
    const val HTTP_TOO_MANY_REQUESTS = 429
    const val HTTP_INTERNAL_SERVER_ERROR = 500
    const val HTTP_BAD_GATEWAY = 502
    const val HTTP_SERVICE_UNAVAILABLE = 503
    const val HTTP_GATEWAY_TIMEOUT = 504
    const val MAX_REASONABLE_RETRY_AFTER_SECONDS = 3600L

    /**
     * Parses an HTTP `Retry-After` header in either delay-seconds (integer) or
     * HTTP-date (RFC 1123) format, clamping out negative, zero, malformed, or
     * unreasonably large (> 1 hour) values by returning `null`.
     */
    fun parseRetryAfterSeconds(
        headerValue: String?,
        now: Instant = Instant.now(),
    ): Long? {
        val trimmed = headerValue?.trim().orEmpty()
        if (trimmed.isEmpty()) return null

        // Format 1: non-negative ASCII integer seconds.
        if (trimmed.all { it in '0'..'9' }) {
            val seconds = trimmed.toLongOrNull() ?: return null
            return seconds.takeIf { it in 1..MAX_REASONABLE_RETRY_AFTER_SECONDS }
        }

        // Format 2: HTTP-date (RFC 1123 / IMF-fixdate).
        return try {
            val retryAt = ZonedDateTime.parse(trimmed, DateTimeFormatter.RFC_1123_DATE_TIME).toInstant()
            val seconds = Duration.between(now, retryAt).seconds
            seconds.takeIf { it in 1..MAX_REASONABLE_RETRY_AFTER_SECONDS }
        } catch (_: Exception) {
            null
        }
    }

    fun formatRateLimitMessage(
        serviceName: String,
        retryAfterHeader: String?,
        now: Instant = Instant.now(),
    ): String {
        val seconds = parseRetryAfterSeconds(retryAfterHeader, now)
        val waitClause = when {
            seconds == null -> "Please wait a moment and try again."
            seconds == 1L -> "Please wait 1 second and try again."
            seconds < 60L -> "Please wait $seconds seconds and try again."
            else -> {
                val minutes = (seconds + 59L) / 60L
                if (minutes == 1L) {
                    "Please wait about 1 minute and try again."
                } else {
                    "Please wait about $minutes minutes and try again."
                }
            }
        }
        return "$serviceName is temporarily rate-limited due to too many requests. $waitClause"
    }

    /**
     * Returns a safe, user-friendly message for common authentication, rate-limit,
     * and server error HTTP statuses without exposing internal details or tokens.
     * Returns `null` for route-specific statuses (e.g., 404, 413, 422).
     */
    fun formatCommonHttpErrorMessage(
        serviceName: String,
        statusCode: Int,
        retryAfterHeader: String? = null,
        now: Instant = Instant.now(),
    ): String? = when (statusCode) {
        HTTP_UNAUTHORIZED ->
            "Authentication expired or required for $serviceName. Please retry."

        HTTP_FORBIDDEN ->
            "Access to $serviceName was denied (HTTP 403). Please try again later."

        HTTP_TOO_MANY_REQUESTS ->
            formatRateLimitMessage(serviceName, retryAfterHeader, now)

        HTTP_INTERNAL_SERVER_ERROR ->
            "$serviceName encountered an internal server error (HTTP 500). Please try again later."

        HTTP_BAD_GATEWAY ->
            "$serviceName is temporarily unreachable (HTTP 502). Please try again shortly."

        HTTP_SERVICE_UNAVAILABLE ->
            "$serviceName is temporarily unavailable (HTTP 503). Please try again shortly."

        HTTP_GATEWAY_TIMEOUT ->
            "$serviceName timed out while responding (HTTP 504). Please try again."

        else -> null
    }
}
