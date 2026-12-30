package com.cybershield.browser.data

import com.cybershield.browser.security.UrlPolicy
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import java.security.MessageDigest
import java.nio.charset.StandardCharsets

/**
 * Coordinates URL scans with:
 * - Bounded in-memory TTL cache keyed by SHA-256 digest (never stores raw query strings).
 * - Single-flight deduplication for concurrent checks of the same URL.
 * - Never caches backend-unavailable fallbacks so users can retry cleanly.
 * - Fail-safe policy: backend errors/timeouts return WARN (unverified), NEVER ALLOW.
 * - APK policy: direct APK links are always at least WARN, never ALLOW.
 */
class UrlScanRepository(
    private val api: UrlScannerApi,
    private val ttlMs: Long = DEFAULT_TTL_MS,
    private val maxCacheEntries: Int = DEFAULT_MAX_CACHE_ENTRIES,
    private val clockMs: () -> Long = System::currentTimeMillis,
) {
    private data class CacheEntry(
        val result: UrlScanResult,
        val expiresAtMs: Long,
    )

    private val mutex = Mutex()
    private var cacheGeneration: Long = 0L
    private val cache = object : LinkedHashMap<String, CacheEntry>(32, 0.75f, true) {
        override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, CacheEntry>?): Boolean {
            return size > maxCacheEntries
        }
    }
    private val inFlight = HashMap<String, CompletableDeferred<UrlScanResult>>()

    suspend fun scanUrl(
        url: String,
        includeAi: Boolean = false,
        bypassCache: Boolean = false,
    ): UrlScanResult {
        val cleaned = url.trim()
        val key = sha256Hex(cleaned)

        val (startGeneration, existingDeferred) = mutex.withLock {
            if (!bypassCache) {
                val now = clockMs()
                val cached = cache[key]
                if (cached != null && cached.expiresAtMs > now) {
                    return cached.result.copy(
                        cached = true,
                        sanitizedUrl = UrlScanJson.redactForDisplay(cleaned),
                    )
                } else if (cached != null) {
                    cache.remove(key)
                }
            } else {
                cache.remove(key)
            }

            cacheGeneration to inFlight[key]
        }
        if (existingDeferred != null) {
            return existingDeferred.await()
        }

        val deferred = CompletableDeferred<UrlScanResult>()
        val (effectiveGeneration, shouldExecute) = mutex.withLock {
            val concurrent = inFlight[key]
            if (concurrent != null) {
                startGeneration to false
            } else {
                inFlight[key] = deferred
                cacheGeneration to true
            }
        }
        if (!shouldExecute) {
            return mutex.withLock { inFlight[key] }?.await() ?: unverifiedWarning(
                cleaned,
                "Unable to verify this URL right now.",
            )
        }

        return try {
            val outcome = api.scanUrl(cleaned, includeAi)
            val finalResult = applySafetyFloor(cleaned, outcome)

            // Do not cache temporary backend-unavailable warnings so retries hit the server,
            // and never repopulate cache entries from scans started before clearCache().
            if (!finalResult.isBackendUnavailable) {
                mutex.withLock {
                    if (cacheGeneration == effectiveGeneration) {
                        cache[key] = CacheEntry(
                            result = finalResult,
                            expiresAtMs = clockMs() + ttlMs,
                        )
                    }
                }
            }

            deferred.complete(finalResult)
            finalResult
        } catch (ce: CancellationException) {
            deferred.cancel(ce)
            throw ce
        } catch (_: Throwable) {
            val fallback = unverifiedWarning(
                cleaned,
                "Unable to verify this website with CyberShield AI.",
            )
            deferred.complete(fallback)
            fallback
        } finally {
            mutex.withLock {
                inFlight.remove(key)
            }
        }
    }

    suspend fun clearCache() {
        mutex.withLock {
            cacheGeneration++
            cache.clear()
        }
    }

    private fun applySafetyFloor(url: String, outcome: UrlScanOutcome): UrlScanResult {
        val base = when (outcome) {
            is UrlScanOutcome.Success -> outcome.result
            is UrlScanOutcome.Failure -> unverifiedWarning(url, outcome.reason)
        }

        // Enforce APK download confirmation policy: never silently ALLOW a direct APK link.
        if (UrlPolicy.isApkDownloadUrl(url) && base.action == ScanAction.ALLOW) {
            val indicators = (base.suspiciousIndicators + APK_INDICATOR).distinct()
            val actions = (base.recommendedActions + APK_RECOMMENDATION).distinct()
            return base.copy(
                action = ScanAction.WARN,
                riskLevel = if (base.riskLevel == "low") "medium" else base.riskLevel,
                riskScore = maxOf(base.riskScore ?: 0, 40),
                suspiciousIndicators = indicators,
                explanation = "This link points directly to an Android APK file. Verify the source before proceeding.",
                recommendedActions = actions,
            )
        }
        return base
    }

    private fun unverifiedWarning(url: String, reason: String): UrlScanResult {
        return UrlScanResult(
            action = ScanAction.WARN,
            riskLevel = "unknown",
            riskScore = null,
            scheme = UrlPolicy.extractScheme(url),
            normalizedHost = extractHostSafe(url),
            sanitizedUrl = UrlScanJson.redactForDisplay(url),
            hasQueryParams = url.substringBefore('#').contains('?'),
            suspiciousIndicators = listOf("URL could not be verified by the CyberShield AI backend"),
            explanation = "$reason Because this link is unverified, CyberShield AI cannot confirm it is safe.",
            recommendedActions = listOf(
                "Tap Retry Scan to check this link again.",
                "Go back if you do not recognize or trust the sender.",
                "Do not enter passwords, OTPs, or banking details on unverified websites.",
            ),
            analysisProvider = "unavailable",
            isFallback = true,
            cached = false,
            disclaimer = UrlScanJson.DEFAULT_DISCLAIMER,
            isBackendUnavailable = true,
        )
    }

    private fun extractHostSafe(url: String): String {
        return try {
            java.net.URI(url.trim()).host.orEmpty().lowercase()
        } catch (_: Exception) {
            ""
        }
    }

    private fun sha256Hex(value: String): String {
        val digest = MessageDigest.getInstance("SHA-256")
            .digest(value.toByteArray(StandardCharsets.UTF_8))
        val sb = StringBuilder(digest.size * 2)
        for (byte in digest) {
            sb.append("%02x".format(byte))
        }
        return sb.toString()
    }

    companion object {
        const val DEFAULT_TTL_MS = 120_000L
        const val DEFAULT_MAX_CACHE_ENTRIES = 128
        private const val APK_INDICATOR = "Direct Android APK/XAPK download link"
        private const val APK_RECOMMENDATION =
            "Never install APK files from untrusted links; CyberShield will not auto-install downloaded files."
    }
}
