package com.cybershield.browser.security

import com.cybershield.browser.data.ScanAction
import com.cybershield.browser.data.UrlScanJson
import com.cybershield.browser.data.UrlScanResult
import java.net.URI
import java.net.URLDecoder
import java.nio.charset.StandardCharsets

/**
 * Sanitized metadata for a pending or approved download request.
 */
data class PendingDownload(
    val rawUrl: String,
    val sanitizedUrl: String,
    val fileName: String,
    val sourceHost: String,
    val mimeType: String,
    val isApkOrXapk: Boolean,
    val isRiskyExecutable: Boolean,
    val scanResult: UrlScanResult,
)

/**
 * Decision produced for a download after scheme checks and URL scanning.
 */
sealed interface DownloadDecision {
    data class Block(val reason: String) : DownloadDecision
    data object Confirm : DownloadDecision
    data object AllowSafe : DownloadDecision
}

/**
 * Pure Kotlin validation, filename sanitization, and safety policy for WebView downloads.
 *
 * Reuses [UrlPolicy] and [UrlScanJson] so scheme and redaction rules stay centralized.
 */
object DownloadPolicy {
    const val APK_MIME_TYPE = "application/vnd.android.package-archive"
    const val APKM_MIME_TYPE = "application/vnd.apkm"
    private const val MAX_FILE_NAME_LENGTH = 100
    private val SAFE_FILE_NAME_REGEX = Regex("[^A-Za-z0-9._-]")
    private val ZIP_LOCAL_FILE_SIGNATURE = byteArrayOf(0x50, 0x4B, 0x03, 0x04)
    private val BENIGN_ZIP_DOCUMENT_EXTENSIONS = listOf(
        ".zip", ".docx", ".xlsx", ".pptx", ".odt", ".ods", ".odp", ".epub",
    )
    private val BENIGN_ZIP_MIME_TYPES = setOf(
        "application/zip",
        "application/x-zip-compressed",
        "application/epub+zip",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        "application/vnd.oasis.opendocument.text",
        "application/vnd.oasis.opendocument.spreadsheet",
        "application/vnd.oasis.opendocument.presentation",
    )
    private val RISKY_EXECUTABLE_EXTENSIONS = listOf(
        ".exe", ".bat", ".cmd", ".scr", ".msi", ".ps1", ".vbs", ".jar", ".dll", ".sh",
    )
    private val DISPOSITION_EXT_FILENAME_REGEX =
        Regex("""filename\*\s*=\s*UTF-8''([^;\r\n]+)""", RegexOption.IGNORE_CASE)
    private val DISPOSITION_FILENAME_REGEX =
        Regex("""filename\s*=\s*"?([^";\r\n]+)"?""", RegexOption.IGNORE_CASE)

    fun hasZipPackageSignature(prefix: ByteArray): Boolean =
        prefix.size >= ZIP_LOCAL_FILE_SIGNATURE.size &&
            prefix[0] == ZIP_LOCAL_FILE_SIGNATURE[0] &&
            prefix[1] == ZIP_LOCAL_FILE_SIGNATURE[1] &&
            prefix[2] == ZIP_LOCAL_FILE_SIGNATURE[2] &&
            prefix[3] == ZIP_LOCAL_FILE_SIGNATURE[3]

    fun isKnownBenignZipDocument(fileName: String, mimeType: String): Boolean {
        val lowerName = fileName.lowercase()
        val cleanMime = mimeType.substringBefore(';').trim().lowercase()
        if (cleanMime in BENIGN_ZIP_MIME_TYPES &&
            BENIGN_ZIP_DOCUMENT_EXTENSIONS.any { lowerName.endsWith(it) }
        ) {
            return true
        }
        return false
    }

    /**
     * Returns true when response bytes start with the ZIP/APK local file header
     * (`PK\x03\x04`) and the file is NOT declared with a matching benign document
     * or standard `.zip` MIME/extension pair (catches disguised APKs such as
     * `update.bin`, `invoice.pdf`, or `application/octet-stream` payloads).
     */
    fun isDisguisedZipPackage(prefix: ByteArray, fileName: String, mimeType: String): Boolean =
        hasZipPackageSignature(prefix) && !isKnownBenignZipDocument(fileName, mimeType)

    fun isApkOrXapk(url: String, fileName: String, mimeType: String): Boolean {
        val cleanMime = mimeType.substringBefore(';').trim().lowercase()
        if (cleanMime == APK_MIME_TYPE || cleanMime == APKM_MIME_TYPE) return true
        val lowerName = fileName.lowercase()
        if (lowerName.endsWith(".apk") ||
            lowerName.endsWith(".xapk") ||
            lowerName.endsWith(".apks") ||
            lowerName.endsWith(".apkm")
        ) return true
        return UrlPolicy.isApkDownloadUrl(url)
    }

    fun isRiskyExecutable(url: String, fileName: String): Boolean {
        val lowerName = fileName.lowercase()
        if (RISKY_EXECUTABLE_EXTENSIONS.any { lowerName.endsWith(it) }) return true
        val pathLower = try {
            URI(url.trim()).path?.lowercase().orEmpty()
        } catch (_: Exception) {
            url.substringBefore('?').substringBefore('#').lowercase()
        }
        return RISKY_EXECUTABLE_EXTENSIONS.any { pathLower.endsWith(it) }
    }

