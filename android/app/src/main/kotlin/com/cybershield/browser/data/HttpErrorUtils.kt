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
    const val HTTP_PAYLOAD_TOO_LARGE = 413
    const val HTTP_TOO_MANY_REQUESTS = 429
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
}
