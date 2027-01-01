package com.cybershield.browser.security

import com.cybershield.browser.data.ScanAction
import com.cybershield.browser.data.UrlScanJson
import com.cybershield.browser.data.UrlScanResult
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL

class SafeDownloaderTest {

    private class FakeResponse(
        override val statusCode: Int,
        override val locationHeader: String? = null,
        override val contentDispositionHeader: String? = null,
        override val contentTypeHeader: String? = null,
        private val body: ByteArray = ByteArray(0),
        override val contentLength: Long = body.size.toLong(),
    ) : DownloadResponse {
        var closed = false
        override fun openInputStream(): InputStream = ByteArrayInputStream(body)
        override fun close() {
            closed = true
        }
    }

    private class RecordingSink : DownloadSink {
        var writeCalls = 0
        var lastFileName: String? = null
        var lastBytes: ByteArray = ByteArray(0)

        override fun writeStream(
            fileName: String,
            mimeType: String,
            input: InputStream,
            maxBytes: Long,
            onProgressCheck: () -> Unit,
        ): Result<SavedDownload> {
            writeCalls++
            lastFileName = fileName
            val out = ByteArrayOutputStream()
            val count = SafeDownloader.copyBounded(input, out, maxBytes, onProgressCheck)
            lastBytes = out.toByteArray()
            return Result.success(SavedDownload(fileName, count, "Downloads"))
        }
    }

    @Test
    fun safeRedirectChainWithin5Hops_scansEveryHopAndStreamsExactFinalResponse() = runTest {
        val responses = mutableMapOf(
            "https://a.example/start" to FakeResponse(302, locationHeader = "https://b.example/hop1"),
            "https://b.example/hop1" to FakeResponse(301, locationHeader = "/hop2"),
            "https://b.example/hop2" to FakeResponse(307, locationHeader = "https://c.example/hop3"),
            "https://c.example/hop3" to FakeResponse(303, locationHeader = "https://d.example/hop4"),
            "https://d.example/hop4" to FakeResponse(308, locationHeader = "https://cdn.example/final.pdf"),
            "https://cdn.example/final.pdf" to FakeResponse(
                statusCode = 200,
                contentDispositionHeader = """attachment; filename="syllabus.pdf"""",
                contentTypeHeader = "application/pdf",
                body = "PDF-BYTES".toByteArray(),
            ),
        )
        val scannedHops = mutableListOf<String>()
        val sink = RecordingSink()

        val outcome = executeVerifiedDownload(
            initialDownload = pending("https://a.example/start", "start"),
            userConfirmed = false,
            scanUrl = { url ->
                scannedHops.add(url)
                scanResult(url, ScanAction.ALLOW, 0)
            },
            transport = { url -> responses.getValue(url) },
            sink = sink,
        )

        assertTrue(outcome is SafeDownloadOutcome.Completed)
        assertEquals(
            listOf(
                "https://b.example/hop1",
                "https://b.example/hop2",
                "https://c.example/hop3",
                "https://d.example/hop4",
                "https://cdn.example/final.pdf",
            ),
            scannedHops,
        )
        assertEquals(1, sink.writeCalls)
        assertEquals("syllabus.pdf", sink.lastFileName)
        assertEquals("PDF-BYTES", String(sink.lastBytes))
        assertTrue(responses.values.all { it.closed })
    }