    private val REDIRECT_STATUS_CODES = setOf(301, 302, 303, 307, 308)

    fun isRedirectStatus(statusCode: Int): Boolean = statusCode in REDIRECT_STATUS_CODES

    /**
     * Strictly validates a download URL or redirect target:
     * - Rejects empty, malformed, control-char, or BiDi-spoofed URLs.
     * - Enforces `UrlPolicy.checkNavigationScheme()` (blocks dangerous/external schemes).
     * - Requires HTTPS strictly (rejects HTTP and HTTP downgrades).
     * - Requires a non-empty valid host and valid port (if present), and rejects `\` in authority.
     */
    fun validateDownloadUrl(url: String): UrlPolicy.InputResolution {
        val cleaned = url.trim()
        if (cleaned.isEmpty() || UrlPolicy.containsUnsafeControlChars(cleaned)) {
            return UrlPolicy.InputResolution.Blocked("Download blocked: malformed or unsafe URL.", "")
        }

        val schemeCheck = UrlPolicy.checkNavigationScheme(cleaned)
        if (schemeCheck is UrlPolicy.InputResolution.Blocked) {
            return schemeCheck
        }

        val scheme = UrlPolicy.extractScheme(cleaned)
        if (scheme != "https") {
            return UrlPolicy.InputResolution.Blocked(
                "Download blocked: only encrypted HTTPS download URLs are permitted.",
                scheme,
            )
        }

        val schemeIdx = cleaned.indexOf("://")
        if (schemeIdx < 0) {
            return UrlPolicy.InputResolution.Blocked(
                "Download blocked: malformed HTTPS URL.",
                scheme,
            )
        }
        val afterScheme = cleaned.substring(schemeIdx + 3)
        val authorityEnd = afterScheme.indexOfAny(charArrayOf('/', '?', '#')).let {
            if (it >= 0) it else afterScheme.length
        }
        val rawAuthority = afterScheme.substring(0, authorityEnd)
        if (rawAuthority.isEmpty() || rawAuthority.contains('\\') || rawAuthority.any(Char::isWhitespace)) {
            return UrlPolicy.InputResolution.Blocked(
                "Download blocked: invalid or ambiguous download host.",
                scheme,
            )
        }

        val uri = try {
            URI(cleaned)
        } catch (_: Exception) {
            return UrlPolicy.InputResolution.Blocked(
                "Download blocked: malformed download URL.",
                scheme,
            )
        }

        if (!uri.scheme.equals("https", ignoreCase = true)) {
            return UrlPolicy.InputResolution.Blocked(
                "Download blocked: only encrypted HTTPS download URLs are permitted.",
                uri.scheme.orEmpty().lowercase(),
            )
        }
        val host = uri.host
        if (host.isNullOrBlank()) {
            return UrlPolicy.InputResolution.Blocked(
                "Download blocked: download URL is missing a valid host.",
                "https",
            )
        }
        if (uri.port != -1 && uri.port !in 1..65535) {
            return UrlPolicy.InputResolution.Blocked(
                "Download blocked: invalid port in download URL.",
                "https",
            )
        }

        return UrlPolicy.InputResolution.LoadUrl(cleaned)
    }

    /**
     * Resolves an HTTP `Location` header relative to [currentUrl] and validates the result.
     */
    fun resolveRedirectUrl(
        currentUrl: String,
        locationHeader: String?,
    ): UrlPolicy.InputResolution {
        val rawLocation = locationHeader?.trim().orEmpty()
        if (rawLocation.isEmpty() || UrlPolicy.containsUnsafeControlChars(rawLocation)) {
            return UrlPolicy.InputResolution.Blocked(
                "Download blocked: redirect response had a missing or unsafe Location header.",
                "",
            )
        }

        // Check explicit schemes before URI resolution so unsafe schemes never slip through.
        val explicitScheme = UrlPolicy.extractScheme(rawLocation)
        if (explicitScheme.isNotEmpty() && explicitScheme != "https") {
            return UrlPolicy.InputResolution.Blocked(
                "Download blocked: redirect to non-HTTPS '$explicitScheme:' destination is not permitted.",
                explicitScheme,
            )
        }

        val resolved = try {
            URI(currentUrl.trim()).resolve(rawLocation).toString()
        } catch (_: Exception) {
            return UrlPolicy.InputResolution.Blocked(
                "Download blocked: malformed redirect destination.",
                "",
            )
        }

        return validateDownloadUrl(resolved)
    }

