package com.cybershield.browser.security

import com.cybershield.browser.data.ScanAction
import com.cybershield.browser.data.UrlScanJson
import com.cybershield.browser.data.UrlScanResult
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class DownloadPolicyTest {

    @Test
    fun sanitizeFileName_stripsPathTraversalAndControlChars() {
        val name = DownloadPolicy.sanitizeFileName(
            url = "https://example.com/files/ignored.bin",
            contentDisposition = """attachment; filename="../../evil\u202Eapp (1).apk"""",
            mimeType = DownloadPolicy.APK_MIME_TYPE,
        )
        assertFalse(name.contains(".."))
        assertFalse(name.contains("/"))
        assertFalse(name.contains("\\"))
        assertTrue(name.endsWith(".apk"))
    }

    @Test
    fun sanitizeFileName_supportsRfc5987ExtendedFilename() {
        val name = DownloadPolicy.sanitizeFileName(
            url = "https://example.com/download",
            contentDisposition = "attachment; filename*=UTF-8''my%20update.apk",
            mimeType = "application/octet-stream",
        )
        assertEquals("my_update.apk", name)
    }

    @Test
    fun sanitizeFileName_appendsApkExtensionForApkMimeType() {
        val name = DownloadPolicy.sanitizeFileName(
            url = "https://example.com/get?id=5",
            contentDisposition = null,
            mimeType = DownloadPolicy.APK_MIME_TYPE,
        )
        assertEquals("get.apk", name)
    }

    @Test
    fun isApkOrXapk_detectsByExtensionAndMimeType() {
        assertTrue(DownloadPolicy.isApkOrXapk("https://example.com/app.apk", "app.apk", ""))
        assertTrue(DownloadPolicy.isApkOrXapk("https://example.com/pack.xapk", "pack.xapk", ""))
        assertTrue(
            DownloadPolicy.isApkOrXapk(
                "https://example.com/download",
                "installer",
                DownloadPolicy.APK_MIME_TYPE,
            )
        )
        assertFalse(DownloadPolicy.isApkOrXapk("https://example.com/doc.pdf", "doc.pdf", "application/pdf"))
    }

    @Test
    fun isRiskyExecutable_detectsDangerousExtensions() {
        assertTrue(DownloadPolicy.isRiskyExecutable("https://example.com/setup.exe", "setup.exe"))
        assertTrue(DownloadPolicy.isRiskyExecutable("https://example.com/script", "install.sh"))
        assertFalse(DownloadPolicy.isRiskyExecutable("https://example.com/report.pdf", "report.pdf"))
    }

    @Test
    fun decideDownload_enforcesBlockConfirmAndAllowRules() {
        val blockDecision = DownloadPolicy.decideDownload(
            url = "https://evil.xyz/app.apk",
            scanResult = scanResult(ScanAction.BLOCK, 95),
            isApkOrXapk = true,
            isRiskyExecutable = false,
        )
        assertTrue(blockDecision is DownloadDecision.Block)

        val unsafeSchemeDecision = DownloadPolicy.decideDownload(
            url = "blob:https://example.com/1234",
            scanResult = scanResult(ScanAction.ALLOW, 0),
            isApkOrXapk = false,
            isRiskyExecutable = false,
        )
        assertTrue(unsafeSchemeDecision is DownloadDecision.Block)

        val apkAllowDecision = DownloadPolicy.decideDownload(
            url = "https://example.com/app.apk",
            scanResult = scanResult(ScanAction.ALLOW, 5),
            isApkOrXapk = true,
            isRiskyExecutable = false,
        )
        assertEquals(DownloadDecision.Confirm, apkAllowDecision)

        val warnDecision = DownloadPolicy.decideDownload(
            url = "https://example.com/file.pdf",
            scanResult = scanResult(ScanAction.WARN, 35),
            isApkOrXapk = false,
            isRiskyExecutable = false,
        )
        assertEquals(DownloadDecision.Confirm, warnDecision)

        val execDecision = DownloadPolicy.decideDownload(
            url = "https://example.com/tool.exe",
            scanResult = scanResult(ScanAction.ALLOW, 0),
            isApkOrXapk = false,
            isRiskyExecutable = true,
        )
        assertEquals(DownloadDecision.Confirm, execDecision)

        val safePdfDecision = DownloadPolicy.decideDownload(
            url = "https://example.com/report.pdf",
            scanResult = scanResult(ScanAction.ALLOW, 0),
            isApkOrXapk = false,
            isRiskyExecutable = false,
        )
        assertEquals(DownloadDecision.AllowSafe, safePdfDecision)
    }

    private fun scanResult(action: ScanAction, score: Int) = UrlScanResult(
        action = action,
        riskLevel = "medium",
        riskScore = score,
        scheme = "https",
        normalizedHost = "example.com",
        sanitizedUrl = "https://example.com/file",
        hasQueryParams = false,
        suspiciousIndicators = emptyList(),
        explanation = "Test explanation",
        recommendedActions = emptyList(),
        analysisProvider = "rule_based",
        isFallback = false,
        cached = false,
        disclaimer = UrlScanJson.DEFAULT_DISCLAIMER,
    )
}