    @Test
    fun moreThan5Redirects_isBlockedWithoutWritingBytes() = runTest {
        val responses = mapOf(
            "https://r.example/0" to FakeResponse(302, locationHeader = "https://r.example/1"),
            "https://r.example/1" to FakeResponse(302, locationHeader = "https://r.example/2"),
            "https://r.example/2" to FakeResponse(302, locationHeader = "https://r.example/3"),
            "https://r.example/3" to FakeResponse(302, locationHeader = "https://r.example/4"),
            "https://r.example/4" to FakeResponse(302, locationHeader = "https://r.example/5"),
            "https://r.example/5" to FakeResponse(302, locationHeader = "https://r.example/6"),
        )
        val sink = RecordingSink()

        val outcome = executeVerifiedDownload(
            initialDownload = pending("https://r.example/0", "file.pdf"),
            userConfirmed = false,
            scanUrl = { url -> scanResult(url, ScanAction.ALLOW, 0) },
            transport = { url -> responses.getValue(url) },
            sink = sink,
        )

        assertTrue(outcome is SafeDownloadOutcome.Blocked)
        assertTrue((outcome as SafeDownloadOutcome.Blocked).reason.contains("maximum of 5 redirects"))
        assertEquals(0, sink.writeCalls)
    }

    @Test
    fun redirectLoop_isDetectedAndBlocked() = runTest {
        val responses = mapOf(
            "https://loop.example/a" to FakeResponse(302, locationHeader = "https://loop.example/b"),
            "https://loop.example/b" to FakeResponse(302, locationHeader = "https://LOOP.EXAMPLE:443/a"),
        )
        val sink = RecordingSink()

        val outcome = executeVerifiedDownload(
            initialDownload = pending("https://loop.example/a", "a.pdf"),
            userConfirmed = false,
            scanUrl = { url -> scanResult(url, ScanAction.ALLOW, 0) },
            transport = { url -> responses.getValue(url) },
            sink = sink,
        )

        assertTrue(outcome is SafeDownloadOutcome.Blocked)
        assertTrue((outcome as SafeDownloadOutcome.Blocked).reason.contains("loop"))
        assertEquals(0, sink.writeCalls)
    }

    @Test
    fun httpDowngradeRedirect_isBlockedBeforeConnectingOrScanningTarget() = runTest {
        val scanned = mutableListOf<String>()
        val requested = mutableListOf<String>()
        val sink = RecordingSink()

        val outcome = executeVerifiedDownload(
            initialDownload = pending("https://safe.example/dl", "doc.pdf"),
            userConfirmed = false,
            scanUrl = { url ->
                scanned.add(url)
                scanResult(url, ScanAction.ALLOW, 0)
            },
            transport = { url ->
                requested.add(url)
                FakeResponse(302, locationHeader = "http://insecure.example/doc.pdf")
            },
            sink = sink,
        )

        assertTrue(outcome is SafeDownloadOutcome.Blocked)
        assertTrue((outcome as SafeDownloadOutcome.Blocked).reason.contains("non-HTTPS"))
        assertEquals(listOf("https://safe.example/dl"), requested)
        assertTrue(scanned.isEmpty())
        assertEquals(0, sink.writeCalls)
    }

    @Test
    fun unsafeSchemeAndMalformedRedirectTargets_areBlocked() = runTest {
        val badLocations = listOf(
            "javascript:alert(1)",
            "file:///etc/passwd",
            "intent://evil/#Intent;end",
            "https://",
            "https://evil.com\\@trusted.com/file.pdf",
            "",
        )
        for (location in badLocations) {
            val sink = RecordingSink()
            val outcome = executeVerifiedDownload(
                initialDownload = pending("https://safe.example/dl", "doc.pdf"),
                userConfirmed = false,
                scanUrl = { url -> scanResult(url, ScanAction.ALLOW, 0) },
                transport = { FakeResponse(302, locationHeader = location) },
                sink = sink,
            )
            assertTrue("Expected Blocked for redirect Location='$location'", outcome is SafeDownloadOutcome.Blocked)
            assertEquals(0, sink.writeCalls)
        }
    }

