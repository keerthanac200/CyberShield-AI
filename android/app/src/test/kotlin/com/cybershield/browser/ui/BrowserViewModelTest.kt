package com.cybershield.browser.ui

import com.cybershield.browser.data.ScanAction
import com.cybershield.browser.data.UrlScanJson
import com.cybershield.browser.data.UrlScanOutcome
import com.cybershield.browser.data.UrlScanRepository
import com.cybershield.browser.data.UrlScanResult
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class BrowserViewModelTest {

    private val testDispatcher = StandardTestDispatcher()

    @Before
    fun setUp() {
        Dispatchers.setMain(testDispatcher)
    }

    @After
    fun tearDown() {
        Dispatchers.resetMain()
    }

    @Test
    fun allowVerdict_loadsWebsiteWithoutOverlaysOrLoops() = runTest(testDispatcher) {
        var scanCount = 0
        val vm = BrowserViewModel(
            UrlScanRepository(api = { url, _ ->
                scanCount++
                UrlScanOutcome.Success(resultFor(ScanAction.ALLOW, 0, url))
            })
        )
        val commands = mutableListOf<WebViewCommand>()
        val collector = launch { vm.commands.collect { commands.add(it) } }

        vm.submitAddress("https://google.com")
        advanceUntilIdle()

        assertEquals(1, scanCount)
        assertNull(vm.uiState.value.pendingWarning)
        assertNull(vm.uiState.value.blockedResult)
        assertEquals("https://google.com", vm.uiState.value.pendingLoad?.url)
        val loadId = vm.uiState.value.pendingLoad!!.id
        assertTrue(vm.consumePendingLoad(loadId))
        assertFalse(vm.consumePendingLoad(loadId))
        assertNull(vm.uiState.value.pendingLoad)

        // WebView canonicalizing trailing slash must NOT trigger a duplicate scan loop.
        assertFalse(vm.shouldInterceptNavigation("https://google.com/", isRedirect = false))
        assertFalse(vm.onPageStartedIntercept("https://google.com/"))
        advanceUntilIdle()
        assertEquals(1, scanCount)

        collector.cancel()
    }

    @Test
    fun warnVerdict_requiresExplicitUserConfirmationBeforeLoading() = runTest(testDispatcher) {
        val vm = BrowserViewModel(
            UrlScanRepository(api = { url, _ ->
                UrlScanOutcome.Success(resultFor(ScanAction.WARN, 35, url))
            })
        )
        val commands = mutableListOf<WebViewCommand>()
        val collector = launch { vm.commands.collect { commands.add(it) } }

        vm.submitAddress("https://bit.ly/demo")
        advanceUntilIdle()

        assertNotNull(vm.uiState.value.pendingWarning)
        assertNull(vm.uiState.value.pendingLoad)

        vm.proceedPastWarning()
        advanceUntilIdle()

        assertNull(vm.uiState.value.pendingWarning)
        assertEquals("https://bit.ly/demo", vm.uiState.value.pendingLoad?.url)

        collector.cancel()
    }

    @Test
    fun blockVerdict_preventsNavigationAndCannotBeBypassed() = runTest(testDispatcher) {
        val vm = BrowserViewModel(
            UrlScanRepository(api = { url, _ ->
                UrlScanOutcome.Success(resultFor(ScanAction.BLOCK, 95, url))
            })
        )
        val commands = mutableListOf<WebViewCommand>()
        val collector = launch { vm.commands.collect { commands.add(it) } }

        vm.submitAddress("http://sbi-kyc-verification.xyz/login")
        advanceUntilIdle()

        assertNotNull(vm.uiState.value.blockedResult)
        assertEquals(ScanAction.BLOCK, vm.uiState.value.blockedResult!!.action)
        assertNull(vm.uiState.value.pendingLoad)

        // Attempting to proceed must remain a strict no-op for BLOCK verdicts.
        vm.proceedPastWarning()
        advanceUntilIdle()
        assertNull(vm.uiState.value.pendingLoad)
        assertNotNull(vm.uiState.value.blockedResult)

        collector.cancel()
    }

    @Test
    fun redirectToBlockedSite_isReScannedAndBlocked() = runTest(testDispatcher) {
        val vm = BrowserViewModel(
            UrlScanRepository(api = { url, _ ->
                if (url.contains("sbi-kyc-verification.xyz")) {
                    UrlScanOutcome.Success(resultFor(ScanAction.BLOCK, 95, url))
                } else {
                    UrlScanOutcome.Success(resultFor(ScanAction.ALLOW, 0, url))
                }
            })
        )
        val commands = mutableListOf<WebViewCommand>()
        val collector = launch { vm.commands.collect { commands.add(it) } }

        vm.submitAddress("https://safe.example.com")
        advanceUntilIdle()
        assertEquals("https://safe.example.com", vm.uiState.value.pendingLoad?.url)
        vm.consumePendingLoad(vm.uiState.value.pendingLoad!!.id)

        val intercepted = vm.shouldInterceptNavigation(
            "http://sbi-kyc-verification.xyz/login",
            isRedirect = true,
        )
        assertTrue(intercepted)
        advanceUntilIdle()

        assertNotNull(vm.uiState.value.blockedResult)
        assertNull(vm.uiState.value.pendingLoad)

        collector.cancel()
    }

    @Test
    fun backendUnavailable_showsUnverifiedWarningAndSupportsRetry() = runTest(testDispatcher) {
        var calls = 0
        val vm = BrowserViewModel(
            UrlScanRepository(api = { url, _ ->
                calls++
                if (calls == 1) {
                    UrlScanOutcome.Failure("Backend unreachable")
                } else {
                    UrlScanOutcome.Success(resultFor(ScanAction.ALLOW, 0, url))
                }
            })
        )
        val commands = mutableListOf<WebViewCommand>()
        val collector = launch { vm.commands.collect { commands.add(it) } }

        vm.submitAddress("https://example.org")
        advanceUntilIdle()

        assertNotNull(vm.uiState.value.pendingWarning)
        assertTrue(vm.uiState.value.pendingWarning!!.isBackendUnavailable)
        assertNull(vm.uiState.value.pendingLoad)

        vm.retryPendingScan()
        advanceUntilIdle()

        assertNull(vm.uiState.value.pendingWarning)
        assertEquals("https://example.org", vm.uiState.value.pendingLoad?.url)
        assertEquals(2, calls)

        collector.cancel()
    }

    @Test
    fun tlsError_differentiatesMismatchExpiredUntrustedWithoutFake100Score() = runTest(testDispatcher) {
        val scanned = mutableListOf<String>()
        val vm = BrowserViewModel(
            UrlScanRepository(api = { url, _ ->
                scanned.add(url)
                UrlScanOutcome.Success(resultFor(ScanAction.ALLOW, 0, url))
            })
        )

        // SWAYAM case: SSL_IDMISMATCH (2) on https://www.swayam.gov.in
        vm.onSslErrorBlocked("https://www.swayam.gov.in", primaryError = 2)
        val mismatch = vm.uiState.value.blockedResult
        assertNotNull(mismatch)
        assertEquals(ScanAction.BLOCK, mismatch!!.action)
        assertNull(mismatch.riskScore)
        assertEquals("medium", mismatch.riskLevel)
        assertEquals("local_tls_policy", mismatch.analysisProvider)
        assertTrue(mismatch.explanation.contains("not a confirmed phishing verdict"))
        assertEquals("https://swayam.gov.in", mismatch.alternateSafeUrl)

        // Safe alternate must still go through the normal URL scanner first.
        vm.tryAlternateUrl(mismatch.alternateSafeUrl!!)
        advanceUntilIdle()
        assertEquals(listOf("https://swayam.gov.in"), scanned)
        assertEquals("https://swayam.gov.in", vm.uiState.value.pendingLoad?.url)

        // Expired certificate (1)
        vm.onSslErrorBlocked("https://expired.badssl.com/", primaryError = 1)
        val expired = vm.uiState.value.blockedResult
        assertNotNull(expired)
        assertNull(expired!!.riskScore)
        assertEquals("high", expired.riskLevel)
        assertNull(expired.alternateSafeUrl)
        assertTrue(expired.explanation.contains("expired"))

        // Untrusted / self-signed certificate (3)
        vm.onSslErrorBlocked("https://self-signed.badssl.com/", primaryError = 3)
        val untrusted = vm.uiState.value.blockedResult
        assertNotNull(untrusted)
        assertNull(untrusted!!.riskScore)
        assertTrue(untrusted.explanation.contains("self-signed"))
    }

    @Test
    fun scriptMimeError_onWwwHostSuggestsApexWithoutWeakeningSecurity() = runTest(testDispatcher) {
        val vm = BrowserViewModel(
            UrlScanRepository(api = { url, _ ->
                UrlScanOutcome.Success(resultFor(ScanAction.ALLOW, 0, url))
            })
        )

        vm.handleExternalUrl("https://www.cybercrime.gov.in")
        advanceUntilIdle()
        vm.consumePendingLoad(vm.uiState.value.pendingLoad!!.id)

        vm.onScriptLoadError("A website script failed to load due to a server MIME-type mismatch.")
        assertTrue(vm.uiState.value.isNoticeError)
        val notice = vm.uiState.value.securityNotice.orEmpty()
        assertTrue(notice.contains("www."))
        assertTrue(notice.contains("https://cybercrime.gov.in"))
    }

    @Test
    fun apkDownload_requiresConfirmationAndRedactsQueryParams() = runTest(testDispatcher) {
        val vm = BrowserViewModel(
            UrlScanRepository(api = { url, _ ->
                UrlScanOutcome.Success(resultFor(ScanAction.ALLOW, 0, url))
            })
        )
        val commands = mutableListOf<WebViewCommand>()
        val collector = launch { vm.commands.collect { commands.add(it) } }

        vm.onDownloadRequested(
            url = "https://example.com/download;jsessionid=SECRET_SID/app.apk?token=SECRET_TOK",
            contentDisposition = """attachment; filename="bank_update.apk"""",
            mimeType = "application/vnd.android.package-archive",
        )
        advanceUntilIdle()

        val pending = vm.uiState.value.pendingDownload
        assertNotNull(pending)
        assertTrue(pending!!.isApkOrXapk)
        assertEquals("bank_update.apk", pending.fileName)
        assertFalse(pending.sanitizedUrl.contains("SECRET_SID"))
        assertFalse(pending.sanitizedUrl.contains("SECRET_TOK"))
        assertFalse(commands.any { it is WebViewCommand.StartDownload })

        vm.cancelPendingDownload()
        assertNull(vm.uiState.value.pendingDownload)
        assertFalse(commands.any { it is WebViewCommand.StartDownload })

        collector.cancel()
    }

    @Test
    fun blockedDownloadAndUnsafeSchemes_neverStartDownload() = runTest(testDispatcher) {
        val vm = BrowserViewModel(
            UrlScanRepository(api = { url, _ ->
                UrlScanOutcome.Success(resultFor(ScanAction.BLOCK, 95, url))
            })
        )
        val commands = mutableListOf<WebViewCommand>()
        val collector = launch { vm.commands.collect { commands.add(it) } }

        vm.onDownloadRequested(
            url = "https://evil.xyz/malware.apk",
            contentDisposition = null,
            mimeType = "application/vnd.android.package-archive",
        )
        advanceUntilIdle()

        assertNull(vm.uiState.value.pendingDownload)
        assertNotNull(vm.uiState.value.blockedResult)
        vm.confirmPendingDownload()
        assertFalse(commands.any { it is WebViewCommand.StartDownload })

        vm.onDownloadRequested(
            url = "blob:https://example.com/local-id",
            contentDisposition = null,
            mimeType = "application/octet-stream",
        )
        advanceUntilIdle()
        assertFalse(commands.any { it is WebViewCommand.StartDownload })

        collector.cancel()
    }

    @Test
    fun combinedNavigationWarningBlockingAndDownloadFlow() = runTest(testDispatcher) {
        val vm = BrowserViewModel(
            UrlScanRepository(api = { url, _ ->
                when {
                    url.contains("evil-kyc.xyz") -> UrlScanOutcome.Success(resultFor(ScanAction.BLOCK, 98, url))
                    url.contains("short.link") -> UrlScanOutcome.Success(resultFor(ScanAction.WARN, 35, url))
                    url.endsWith(".apk") -> UrlScanOutcome.Success(resultFor(ScanAction.ALLOW, 10, url))
                    else -> UrlScanOutcome.Success(resultFor(ScanAction.ALLOW, 0, url))
                }
            })
        )
        val commands = mutableListOf<WebViewCommand>()
        val collector = launch { vm.commands.collect { commands.add(it) } }

        // 1. Safe site allowed
        vm.submitAddress("https://safe.example.com")
        advanceUntilIdle()
        assertEquals("https://safe.example.com", vm.uiState.value.pendingLoad?.url)
        vm.consumePendingLoad(vm.uiState.value.pendingLoad!!.id)

        // 2. Redirect to phishing site blocked
        assertTrue(vm.shouldInterceptNavigation("http://evil-kyc.xyz/login", isRedirect = true))
        advanceUntilIdle()
        assertNotNull(vm.uiState.value.blockedResult)
        assertNull(vm.uiState.value.pendingLoad)

        // 3. Warned site requires user confirmation
        vm.submitAddress("https://short.link/deal")
        advanceUntilIdle()
        assertNotNull(vm.uiState.value.pendingWarning)
        vm.proceedPastWarning()
        advanceUntilIdle()
        assertEquals("https://short.link/deal", vm.uiState.value.pendingLoad?.url)
        vm.consumePendingLoad(vm.uiState.value.pendingLoad!!.id)

        // 4. APK download requires confirmation then starts safely; failure reported gracefully
        vm.onDownloadRequested(
            url = "https://safe.example.com/tool.apk",
            contentDisposition = null,
            mimeType = "application/vnd.android.package-archive",
        )
        advanceUntilIdle()
        assertNotNull(vm.uiState.value.pendingDownload)
        vm.confirmPendingDownload()
        advanceUntilIdle()
        assertTrue(commands.any { it is WebViewCommand.StartDownload })

        vm.onDownloadEnqueueResult("tool.apk", success = false, errorMessage = "Storage unavailable")
        assertTrue(vm.uiState.value.isNoticeError)
        assertTrue(vm.uiState.value.securityNotice!!.contains("Download failed"))

        collector.cancel()
    }

    @Test
    fun externalHttpsAllow_scansFirstAndBuffersLoadUntilWebViewAttaches() = runTest(testDispatcher) {
        var scanCount = 0
        val vm = BrowserViewModel(
            UrlScanRepository(api = { url, _ ->
                scanCount++
                UrlScanOutcome.Success(resultFor(ScanAction.ALLOW, 0, url))
            })
        )

        vm.handleExternalUrl("https://www.wikipedia.org/wiki/Security")
        assertTrue(vm.uiState.value.isScanning)
        assertNull(vm.uiState.value.pendingLoad)

        advanceUntilIdle()

        assertEquals(1, scanCount)
        assertFalse(vm.uiState.value.isScanning)
        val pending = vm.uiState.value.pendingLoad
        assertNotNull(pending)
        assertEquals("https://www.wikipedia.org/wiki/Security", pending!!.url)

        // Simulates WebView attaching later and consuming the buffered command exactly once.
        assertTrue(vm.consumePendingLoad(pending.id))
        assertFalse(vm.consumePendingLoad(pending.id))
        assertNull(vm.uiState.value.pendingLoad)
    }

    @Test
    fun externalHttpsWarn_requiresConfirmationAndForcesFreshScanOnReopen() = runTest(testDispatcher) {
        var scanCount = 0
        val vm = BrowserViewModel(
            UrlScanRepository(api = { url, _ ->
                scanCount++
                UrlScanOutcome.Success(resultFor(ScanAction.WARN, 40, url))
            })
        )

        vm.handleExternalUrl("https://bit.ly/ext-warn")
        advanceUntilIdle()

        assertEquals(1, scanCount)
        assertNotNull(vm.uiState.value.pendingWarning)
        assertNull(vm.uiState.value.pendingLoad)

        vm.proceedPastWarning()
        val firstLoad = vm.uiState.value.pendingLoad
        assertNotNull(firstLoad)
        assertEquals("https://bit.ly/ext-warn", firstLoad!!.url)
        vm.consumePendingLoad(firstLoad.id)

        // Reopening the exact same URL from another app must force a fresh scan & warning.
        vm.handleExternalUrl("https://bit.ly/ext-warn")
        advanceUntilIdle()

        assertEquals(2, scanCount)
        assertNotNull(vm.uiState.value.pendingWarning)
        assertNull(vm.uiState.value.pendingLoad)
    }

    @Test
    fun externalHttpsBlock_preventsLoadAndCannotBeBypassed() = runTest(testDispatcher) {
        val vm = BrowserViewModel(
            UrlScanRepository(api = { url, _ ->
                UrlScanOutcome.Success(resultFor(ScanAction.BLOCK, 98, url))
            })
        )

        vm.handleExternalUrl("https://phishing-bank-login.xyz/kyc")
        advanceUntilIdle()

        assertNotNull(vm.uiState.value.blockedResult)
        assertEquals(ScanAction.BLOCK, vm.uiState.value.blockedResult!!.action)
        assertNull(vm.uiState.value.pendingLoad)

        vm.proceedPastWarning()
        advanceUntilIdle()
        assertNull(vm.uiState.value.pendingLoad)
        assertNotNull(vm.uiState.value.blockedResult)
    }

    @Test
    fun externalHttpUrl_isScannedFirstAndCleartextFailureExplainsPolicyWithoutUpgrade() = runTest(testDispatcher) {
        val scannedUrls = mutableListOf<String>()
        val vm = BrowserViewModel(
            UrlScanRepository(api = { url, _ ->
                scannedUrls.add(url)
                UrlScanOutcome.Success(resultFor(ScanAction.ALLOW, 0, url))
            })
        )

        vm.handleExternalUrl("http://example.com/info?token=SECRET_TOKEN")
        advanceUntilIdle()

        assertEquals(listOf("http://example.com/info?token=SECRET_TOKEN"), scannedUrls)
        // Must NOT silently upgrade HTTP to HTTPS.
        assertEquals("http://example.com/info?token=SECRET_TOKEN", vm.uiState.value.pendingLoad?.url)
        vm.consumePendingLoad(vm.uiState.value.pendingLoad!!.id)

        // Simulate Android WebView rejecting cleartext HTTP due to usesCleartextTraffic=false.
        vm.onLoadError("net::ERR_CLEARTEXT_NOT_PERMITTED", "http://example.com/info?token=SECRET_TOKEN")
        val blocked = vm.uiState.value.blockedResult
        assertNotNull(blocked)
        assertEquals("local_cleartext_policy", blocked!!.analysisProvider)
        assertTrue(blocked.explanation.contains("ERR_CLEARTEXT_NOT_PERMITTED"))
        assertTrue(blocked.explanation.contains("does not silently upgrade"))
        assertFalse(blocked.sanitizedUrl.contains("SECRET_TOKEN"))
        assertNull(vm.uiState.value.pendingLoad)
    }

    @Test
    fun externalNullBlankAndBareText_areBlockedLocallyWithoutSearchOrScan() = runTest(testDispatcher) {
        var scanCount = 0
        val vm = BrowserViewModel(
            UrlScanRepository(api = { url, _ ->
                scanCount++
                UrlScanOutcome.Success(resultFor(ScanAction.ALLOW, 0, url))
            })
        )

        val invalidInputs = listOf(null, "", "   ", "hello world search query", "example.com")
        for (input in invalidInputs) {
            vm.handleExternalUrl(input)
            advanceUntilIdle()
            assertEquals("Must not scan invalid external input: $input", 0, scanCount)
            assertNotNull("Must block invalid external input: $input", vm.uiState.value.blockedResult)
            assertNull("Must not queue load for: $input", vm.uiState.value.pendingLoad)
        }
    }

    @Test
    fun externalDangerousSchemes_areBlockedLocallyWithoutScan() = runTest(testDispatcher) {
        var scanCount = 0
        val vm = BrowserViewModel(
            UrlScanRepository(api = { url, _ ->
                scanCount++
                UrlScanOutcome.Success(resultFor(ScanAction.ALLOW, 0, url))
            })
        )

        val dangerous = listOf(
            "javascript:alert(1)",
            "file:///etc/passwd",
            "content://com.example.provider/secret",
            "intent://scan/#Intent;scheme=http;end",
            "tel:100",
            "upi://pay?pa=scammer@upi&am=5000",
        )
        for (uri in dangerous) {
            vm.handleExternalUrl(uri)
            advanceUntilIdle()
            assertEquals("Must not scan scheme URI: $uri", 0, scanCount)
            val blocked = vm.uiState.value.blockedResult
            assertNotNull("Must block scheme URI: $uri", blocked)
            assertEquals(ScanAction.BLOCK, blocked!!.action)
            assertNull(vm.uiState.value.pendingLoad)
            assertFalse("Raw payload must be redacted", blocked.sanitizedUrl.contains("scammer@upi"))
        }
    }

    @Test
    fun externalBidiAndControlChars_areBlockedLocallyWithoutScan() = runTest(testDispatcher) {
        var scanCount = 0
        val vm = BrowserViewModel(
            UrlScanRepository(api = { url, _ ->
                scanCount++
                UrlScanOutcome.Success(resultFor(ScanAction.ALLOW, 0, url))
            })
        )

        val badUrls = listOf(
            "https://example.com/\u202Efdp.exe",
            "https://example.com/\nInjected-Header: 1",
            "https://example.com/\u0000path",
        )
        for (url in badUrls) {
            vm.handleExternalUrl(url)
            advanceUntilIdle()
            assertEquals("Must not scan unsafe URL", 0, scanCount)
            assertNotNull(vm.uiState.value.blockedResult)
            assertNull(vm.uiState.value.pendingLoad)
        }
    }

    private fun resultFor(action: ScanAction, score: Int, url: String) = UrlScanResult(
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
        explanation = "Test explanation",
        recommendedActions = emptyList(),
        analysisProvider = "rule_based",
        isFallback = false,
        cached = false,
        disclaimer = UrlScanJson.DEFAULT_DISCLAIMER,
    )
}
