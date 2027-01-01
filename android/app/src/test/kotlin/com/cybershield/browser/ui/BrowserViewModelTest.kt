package com.cybershield.browser.ui

import com.cybershield.browser.data.ScanAction
import com.cybershield.browser.data.UrlScanJson
import com.cybershield.browser.data.UrlScanOutcome
import com.cybershield.browser.data.UrlScanRepository
import com.cybershield.browser.data.UrlScanResult
import com.cybershield.browser.security.ClearWebViewDataResult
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

    @Test
    fun clearSessionData_resetsStateRemovesApprovedWarnUrlsAndClearsScanCache() = runTest(testDispatcher) {
        var scanCount = 0
        val vm = BrowserViewModel(
            UrlScanRepository(api = { url, _ ->
                scanCount++
                if (url.contains("warn.example")) {
                    UrlScanOutcome.Success(resultFor(ScanAction.WARN, 40, url))
                } else {
                    UrlScanOutcome.Success(resultFor(ScanAction.ALLOW, 0, url))
                }
            }),
        )
        vm.setDefaultBrowserStatus(true)

        // Confirm a WARN URL so it is added to userConfirmedWarnCanonicals and scan cache.
        vm.submitAddress("https://warn.example/page")
        advanceUntilIdle()
        assertEquals(1, scanCount)
        assertNotNull(vm.uiState.value.pendingWarning)
        vm.proceedPastWarning()
        vm.onTitleChanged("Warning Site")
        vm.updateHistoryState(canGoBack = true, canGoForward = true)
        vm.consumePendingLoad(vm.uiState.value.pendingLoad!!.id)
        assertFalse(vm.shouldInterceptNavigation("https://warn.example/page", isRedirect = false))

        // Wipe session data and scan cache.
        vm.clearSessionData()
        val cleared = vm.uiState.value
        assertTrue(cleared.isHome)
        assertTrue(cleared.isDefaultBrowser)
        assertEquals("", cleared.currentUrl)
        assertEquals("", cleared.addressInput)
        assertEquals("", cleared.pageTitle)
        assertFalse(cleared.canGoBack)
        assertFalse(cleared.canGoForward)
        assertNull(cleared.pendingLoad)
        assertNull(cleared.pendingWarning)
        assertNull(cleared.blockedResult)
        assertNull(cleared.lastScanAction)
        assertNull(cleared.lastScanScore)
        assertNull(cleared.securityNotice)

        // Previously approved WARN URL must be intercepted, freshly scanned, and warned again.
        assertTrue(vm.shouldInterceptNavigation("https://warn.example/page", isRedirect = false))
        advanceUntilIdle()
        assertEquals(2, scanCount)
        assertNotNull(vm.uiState.value.pendingWarning)
        assertNull(vm.uiState.value.pendingLoad)
    }

    @Test
    fun clearBrowsingData_preventsDuplicateRunsAndHandlesSyncErrorSafely() = runTest(testDispatcher) {
        val vm = BrowserViewModel(
            UrlScanRepository(api = { url, _ ->
                UrlScanOutcome.Success(resultFor(ScanAction.ALLOW, 0, url))
            }),
        )
        var clearCalls = 0
        var pendingDone: ((ClearWebViewDataResult) -> Unit)? = null
        val completions = mutableListOf<ClearWebViewDataResult>()

        vm.clearBrowsingData(
            clearWebView = { onDone ->
                clearCalls++
                pendingDone = onDone
            },
            onComplete = { completions.add(it) },
        )
        assertTrue(vm.uiState.value.isClearingBrowsingData)
        // Second invocation while first is still running must be ignored.
        vm.clearBrowsingData(
            clearWebView = { onDone ->
                clearCalls++
                onDone(ClearWebViewDataResult(success = true))
            },
            onComplete = { completions.add(it) },
        )
        advanceUntilIdle()

        assertEquals(1, clearCalls)
        assertTrue(completions.isEmpty())

        pendingDone!!.invoke(ClearWebViewDataResult(success = true, hadCookies = true))
        assertFalse(vm.uiState.value.isClearingBrowsingData)
        assertEquals(1, completions.size)
        assertTrue(completions[0].success)

        // Synchronous exception in clearWebView must reset busy flag and report error.
        vm.clearBrowsingData(
            clearWebView = { throw IllegalStateException("WebView unavailable") },
            onComplete = { completions.add(it) },
        )
        advanceUntilIdle()

        assertFalse(vm.uiState.value.isClearingBrowsingData)
        assertEquals(2, completions.size)
        assertFalse(completions[1].success)
        assertEquals("WebView unavailable", completions[1].errorMessage)
    }

    @Test
    fun backAndForwardNavigation_preservesHistoryWithoutReloadOrRescan() = runTest(testDispatcher) {
        val scanned = mutableListOf<String>()
        val vm = BrowserViewModel(
            UrlScanRepository(api = { url, _ ->
                scanned.add(url)
                UrlScanOutcome.Success(resultFor(ScanAction.ALLOW, 0, url))
            }),
        )
        val commands = mutableListOf<WebViewCommand>()
        val collector = launch { vm.commands.collect { commands.add(it) } }

        // Visit page A, then page B.
        vm.submitAddress("https://a.example/")
        advanceUntilIdle()
        vm.consumePendingLoad(vm.uiState.value.pendingLoad!!.id)
        vm.onPageFinished("https://a.example/", canGoBack = false, canGoForward = false)

        vm.submitAddress("https://b.example/")
        advanceUntilIdle()
        vm.consumePendingLoad(vm.uiState.value.pendingLoad!!.id)
        vm.onPageFinished("https://b.example/", canGoBack = true, canGoForward = false)
        assertEquals(listOf("https://a.example/", "https://b.example/"), scanned)

        // Go Back to A: must NOT stopLoading(), must NOT queue loadUrl(), must NOT rescan.
        vm.goBack()
        advanceUntilIdle()
        vm.setPendingHistoryTarget("https://a.example/")
        assertTrue(commands.last() is WebViewCommand.GoBack)
        assertFalse(vm.onPageStartedIntercept("https://a.example/"))
        advanceUntilIdle()
        assertNull(vm.uiState.value.pendingLoad)
        assertEquals("https://a.example/", vm.uiState.value.currentUrl)
        assertEquals(ScanAction.ALLOW, vm.uiState.value.lastScanAction)
        assertEquals(2, scanned.size)
        vm.onPageFinished("https://a.example/", canGoBack = false, canGoForward = true)
        assertTrue(vm.uiState.value.canGoForward)

        // Go Forward to B: must NOT stopLoading(), must NOT queue loadUrl(), must NOT rescan.
        vm.goForward()
        advanceUntilIdle()
        vm.setPendingHistoryTarget("https://b.example/")
        assertTrue(commands.last() is WebViewCommand.GoForward)
        assertFalse(vm.onPageStartedIntercept("https://b.example/"))
        advanceUntilIdle()
        assertNull(vm.uiState.value.pendingLoad)
        assertEquals("https://b.example/", vm.uiState.value.currentUrl)
        assertEquals(2, scanned.size)

        collector.cancel()
    }

    @Test
    fun backWhenNoHistoryExists_returnsHomeCleanly() = runTest(testDispatcher) {
        val vm = BrowserViewModel(
            UrlScanRepository(api = { url, _ ->
                UrlScanOutcome.Success(resultFor(ScanAction.ALLOW, 0, url))
            }),
        )
        val commands = mutableListOf<WebViewCommand>()
        val collector = launch { vm.commands.collect { commands.add(it) } }

        vm.submitAddress("https://only.example/")
        advanceUntilIdle()
        vm.consumePendingLoad(vm.uiState.value.pendingLoad!!.id)
        vm.onPageFinished("https://only.example/", canGoBack = false, canGoForward = false)

        vm.goBack()
        assertTrue(vm.uiState.value.isHome)
        assertFalse(commands.any { it is WebViewCommand.GoBack })

        collector.cancel()
    }

    @Test
    fun newNavigationAndRedirectsAfterBack_stillReceiveSecurityChecks() = runTest(testDispatcher) {
        val scanned = mutableListOf<String>()
        val vm = BrowserViewModel(
            UrlScanRepository(api = { url, _ ->
                scanned.add(url)
                if (url.contains("evil.example")) {
                    UrlScanOutcome.Success(resultFor(ScanAction.BLOCK, 95, url))
                } else {
                    UrlScanOutcome.Success(resultFor(ScanAction.ALLOW, 0, url))
                }
            }),
        )

        // Visit A then B, go Back to A.
        vm.submitAddress("https://a.example/")
        advanceUntilIdle()
        vm.consumePendingLoad(vm.uiState.value.pendingLoad!!.id)
        vm.onPageFinished("https://a.example/", canGoBack = false, canGoForward = false)

        vm.submitAddress("https://b.example/")
        advanceUntilIdle()
        vm.consumePendingLoad(vm.uiState.value.pendingLoad!!.id)
        vm.onPageFinished("https://b.example/", canGoBack = true, canGoForward = false)

        vm.goBack()
        vm.setPendingHistoryTarget("https://a.example/")
        assertFalse(vm.onPageStartedIntercept("https://a.example/"))
        vm.onPageFinished("https://a.example/", canGoBack = false, canGoForward = true)

        // Mismatched history target (even to a previously approved URL) must still be intercepted.
        vm.onPageFinished("https://b.example/", canGoBack = true, canGoForward = false)
        vm.goBack()
        vm.setPendingHistoryTarget("https://a.example/")
        assertTrue(vm.onPageStartedIntercept("https://evil.example/hijack"))
        advanceUntilIdle()
        assertNotNull(vm.uiState.value.blockedResult)
        assertNull(vm.uiState.value.pendingLoad)

        // Redirect after Back must still be intercepted and blocked.
        assertTrue(vm.shouldInterceptNavigation("https://evil.example/redirect", isRedirect = true))
        advanceUntilIdle()
        assertNotNull(vm.uiState.value.blockedResult)

        // Genuinely new navigation after Back must still be scanned.
        vm.submitAddress("https://new.example/")
        advanceUntilIdle()
        assertTrue(scanned.contains("https://new.example/"))
        assertEquals("https://new.example/", vm.uiState.value.pendingLoad?.url)
    }

    @Test
    fun warnApproval_expiresAfterTtlAndForcesRescan() = runTest(testDispatcher) {
        var nowMs = 1_000L
        var scanCount = 0
        val vm = BrowserViewModel(
            scanRepository = UrlScanRepository(api = { url, _ ->
                scanCount++
                UrlScanOutcome.Success(resultFor(ScanAction.WARN, 45, url))
            }),
            clockMs = { nowMs },
        )

        vm.submitAddress("https://warn-ttl.example/page")
        advanceUntilIdle()
        assertEquals(1, scanCount)
        assertNotNull(vm.uiState.value.pendingWarning)

        vm.proceedPastWarning()
        advanceUntilIdle()
        val firstLoadId = vm.uiState.value.pendingLoad!!.id
        vm.consumePendingLoad(firstLoadId)
        vm.onPageFinished("https://warn-ttl.example/page", canGoBack = false, canGoForward = false)

        // Within TTL, direct non-redirect revisit stays approved.
        nowMs += BrowserViewModel.WARN_APPROVAL_TTL_MS - 1_000L
        assertFalse(vm.shouldInterceptNavigation("https://warn-ttl.example/page", isRedirect = false))
        assertEquals(1, scanCount)

        // Past TTL, approval is purged and navigation must be re-scanned.
        nowMs += 2_000L
        assertTrue(vm.shouldInterceptNavigation("https://warn-ttl.example/page", isRedirect = false))
        advanceUntilIdle()
        assertEquals(2, scanCount)
        assertNotNull(vm.uiState.value.pendingWarning)
    }

    @Test
    fun redirectToPreviouslyWarnedUrl_forcesRescanAndHonorsBlock() = runTest(testDispatcher) {
        var actionToReturn = ScanAction.WARN
        var scanCount = 0
        val vm = BrowserViewModel(
            scanRepository = UrlScanRepository(api = { url, _ ->
                scanCount++
                UrlScanOutcome.Success(resultFor(actionToReturn, if (actionToReturn == ScanAction.BLOCK) 95 else 40, url))
            }),
        )

        vm.submitAddress("https://redirect-warn.example/a")
        advanceUntilIdle()
        vm.proceedPastWarning()
        advanceUntilIdle()
        vm.consumePendingLoad(vm.uiState.value.pendingLoad!!.id)
        vm.onPageFinished("https://redirect-warn.example/a", canGoBack = false, canGoForward = false)

        // Move activeApprovedCanonical away to another page.
        actionToReturn = ScanAction.ALLOW
        vm.submitAddress("https://other.example/")
        advanceUntilIdle()
        vm.consumePendingLoad(vm.uiState.value.pendingLoad!!.id)
        vm.onPageFinished("https://other.example/", canGoBack = true, canGoForward = false)

        // A server redirect back to the previously warned URL must NOT skip scanning.
        actionToReturn = ScanAction.BLOCK
        val beforeRedirectScans = scanCount
        assertTrue(vm.shouldInterceptNavigation("https://redirect-warn.example/a", isRedirect = true))
        advanceUntilIdle()
        assertEquals(beforeRedirectScans + 1, scanCount)
        assertNotNull(vm.uiState.value.blockedResult)
        assertNull(vm.uiState.value.pendingLoad)
    }

    @Test
    fun canonicalForMatch_normalizesSchemeHostDefaultPortsAndFragmentWithoutConflatingPathOrQuery() {
        val vm = BrowserViewModel(
            UrlScanRepository(api = { url, _ -> UrlScanOutcome.Success(resultFor(ScanAction.ALLOW, 0, url)) }),
        )

        assertEquals(
            vm.canonicalForMatch("https://Example.COM/Path?A=1"),
            vm.canonicalForMatch("HTTPS://example.com:443/Path?A=1#top"),
        )
        assertEquals(
            vm.canonicalForMatch("http://Example.COM:80"),
            vm.canonicalForMatch("http://example.com/"),
        )
        assertEquals(
            vm.canonicalForMatch("https://[2001:DB8::1]:443?k=V"),
            vm.canonicalForMatch("https://[2001:db8::1]/?k=V#frag"),
        )
        // Case-sensitive path and query parameters must remain distinct.
        assertFalse(
            vm.canonicalForMatch("https://example.com/Path?A=1") ==
                vm.canonicalForMatch("https://example.com/path?a=1"),
        )
        // Non-default port must remain distinct from default port.
        assertFalse(
            vm.canonicalForMatch("https://example.com:8443/path") ==
                vm.canonicalForMatch("https://example.com/path"),
        )
    }

    @Test
    fun onDownloadRequested_bypassesScanCache() = runTest(testDispatcher) {
        var backendAction = ScanAction.ALLOW
        var scanCount = 0
        val vm = BrowserViewModel(
            UrlScanRepository(api = { url, _ ->
                scanCount++
                UrlScanOutcome.Success(
                    resultFor(backendAction, if (backendAction == ScanAction.BLOCK) 95 else 0, url),
                )
            }),
        )

        // Prime cache with ALLOW verdict.
        vm.submitAddress("https://dl.example/file.pdf")
        advanceUntilIdle()
        assertEquals(1, scanCount)

        // Change backend verdict to BLOCK; download scan MUST bypass cache.
        backendAction = ScanAction.BLOCK
        vm.onDownloadRequested(
            url = "https://dl.example/file.pdf",
            contentDisposition = """attachment; filename="file.pdf"""",
            mimeType = "application/pdf",
        )
        advanceUntilIdle()

        assertEquals(2, scanCount)
        assertNotNull(vm.uiState.value.blockedResult)
        assertNull(vm.uiState.value.pendingDownload)
    }

    @Test
    fun onRenderProcessGone_clearsApprovalsAndReturnsHome() = runTest(testDispatcher) {
        var scanCount = 0
        val vm = BrowserViewModel(
            UrlScanRepository(api = { url, _ ->
                scanCount++
                UrlScanOutcome.Success(resultFor(ScanAction.WARN, 40, url))
            }),
        )

        vm.submitAddress("https://crash.example/page")
        advanceUntilIdle()
        vm.proceedPastWarning()
        advanceUntilIdle()
        vm.consumePendingLoad(vm.uiState.value.pendingLoad!!.id)
        vm.onPageFinished("https://crash.example/page", canGoBack = true, canGoForward = false)

        vm.onRenderProcessGone(didCrash = true)
        assertTrue(vm.uiState.value.isHome)
        assertNull(vm.uiState.value.pendingLoad)
        assertTrue(vm.uiState.value.isNoticeError)

        // Previously approved WARN URL must require fresh scan after renderer crash.
        assertTrue(vm.shouldInterceptNavigation("https://crash.example/page", isRedirect = false))
        advanceUntilIdle()
        assertEquals(2, scanCount)
        assertNotNull(vm.uiState.value.pendingWarning)
    }

    @Test
    fun onPageStartedIntercept_expiredActiveWarnDoesNotShortCircuitAndForcesRescan() = runTest(testDispatcher) {
        var nowMs = 5_000L
        var actionToReturn = ScanAction.WARN
        var scanCount = 0
        val vm = BrowserViewModel(
            scanRepository = UrlScanRepository(api = { url, _ ->
                scanCount++
                UrlScanOutcome.Success(
                    resultFor(actionToReturn, if (actionToReturn == ScanAction.BLOCK) 95 else 45, url),
                )
            }),
            clockMs = { nowMs },
        )

        val targetUrl = "https://warn-onpagestarted.example/page"
        vm.submitAddress(targetUrl)
        advanceUntilIdle()
        assertEquals(1, scanCount)
        vm.proceedPastWarning()
        advanceUntilIdle()
        vm.consumePendingLoad(vm.uiState.value.pendingLoad!!.id)
        vm.onPageFinished(targetUrl, canGoBack = false, canGoForward = false)

        // Advance past TTL and change backend verdict to BLOCK; call onPageStartedIntercept directly.
        nowMs += BrowserViewModel.WARN_APPROVAL_TTL_MS + 1_000L
        actionToReturn = ScanAction.BLOCK
        assertTrue(vm.onPageStartedIntercept(targetUrl))
        advanceUntilIdle()

        assertEquals(2, scanCount)
        assertNotNull(vm.uiState.value.blockedResult)
        assertNull(vm.uiState.value.pendingLoad)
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