    @Test
    fun blockedRedirectTarget_cannotBeBypassedEvenWhenInitialWasConfirmed() = runTest {
        val sink = RecordingSink()
        val outcome = executeVerifiedDownload(
            initialDownload = pending("https://safe.example/dl", "doc.pdf", action = ScanAction.WARN),
            userConfirmed = true,
            scanUrl = { url ->
                if (url.contains("evil-kyc.xyz")) {
                    scanResult(url, ScanAction.BLOCK, 98)
                } else {
                    scanResult(url, ScanAction.ALLOW, 0)
                }
            },
            transport = { url ->
                if (url == "https://safe.example/dl") {
                    FakeResponse(302, locationHeader = "https://evil-kyc.xyz/malware.apk")
                } else {
                    error("Must never connect to BLOCKed redirect target")
                }
            },
            sink = sink,
        )

        assertTrue(outcome is SafeDownloadOutcome.Blocked)
        assertEquals(ScanAction.BLOCK, (outcome as SafeDownloadOutcome.Blocked).scanResult?.action)
        assertEquals(0, sink.writeCalls)
    }

    @Test
    fun warnRedirectTarget_requiresFreshUserConfirmation() = runTest {
        val sink = RecordingSink()
        val outcome = executeVerifiedDownload(
            initialDownload = pending("https://safe.example/dl", "doc.pdf"),
            userConfirmed = false,
            scanUrl = { url ->
                if (url.contains("short.example")) {
                    scanResult(url, ScanAction.WARN, 45)
                } else {
                    scanResult(url, ScanAction.ALLOW, 0)
                }
            },
            transport = { url ->
                if (url == "https://safe.example/dl") {
                    FakeResponse(302, locationHeader = "https://short.example/file.pdf")
                } else {
                    error("Must not download unconfirmed WARN redirect target")
                }
            },
            sink = sink,
        )

        assertTrue(outcome is SafeDownloadOutcome.NeedsConfirmation)
        val confirm = (outcome as SafeDownloadOutcome.NeedsConfirmation).download
        assertEquals("https://short.example/file.pdf", confirm.rawUrl)
        assertEquals(ScanAction.WARN, confirm.scanResult.action)
        assertEquals(0, sink.writeCalls)
    }

    @Test
    fun safeUrlReturningApkPayloadHeaders_promptsConfirmationBeforeWritingBytes() = runTest {
        val sink = RecordingSink()
        val outcome = executeVerifiedDownload(
            initialDownload = pending("https://safe.example/get", "get"),
            userConfirmed = false,
            scanUrl = { url -> scanResult(url, ScanAction.ALLOW, 0) },
            transport = {
                FakeResponse(
                    statusCode = 200,
                    contentDispositionHeader = """attachment; filename="update.apk"""",
                    contentTypeHeader = DownloadPolicy.APK_MIME_TYPE,
                    body = "APK-DATA".toByteArray(),
                )
            },
            sink = sink,
        )

        assertTrue(outcome is SafeDownloadOutcome.NeedsConfirmation)
        val confirm = (outcome as SafeDownloadOutcome.NeedsConfirmation).download
        assertTrue(confirm.isApkOrXapk)
        assertEquals("update.apk", confirm.fileName)
        assertEquals(0, sink.writeCalls)
    }

    @Test
    fun initialHttpUrl_isRejectedEvenIfScanReturnedAllow() = runTest {
        val sink = RecordingSink()
        var connected = false
        val outcome = executeVerifiedDownload(
            initialDownload = pending("http://example.com/file.pdf", "file.pdf"),
            userConfirmed = true,
            scanUrl = { url -> scanResult(url, ScanAction.ALLOW, 0) },
            transport = {
                connected = true
                FakeResponse(200, body = "NO".toByteArray())
            },
            sink = sink,
        )

        assertTrue(outcome is SafeDownloadOutcome.Blocked)
        assertFalse(connected)
        assertEquals(0, sink.writeCalls)
    }

