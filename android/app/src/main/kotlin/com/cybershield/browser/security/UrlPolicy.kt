package com.cybershield.browser.security

import java.net.URI
import java.net.URLEncoder
import java.nio.charset.StandardCharsets

/**
 * Pure Kotlin URL validation, normalization, and scheme safety policy.
 *
 * Keeps dangerous URI schemes from ever executing inside Android WebView and
 * routes non-URL text queries to Google Search (default search engine).
 */
object UrlPolicy {
    const val DEFAULT_SEARCH_BASE_URL = "https://www.google.com/search?q="

    val ALLOWED_SCHEMES: Set<String> = setOf("http", "https")

    val BLOCKED_SCHEMES: Set<String> = setOf(
        "javascript",
        "vbscript",
        "data",
        "file",
        "content",
        "blob",
        "intent",
        "android-app",
        "chrome",
        "about",
        "filesystem",
        "jar",
        "view-source",
    )

    val EXTERNAL_APP_SCHEMES: Set<String> = setOf(
        "upi",
        "tel",
        "sms",
        "mailto",
        "market",
        "geo",
    )

    private val HIGH_RISK_APK_EXTENSIONS = listOf(".apk", ".xapk")
    private val EXPLICIT_SCHEME_REGEX = Regex("^[A-Za-z][A-Za-z0-9+.-]*:")
    private val HOST_PORT_REGEX = Regex("^[A-Za-z0-9.-]+:\\d{1,5}(?:[/?#].*)?$")
    private val DOMAIN_LIKE_REGEX = Regex("^[A-Za-z0-9-]+(?:\\.[A-Za-z0-9-]+)+(?::\\d{1,5})?(?:[/?#].*)?$")

    sealed interface InputResolution {
        data class LoadUrl(val url: String) : InputResolution
        data class Blocked(val reason: String, val scheme: String) : InputResolution
    }

    /**
     * Resolve raw text entered into the address/search bar.
     * - Rejects dangerous / external schemes locally without navigating.
     * - Normalizes bare domains (e.g. `example.com`) to `https://example.com`.
     * - Routes plain search queries to Google Search.
     */
    fun resolveInput(rawInput: String): InputResolution {
        val cleaned = rawInput.trim()
        if (cleaned.isEmpty()) {
            return InputResolution.Blocked("Please enter a website address or search term.", "")
        }

        if (containsUnsafeControlChars(cleaned)) {
            return InputResolution.Blocked(
                "Navigation blocked: address contains unsafe control or bidirectional characters.",
                "",
            )
        }

        // Check explicit schemes before host:port or domain detection (e.g. sms:1930, tel:100, javascript:alert(1)).
        val schemeMatch = EXPLICIT_SCHEME_REGEX.find(cleaned)
        if (schemeMatch != null) {
            val scheme = schemeMatch.value.dropLast(1).lowercase()
            if (scheme in BLOCKED_SCHEMES) {
                return InputResolution.Blocked(
                    "Blocked unsafe '$scheme:' link. CyberShield Browser only opens web pages (HTTP/HTTPS).",
                    scheme,
                )
            }
            if (scheme in EXTERNAL_APP_SCHEMES) {
                return InputResolution.Blocked(
                    "External '$scheme:' link was blocked from launching automatically.",
                    scheme,
                )
            }
            if (!HOST_PORT_REGEX.matches(cleaned)) {
                return if (scheme in ALLOWED_SCHEMES) {
                    InputResolution.LoadUrl(cleaned)
                } else {
                    InputResolution.Blocked(
                        "Blocked unrecognized '$scheme:' link for your safety.",
                        scheme,
                    )
                }
            }
        }

        if (cleaned.startsWith("//")) {
            return InputResolution.LoadUrl("https:$cleaned")
        }

        if (!cleaned.contains(' ') && (HOST_PORT_REGEX.matches(cleaned) || DOMAIN_LIKE_REGEX.matches(cleaned))) {
            return InputResolution.LoadUrl("https://$cleaned")
        }

        val encodedQuery = URLEncoder.encode(cleaned, StandardCharsets.UTF_8.name())
        return InputResolution.LoadUrl("$DEFAULT_SEARCH_BASE_URL$encodedQuery")
    }

    /**
     * Validate a URL requested during WebView navigation or redirect.
     */
    fun checkNavigationScheme(url: String): InputResolution {
        val cleaned = url.trim()
        if (cleaned.isEmpty() || containsUnsafeControlChars(cleaned)) {
            return InputResolution.Blocked("Blocked malformed or unsafe navigation target.", "")
        }

        val scheme = extractScheme(cleaned)
        return when {
            scheme in ALLOWED_SCHEMES -> InputResolution.LoadUrl(cleaned)
            scheme in BLOCKED_SCHEMES -> InputResolution.Blocked(
                "Blocked unsafe '$scheme:' navigation inside CyberShield Browser.",
                scheme,
            )
            scheme in EXTERNAL_APP_SCHEMES -> InputResolution.Blocked(
                "Blocked automatic launch of external '$scheme:' link.",
                scheme,
            )
            else -> InputResolution.Blocked(
                "Blocked unsupported '$scheme:' navigation target.",
                scheme,
            )
        }
    }

    fun isApkDownloadUrl(url: String): Boolean {
        val lowerPath = try {
            URI(url.trim()).path?.lowercase().orEmpty()
        } catch (_: Exception) {
            url.substringBefore('?').substringBefore('#').lowercase()
        }
        return HIGH_RISK_APK_EXTENSIONS.any { lowerPath.endsWith(it) }
    }

    fun extractScheme(url: String): String {
        val match = EXPLICIT_SCHEME_REGEX.find(url.trim()) ?: return ""
        return match.value.dropLast(1).lowercase()
    }

    fun isHttps(url: String): Boolean = extractScheme(url) == "https"

    fun containsUnsafeControlChars(text: String): Boolean {
        for (ch in text) {
            val code = ch.code
            if (code < 32 || code == 127 || ch in BIDI_CONTROL_CHARS) {
                return true
            }
        }
        return false
    }

    private val BIDI_CONTROL_CHARS: Set<Char> = setOf(
        '\u061C',
        '\u200E',
        '\u200F',
        '\u202A',
        '\u202B',
        '\u202C',
        '\u202D',
        '\u202E',
        '\u2066',
        '\u2067',
        '\u2068',
        '\u2069',
    )
}
