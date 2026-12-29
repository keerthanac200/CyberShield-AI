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
    private const val MAX_FILE_NAME_LENGTH = 100
    private val SAFE_FILE_NAME_REGEX = Regex("[^A-Za-z0-9._-]")
    private val RISKY_EXECUTABLE_EXTENSIONS = listOf(
        ".exe", ".bat", ".cmd", ".scr", ".msi", ".ps1", ".vbs", ".jar", ".dll", ".sh",
    )
    private val DISPOSITION_EXT_FILENAME_REGEX =
        Regex("""filename\*\s*=\s*UTF-8''([^;\r\n]+)""", RegexOption.IGNORE_CASE)
    private val DISPOSITION_FILENAME_REGEX =
        Regex("""filename\s*=\s*"?([^";\r\n]+)"?""", RegexOption.IGNORE_CASE)

    fun isApkOrXapk(url: String, fileName: String, mimeType: String): Boolean {
        val cleanMime = mimeType.substringBefore(';').trim().lowercase()
        if (cleanMime == APK_MIME_TYPE) return true
        val lowerName = fileName.lowercase()
        if (lowerName.endsWith(".apk") || lowerName.endsWith(".xapk")) return true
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

    fun isSupportedDownloadScheme(url: String): Boolean =
        UrlPolicy.checkNavigationScheme(url) is UrlPolicy.InputResolution.LoadUrl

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
            !finalName.lowercase().endsWith(".xapk")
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
        val schemeCheck = UrlPolicy.checkNavigationScheme(url)
        if (schemeCheck is UrlPolicy.InputResolution.Blocked) {
            return DownloadDecision.Block(schemeCheck.reason)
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