    @Test
    fun disguisedZipPayload_promptsConfirmationBeforeWritingBytes() = runTest {
        val sink = RecordingSink()
        val disguisedBytes = byteArrayOf(0x50, 0x4B, 0x03, 0x04) + "FAKE-APK-BODY".toByteArray()

        val outcome = executeVerifiedDownload(
            initialDownload = pending("https://safe.example/get", "update.bin"),
            userConfirmed = false,
            scanUrl = { url -> scanResult(url, ScanAction.ALLOW, 0) },
            transport = {
                FakeResponse(
                    statusCode = 200,
                    contentDispositionHeader = """attachment; filename="update.bin"""",
                    contentTypeHeader = "application/octet-stream",
                    body = disguisedBytes,
                )
            },
            sink = sink,
        )

        assertTrue(outcome is SafeDownloadOutcome.NeedsConfirmation)
        val confirm = (outcome as SafeDownloadOutcome.NeedsConfirmation).download
        assertTrue(confirm.isApkOrXapk)
        assertEquals("update.bin", confirm.fileName)
        assertEquals("application/octet-stream", confirm.mimeType)
        assertTrue(confirm.scanResult.suspiciousIndicators.any { it.contains("PK\\x03\\x04") })
        assertEquals(0, sink.writeCalls)
    }

    @Test
    fun benignDocxWithZipSignature_completesAndPreservesExactPrefixAndBodyBytes() = runTest {
        val sink = RecordingSink()
        val docxMime = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        val docxBytes = byteArrayOf(0x50, 0x4B, 0x03, 0x04) + "DOCX-PAYLOAD-BYTES-12345".toByteArray()

        val outcome = executeVerifiedDownload(
            initialDownload = pending("https://safe.example/notes.docx", "notes.docx"),
            userConfirmed = false,
            scanUrl = { url -> scanResult(url, ScanAction.ALLOW, 0) },
            transport = {
                FakeResponse(
                    statusCode = 200,
                    contentDispositionHeader = """attachment; filename="notes.docx"""",
                    contentTypeHeader = docxMime,
                    body = docxBytes,
                )
            },
            sink = sink,
        )

        assertTrue(outcome is SafeDownloadOutcome.Completed)
        assertEquals(1, sink.writeCalls)
        assertEquals("notes.docx", sink.lastFileName)
        assertTrue(docxBytes.contentEquals(sink.lastBytes))
    }

    @Test
    fun openConnectionWithSafeCleanup_disconnectsWhenResponseCodeThrows() {
        var disconnectCalls = 0
        val failingConnection = object : HttpURLConnection(URL("https://example.com/file")) {
            override fun connect() = Unit
            override fun disconnect() {
                disconnectCalls++
            }
            override fun usingProxy(): Boolean = false
            override fun getResponseCode(): Int {
                throw IOException("Simulated header failure")
            }
        }

        var caught: IOException? = null
        try {
            openConnectionWithSafeCleanup(failingConnection)
        } catch (e: IOException) {
            caught = e
        }

        assertTrue(caught != null)
        assertEquals(1, disconnectCalls)
    }

    private fun pending(
        url: String,
        fileName: String,
        action: ScanAction = ScanAction.ALLOW,
    ) = PendingDownload(
        rawUrl = url,
        sanitizedUrl = UrlScanJson.redactForDisplay(url),
        fileName = fileName,
        sourceHost = "safe.example",
        mimeType = "application/pdf",
        isApkOrXapk = false,
        isRiskyExecutable = false,
        scanResult = scanResult(url, action, if (action == ScanAction.WARN) 40 else 0),
    )

    private fun scanResult(url: String, action: ScanAction, score: Int) = UrlScanResult(
        action = action,
        riskLevel = when (action) {
            ScanAction.ALLOW -> "low"
            ScanAction.WARN -> "medium"
            ScanAction.BLOCK -> "critical"
        },
        riskScore = score,
        scheme = "https",
        normalizedHost = "example.com",
        sanitizedUrl = UrlScanJson.redactForDisplay(url),
        hasQueryParams = false,
        suspiciousIndicators = emptyList(),
        explanation = "Test verdict for $action",
        recommendedActions = emptyList(),
        analysisProvider = "rule_based",
        isFallback = false,
        cached = false,
        disclaimer = UrlScanJson.DEFAULT_DISCLAIMER,
    )
}
