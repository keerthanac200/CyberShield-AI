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
        assertTrue(commands.contains(WebViewCommand.LoadUrl("https://google.com")))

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
        assertFalse(commands.any { it is WebViewCommand.LoadUrl })

        vm.proceedPastWarning()
        advanceUntilIdle()

        assertNull(vm.uiState.value.pendingWarning)
        assertTrue(commands.contains(WebViewCommand.LoadUrl("https://bit.ly/demo")))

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
        assertFalse(commands.any { it is WebViewCommand.LoadUrl })

        // Attempting to proceed must remain a strict no-op for BLOCK verdicts.
        vm.proceedPastWarning()
        advanceUntilIdle()
        assertFalse(commands.any { it is WebViewCommand.LoadUrl })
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
        assertTrue(commands.contains(WebViewCommand.LoadUrl("https://safe.example.com")))

        val intercepted = vm.shouldInterceptNavigation(
            "http://sbi-kyc-verification.xyz/login",
            isRedirect = true,
        )
        assertTrue(intercepted)
        advanceUntilIdle()

        assertNotNull(vm.uiState.value.blockedResult)
        assertFalse(commands.contains(WebViewCommand.LoadUrl("http://sbi-kyc-verification.xyz/login")))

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
        assertFalse(commands.any { it is WebViewCommand.LoadUrl })

        vm.retryPendingScan()
        advanceUntilIdle()

        assertNull(vm.uiState.value.pendingWarning)
        assertTrue(commands.contains(WebViewCommand.LoadUrl("https://example.org")))
        assertEquals(2, calls)

        collector.cancel()
    }

    @Test
    fun tlsError_showsHardBlockOverlay() = runTest(testDispatcher) {
        val vm = BrowserViewModel(
            UrlScanRepository(api = { url, _ ->
                UrlScanOutcome.Success(resultFor(ScanAction.ALLOW, 0, url))
            })
        )

        vm.onSslErrorBlocked("https://expired.badssl.com/")
        assertNotNull(vm.uiState.value.blockedResult)
        assertEquals(ScanAction.BLOCK, vm.uiState.value.blockedResult!!.action)
        assertEquals(100, vm.uiState.value.blockedResult!!.riskScore)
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
        assertTrue(commands.contains(WebViewCommand.LoadUrl("https://safe.example.com")))

        // 2. Redirect to phishing site blocked
        assertTrue(vm.shouldInterceptNavigation("http://evil-kyc.xyz/login", isRedirect = true))
        advanceUntilIdle()
        assertNotNull(vm.uiState.value.blockedResult)
        assertFalse(commands.contains(WebViewCommand.LoadUrl("http://evil-kyc.xyz/login")))

        // 3. Warned site requires user confirmation
        vm.submitAddress("https://short.link/deal")
        advanceUntilIdle()
        assertNotNull(vm.uiState.value.pendingWarning)
        vm.proceedPastWarning()
        advanceUntilIdle()
        assertTrue(commands.contains(WebViewCommand.LoadUrl("https://short.link/deal")))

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