    /**
     * Canonical key for redirect-loop detection (lowercase scheme/host, omit default port 443).
     */
    fun canonicalDownloadUrl(url: String): String {
        val trimmed = url.trim()
        return try {
            val uri = URI(trimmed)
            val scheme = uri.scheme?.lowercase().orEmpty()
            val host = uri.host?.lowercase().orEmpty()
            val port = if (uri.port == -1 || (scheme == "https" && uri.port == 443)) "" else ":${uri.port}"
            val userInfo = uri.rawUserInfo?.let { "$it@" }.orEmpty()
            val path = uri.rawPath.orEmpty().ifEmpty { "/" }
            val query = uri.rawQuery?.let { "?$it" }.orEmpty()
            "$scheme://$userInfo$host$port$path$query"
        } catch (_: Exception) {
            trimmed
        }
    }

    fun isSupportedDownloadScheme(url: String): Boolean =
        validateDownloadUrl(url) is UrlPolicy.InputResolution.LoadUrl

    fun sanitizeFileName(
        url: String,
        contentDisposition: String?,
        mimeType: String?,
    ): String {
        val fromDisposition = extractFileNameFromDisposition(contentDisposition)
        val fromUrl = extractFileNameFromUrl(url)
        val raw = fromDisposition ?: fromUrl ?: defaultFallbackName(mimeType)

        // Strip directory segments across both POSIX and Windows separators.
        val base = raw.substringAfterLast('/').substringAfterLast('\\')
        val withoutControls = buildString(base.length) {
            for (ch in base) {
                if (ch.code >= 32 && ch.code != 127 && !UrlPolicy.containsUnsafeControlChars(ch.toString())) {
                    append(ch)
                }
            }
        }
        val replaced = SAFE_FILE_NAME_REGEX.replace(withoutControls, "_")
            .trim('.', '_', ' ')
            .ifBlank { defaultFallbackName(mimeType) }

        val finalName = if (replaced.length > MAX_FILE_NAME_LENGTH) {
            val dotIdx = replaced.lastIndexOf('.')
            if (dotIdx > 0 && replaced.length - dotIdx <= 10) {
                val ext = replaced.substring(dotIdx)
                val stem = replaced.substring(0, (MAX_FILE_NAME_LENGTH - ext.length).coerceAtLeast(1))
                stem + ext
            } else {
                replaced.take(MAX_FILE_NAME_LENGTH)
            }
        } else {
            replaced
        }

        val cleanMime = mimeType?.substringBefore(';')?.trim()?.lowercase().orEmpty()
        return if (cleanMime == APK_MIME_TYPE &&
            !finalName.lowercase().endsWith(".apk") &&
            !finalName.lowercase().endsWith(".xapk") &&
            !finalName.lowercase().endsWith(".apks") &&
            !finalName.lowercase().endsWith(".apkm")
        ) {
            "$finalName.apk"
        } else {
            finalName
        }
    }

    fun extractSourceHost(sourceUrl: String, downloadUrl: String): String {
        val candidate = sourceUrl.ifBlank { downloadUrl }
        return try {
            URI(candidate.trim()).host?.lowercase().orEmpty()
                .ifBlank { UrlScanJson.redactForDisplay(candidate) }
        } catch (_: Exception) {
            UrlScanJson.redactForDisplay(candidate)
        }
    }

    fun decideDownload(
        url: String,
        scanResult: UrlScanResult,
        isApkOrXapk: Boolean,
        isRiskyExecutable: Boolean,
    ): DownloadDecision {
        val urlCheck = validateDownloadUrl(url)
        if (urlCheck is UrlPolicy.InputResolution.Blocked) {
            return DownloadDecision.Block(urlCheck.reason)
        }

        if (scanResult.action == ScanAction.BLOCK) {
            return DownloadDecision.Block(
                scanResult.explanation.ifBlank {
                    "Download blocked because CyberShield AI classified this URL as unsafe."
                },
            )
        }

        if (isApkOrXapk || isRiskyExecutable || scanResult.action == ScanAction.WARN) {
            return DownloadDecision.Confirm
        }

        return DownloadDecision.AllowSafe
    }

    private fun extractFileNameFromDisposition(disposition: String?): String? {
        if (disposition.isNullOrBlank()) return null
        val extMatch = DISPOSITION_EXT_FILENAME_REGEX.find(disposition)
        if (extMatch != null) {
            val decoded = try {
                URLDecoder.decode(extMatch.groupValues[1].trim(), StandardCharsets.UTF_8.name())
            } catch (_: Exception) {
                extMatch.groupValues[1].trim()
            }
            if (decoded.isNotBlank()) return decoded
        }
        val simpleMatch = DISPOSITION_FILENAME_REGEX.find(disposition)
        return simpleMatch?.groupValues?.getOrNull(1)?.trim()?.takeIf { it.isNotBlank() }
    }

    private fun extractFileNameFromUrl(url: String): String? {
        val path = try {
            URI(url.trim()).path
        } catch (_: Exception) {
            url.substringBefore('?').substringBefore('#')
        } ?: return null
        val segment = path.substringAfterLast('/').trim()
        return segment.takeIf { it.isNotBlank() }
    }

    private fun defaultFallbackName(mimeType: String?): String {
        val cleanMime = mimeType?.substringBefore(';')?.trim()?.lowercase().orEmpty()
        return if (cleanMime == APK_MIME_TYPE) "download.apk" else "download"
    }
}
