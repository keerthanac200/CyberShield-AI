package com.cybershield.browser.ui

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.cybershield.browser.BuildConfig
import com.cybershield.browser.data.HttpUrlScannerClient
import com.cybershield.browser.data.ScanAction
import com.cybershield.browser.data.UrlScanJson
import com.cybershield.browser.data.UrlScanRepository
import com.cybershield.browser.data.UrlScanResult
import com.cybershield.browser.security.ClearWebViewDataResult
import com.cybershield.browser.security.DownloadDecision
import com.cybershield.browser.security.DownloadPolicy
import com.cybershield.browser.security.PendingDownload
import com.cybershield.browser.security.SafeDownloadOutcome
import com.cybershield.browser.security.SafeWebViewCallbacks
import com.cybershield.browser.security.UrlPolicy
import com.cybershield.browser.ui.state.BrowserUiState
import com.cybershield.browser.ui.state.PendingLoadRequest
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import java.util.concurrent.atomic.AtomicBoolean

/**
 * One-shot commands issued from ViewModel to the hosted Android WebView.
 */
sealed interface WebViewCommand {
    data class StartDownload(
        val download: PendingDownload,
        val userConfirmed: Boolean = false,
    ) : WebViewCommand
    data object GoBack : WebViewCommand
    data object GoForward : WebViewCommand
    data object Reload : WebViewCommand
    data object Stop : WebViewCommand
}

/**
 * Manages browser navigation state, pre-load URL scanning, redirect re-checks,
 * and WARN / BLOCK gating without duplicate scan loops.
 */
class BrowserViewModel(
    private val scanRepository: UrlScanRepository = UrlScanRepository(
        HttpUrlScannerClient(BuildConfig.URL_SCAN_ENDPOINT),
    ),
    private val clockMs: () -> Long = System::currentTimeMillis,
) : ViewModel(), SafeWebViewCallbacks {

    private val _uiState = MutableStateFlow(BrowserUiState())
    val uiState: StateFlow<BrowserUiState> = _uiState.asStateFlow()

    private val _commands = MutableSharedFlow<WebViewCommand>(extraBufferCapacity = 8)
    val commands: SharedFlow<WebViewCommand> = _commands.asSharedFlow()

    private var scanJob: Job? = null
    private var downloadScanJob: Job? = null
    private var nextLoadId: Long = 0L
    private var activeApprovedCanonical: String? = null
    private var oneTimeApprovedCanonical: String? = null
    private val userConfirmedWarnCanonicals = object : LinkedHashMap<String, Long>(16, 0.75f, true) {
        override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, Long>?): Boolean {
            return size > MAX_WARN_APPROVAL_ENTRIES
        }
    }
    private val sessionApprovedVerdicts = object : LinkedHashMap<String, Pair<ScanAction, Int?>>(16, 0.75f, true) {
        override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, Pair<ScanAction, Int?>>?): Boolean {
            return size > MAX_SESSION_APPROVED_ENTRIES
        }
    }
    private var pendingHistoryNavigation = false
    private var pendingHistoryCanonical: String? = null
    private var activeScanCanonical: String? = null

    fun setDefaultBrowserStatus(isDefault: Boolean) {
        _uiState.update { it.copy(isDefaultBrowser = isDefault) }
    }

    /**
     * Atomically consumes a buffered URL load request once WebView is attached,
     * preventing both cold-start dropped loads and duplicate load calls.
     */
    fun consumePendingLoad(id: Long): Boolean {
        var consumed = false
        _uiState.update { state ->
            if (state.pendingLoad?.id == id) {
                consumed = true
                state.copy(pendingLoad = null)
            } else {
                state
            }
        }
        return consumed
    }

    /**
     * Safe entry point for external ACTION_VIEW intents from other Android apps.
     * - Strictly accepts only explicit HTTP/HTTPS URLs (never falls back to Google Search).
     * - Blocks malformed, empty, dangerous, external-app, and BiDi/control-char inputs locally.
     * - Always forces a fresh backend scan (`forceRescan = true`) before WebView navigation.
     */
    fun handleExternalUrl(rawUrl: String?) {
        val candidate = rawUrl?.trim().orEmpty()
        if (candidate.isEmpty()) {
            showLocalBlock(
                url = "",
                reason = "External link was empty or missing a valid web address.",
                scheme = "",
            )
            return
        }

        when (val check = UrlPolicy.checkNavigationScheme(candidate)) {
            is UrlPolicy.InputResolution.LoadUrl -> {
                userConfirmedWarnCanonicals.remove(canonicalForMatch(check.url))
                startScanAndNavigate(check.url, forceRescan = true)
            }

            is UrlPolicy.InputResolution.Blocked -> {
                showLocalBlock(
                    url = candidate,
                    reason = check.reason,
                    scheme = check.scheme,
                )
            }
        }
    }

    fun onAddressInputChanged(value: String) {
        _uiState.update { it.copy(addressInput = value) }
    }

    fun submitAddress(overrideInput: String? = null) {
        val raw = overrideInput ?: _uiState.value.addressInput
        when (val result = UrlPolicy.resolveInput(raw)) {
            is UrlPolicy.InputResolution.LoadUrl -> {
                startScanAndNavigate(result.url, forceRescan = false)
            }

            is UrlPolicy.InputResolution.Blocked -> {
                showLocalBlock(
                    url = raw,
                    reason = result.reason,
                    scheme = result.scheme,
                )
            }
        }
    }

    /**
     * Grants a strict one-time navigation approval for a WARN verdict ONLY.
     * BLOCK verdicts can never be bypassed.
     */
    fun proceedPastWarning() {
        val state = _uiState.value
        val warning = state.pendingWarning ?: return
        if (warning.action != ScanAction.WARN) return

        val rawUrl = state.pendingWarningRawUrl
        if (UrlPolicy.checkNavigationScheme(rawUrl) !is UrlPolicy.InputResolution.LoadUrl) {
            showLocalBlock(
                url = rawUrl,
                reason = "Blocked unsafe URI scheme. Warning bypass is only allowed for HTTP/HTTPS pages.",
                scheme = UrlPolicy.extractScheme(rawUrl),
            )
            return
        }

        val canonical = canonicalForMatch(rawUrl)
        pruneExpiredWarnApprovals()
        userConfirmedWarnCanonicals[canonical] = clockMs() + WARN_APPROVAL_TTL_MS
        activeApprovedCanonical = canonical
        oneTimeApprovedCanonical = canonical

        _uiState.update {
            it.copy(
                addressInput = rawUrl,
                currentUrl = rawUrl,
                isHome = false,
                isScanning = false,
                isLoading = true,
                progress = 5,
                pendingLoad = PendingLoadRequest(id = ++nextLoadId, url = rawUrl),
                pendingWarning = null,
                pendingWarningRawUrl = "",
                pendingDownload = null,
                blockedResult = null,
                securityNotice = "Proceeding after warning acknowledgement.",
                isNoticeError = false,
                lastScanAction = ScanAction.WARN,
                lastScanScore = warning.riskScore,
            )
        }
    }

    fun retryPendingScan() {
        val pendingUrl = _uiState.value.pendingWarningRawUrl
        if (pendingUrl.isNotBlank()) {
            startScanAndNavigate(pendingUrl, forceRescan = true)
        }
    }

    /**
     * Intercepts WebView download requests, reuses the URL scanner, blocks unsafe/BLOCK
     * downloads immediately, and requires explicit confirmation for APK/XAPK/risky/warned files.
     */
    fun onDownloadRequested(
        url: String,
        contentDisposition: String?,
        mimeType: String?,
    ) {
        val urlCheck = DownloadPolicy.validateDownloadUrl(url)
        if (urlCheck is UrlPolicy.InputResolution.Blocked) {
            showLocalBlock(
                url = url,
                reason = urlCheck.reason,
                scheme = urlCheck.scheme,
            )
            return
        }

        val cleanMime = mimeType?.trim().orEmpty()
        val fileName = DownloadPolicy.sanitizeFileName(url, contentDisposition, cleanMime)
        val sourceHost = DownloadPolicy.extractSourceHost(_uiState.value.currentUrl, url)
        val isApk = DownloadPolicy.isApkOrXapk(url, fileName, cleanMime)
        val isRiskyExec = DownloadPolicy.isRiskyExecutable(url, fileName)

        downloadScanJob?.cancel()
        _uiState.update {
            it.copy(
                securityNotice = "Checking download safety for $fileName…",
                isNoticeError = false,
            )
        }

        downloadScanJob = viewModelScope.launch {
            val scanResult = scanRepository.scanUrl(url, includeAi = false, bypassCache = true)
            val pending = PendingDownload(
                rawUrl = url,
                sanitizedUrl = scanResult.sanitizedUrl.ifBlank { UrlScanJson.redactForDisplay(url) },
                fileName = fileName,
                sourceHost = sourceHost,
                mimeType = cleanMime,
                isApkOrXapk = isApk,
                isRiskyExecutable = isRiskyExec,
                scanResult = scanResult,
            )

            when (val decision = DownloadPolicy.decideDownload(url, scanResult, isApk, isRiskyExec)) {
                is DownloadDecision.Block -> {
                    _uiState.update {
                        it.copy(
                            pendingDownload = null,
                            blockedResult = scanResult.copy(action = ScanAction.BLOCK),
                            lastScanAction = ScanAction.BLOCK,
                            lastScanScore = scanResult.riskScore,
                            securityNotice = decision.reason,
                            isNoticeError = true,
                        )
                    }
                }

                DownloadDecision.Confirm -> {
                    _uiState.update {
                        it.copy(
                            pendingDownload = pending,
                            securityNotice = null,
                            isNoticeError = false,
                        )
                    }
                }

                DownloadDecision.AllowSafe -> {
                    _uiState.update {
                        it.copy(
                            pendingDownload = null,
                            securityNotice = "Starting download: $fileName",
                            isNoticeError = false,
                        )
                    }
                    _commands.tryEmit(WebViewCommand.StartDownload(pending))
                }
            }
        }
    }

    /**
     * Enqueues a pending download ONLY after explicit user confirmation and
     * verifying it is not a BLOCK verdict or unsupported scheme.
     */
    fun confirmPendingDownload() {
        val pending = _uiState.value.pendingDownload ?: return
        if (pending.scanResult.action == ScanAction.BLOCK ||
            !DownloadPolicy.isSupportedDownloadScheme(pending.rawUrl)
        ) {
            _uiState.update {
                it.copy(
                    pendingDownload = null,
                    securityNotice = "Download blocked: unsafe URL or BLOCK verdict cannot be bypassed.",
                    isNoticeError = true,
                )
            }
            return
        }

        val notice = if (pending.isApkOrXapk) {
            "Downloading ${pending.fileName}. CyberShield will not install it automatically."
        } else {
            "Downloading ${pending.fileName} to Downloads."
        }
        _uiState.update {
            it.copy(
                pendingDownload = null,
                securityNotice = notice,
                isNoticeError = false,
            )
        }
        _commands.tryEmit(WebViewCommand.StartDownload(pending, userConfirmed = true))
    }

    suspend fun scanDownloadTarget(url: String): UrlScanResult =
        scanRepository.scanUrl(url, includeAi = false)

    fun onDownloadOutcome(outcome: SafeDownloadOutcome) {
        when (outcome) {
            is SafeDownloadOutcome.Completed -> {
                _uiState.update {
                    it.copy(
                        securityNotice = "Downloaded ${outcome.saved.fileName} to ${outcome.saved.locationLabel} (auto-install disabled).",
                        isNoticeError = false,
                    )
                }
            }

            is SafeDownloadOutcome.Blocked -> {
                val blocked = outcome.scanResult?.copy(action = ScanAction.BLOCK)
                    ?: UrlScanResult(
                        action = ScanAction.BLOCK,
                        riskLevel = "high",
                        riskScore = null,
                        scheme = "",
                        normalizedHost = "",
                        sanitizedUrl = "[BLOCKED_DOWNLOAD]",
                        hasQueryParams = false,
                        suspiciousIndicators = listOf(outcome.reason),
                        explanation = outcome.reason,
                        recommendedActions = listOf(
                            "Downloads are restricted to verified HTTPS destinations with at most 5 redirects.",
                        ),
                        analysisProvider = "local_download_policy",
                        isFallback = false,
                        cached = false,
                        disclaimer = UrlScanJson.DEFAULT_DISCLAIMER,
                    )
                _uiState.update {
                    it.copy(
                        pendingDownload = null,
                        blockedResult = blocked,
                        lastScanAction = ScanAction.BLOCK,
                        lastScanScore = blocked.riskScore,
                        securityNotice = outcome.reason,
                        isNoticeError = true,
                    )
                }
            }

            is SafeDownloadOutcome.NeedsConfirmation -> {
                _uiState.update {
                    it.copy(
                        pendingDownload = outcome.download,
                        securityNotice = null,
                        isNoticeError = false,
                    )
                }
            }

            is SafeDownloadOutcome.Failed -> {
                _uiState.update {
                    it.copy(
                        securityNotice = "Download failed for ${outcome.fileName}: ${outcome.reason}",
                        isNoticeError = true,
                    )
                }
            }
        }
    }

    fun cancelPendingDownload() {
        _uiState.update {
            it.copy(
                pendingDownload = null,
                securityNotice = "Download cancelled.",
                isNoticeError = false,
            )
        }
    }

    fun onDownloadEnqueueResult(fileName: String, success: Boolean, errorMessage: String? = null) {
        _uiState.update {
            if (success) {
                it.copy(
                    securityNotice = "Saved to download queue: $fileName (auto-install disabled).",
                    isNoticeError = false,
                )
            } else {
                it.copy(
                    securityNotice = "Download failed for $fileName: ${errorMessage ?: "Unable to save file."}",
                    isNoticeError = true,
                )
            }
        }
    }

    /**
     * Clears all in-memory browser session state and the URL scan cache so no
     * previously approved or warned URL can bypass future security scans.
     */
    suspend fun clearSessionData() {
        cancelActiveScan()
        activeApprovedCanonical = null
        oneTimeApprovedCanonical = null
        userConfirmedWarnCanonicals.clear()
        sessionApprovedVerdicts.clear()
        clearPendingHistoryNavigation()
        _commands.tryEmit(WebViewCommand.Stop)
        scanRepository.clearCache()
        _uiState.update { state ->
            BrowserUiState(
                isDefaultBrowser = state.isDefaultBrowser,
                isClearingBrowsingData = state.isClearingBrowsingData,
            )
        }
    }

    /**
     * Coordinates a single non-overlapping Clear Browsing Data operation:
     * resets session state and scan cache, clears WebView data asynchronously,
     * and invokes [onComplete] only after cookie deletion finishes.
     */
    fun clearBrowsingData(
        clearWebView: (onComplete: (ClearWebViewDataResult) -> Unit) -> Unit,
        onComplete: (ClearWebViewDataResult) -> Unit = {},
    ) {
        var started = false
        _uiState.update { state ->
            if (state.isClearingBrowsingData) {
                state
            } else {
                started = true
                state.copy(isClearingBrowsingData = true)
            }
        }
        if (!started) return

        val finished = AtomicBoolean(false)
        fun finish(result: ClearWebViewDataResult) {
            if (finished.compareAndSet(false, true)) {
                _uiState.update { it.copy(isClearingBrowsingData = false) }
                onComplete(result)
            }
        }

        viewModelScope.launch {
            try {
                clearSessionData()
            } catch (t: Throwable) {
                finish(
                    ClearWebViewDataResult(
                        success = false,
                        errorMessage = t.message?.takeIf(String::isNotBlank)
                            ?: "Unable to clear browser session data.",
                    ),
                )
                return@launch
            }

            try {
                clearWebView { result -> finish(result) }
            } catch (t: Throwable) {
                finish(
                    ClearWebViewDataResult(
                        success = false,
                        errorMessage = t.message?.takeIf(String::isNotBlank)
                            ?: "Unable to clear local browsing data.",
                    ),
                )
            }
        }
    }

    fun goHome() {
        cancelActiveScan()
        activeApprovedCanonical = null
        oneTimeApprovedCanonical = null
        userConfirmedWarnCanonicals.clear()
        sessionApprovedVerdicts.clear()
        clearPendingHistoryNavigation()
        _commands.tryEmit(WebViewCommand.Stop)
        _uiState.update {
            it.copy(
                addressInput = "",
                isHome = true,
                isLoading = false,
                isScanning = false,
                scanningUrl = "",
                progress = 0,
                pageTitle = "",
                pendingLoad = null,
                pendingWarning = null,
                pendingWarningRawUrl = "",
                pendingDownload = null,
                blockedResult = null,
                lastScanAction = null,
                lastScanScore = null,
                securityNotice = null,
                isNoticeError = false,
            )
        }
    }

    fun goBack() {
        val state = _uiState.value
        if (state.pendingDownload != null) {
            cancelPendingDownload()
            return
        }
        if (state.pendingWarning != null || state.blockedResult != null) {
            cancelActiveScan()
            _uiState.update {
                it.copy(
                    pendingWarning = null,
                    pendingWarningRawUrl = "",
                    blockedResult = null,
                    isScanning = false,
                    scanningUrl = "",
                    isLoading = false,
                    isHome = it.currentUrl.isBlank() || it.lastScanAction == ScanAction.BLOCK,
                )
            }
            return
        }
        if (state.isScanning) {
            cancelActiveScan()
            _uiState.update {
                it.copy(
                    isScanning = false,
                    scanningUrl = "",
                    isLoading = false,
                    isHome = it.currentUrl.isBlank(),
                )
            }
            return
        }
        if (!state.isHome && state.canGoBack) {
            pendingHistoryNavigation = true
            pendingHistoryCanonical = null
            _commands.tryEmit(WebViewCommand.GoBack)
        } else if (!state.isHome) {
            goHome()
        }
    }

    fun goForward() {
        val state = _uiState.value
        if (!state.isHome && state.pendingWarning == null && state.blockedResult == null && state.canGoForward) {
            pendingHistoryNavigation = true
            pendingHistoryCanonical = null
            _commands.tryEmit(WebViewCommand.GoForward)
        }
    }

    /**
     * Pins the exact destination URL read from WebView's back/forward list just
     * before `webView.goBack()` / `webView.goForward()` executes so an unrelated
     * page-initiated navigation cannot consume the pending history step.
     */
    fun setPendingHistoryTarget(url: String?) {
        val cleaned = url?.trim().orEmpty()
        pendingHistoryNavigation = cleaned.isNotEmpty()
        pendingHistoryCanonical = cleaned.takeIf(String::isNotEmpty)?.let(::canonicalForMatch)
    }

    fun clearPendingHistoryNavigation() {
        pendingHistoryNavigation = false
        pendingHistoryCanonical = null
    }

    fun refreshOrStop() {
        val state = _uiState.value
        if (state.isHome) return
        if (state.isScanning) {
            cancelActiveScan()
            _uiState.update { it.copy(isScanning = false, scanningUrl = "", isLoading = false, progress = 0) }
            return
        }
        if (state.isLoading) {
            _commands.tryEmit(WebViewCommand.Stop)
            _uiState.update { it.copy(isLoading = false, progress = 0) }
        } else if (state.currentUrl.isNotBlank() && state.blockedResult == null) {
            startScanAndNavigate(state.currentUrl, forceRescan = true)
        }
    }

    fun dismissNotice() {
        _uiState.update { it.copy(securityNotice = null, isNoticeError = false) }
    }

    fun updateHistoryState(canGoBack: Boolean, canGoForward: Boolean) {
        _uiState.update { it.copy(canGoBack = canGoBack, canGoForward = canGoForward) }
    }

    override fun shouldInterceptNavigation(url: String, isRedirect: Boolean): Boolean {
        val check = UrlPolicy.checkNavigationScheme(url)
        if (check is UrlPolicy.InputResolution.Blocked) {
            showLocalBlock(url, check.reason, check.scheme)
            return true
        }

        val canonical = canonicalForMatch(url)
        if (canonical == oneTimeApprovedCanonical) {
            oneTimeApprovedCanonical = null
            return false
        }
        val wasActiveWarn = canonical == activeApprovedCanonical &&
            _uiState.value.lastScanAction == ScanAction.WARN
        val approvedWarn = isWarnApproved(canonical)
        val activeWarnExpired = wasActiveWarn && !approvedWarn
        if (activeWarnExpired) {
            activeApprovedCanonical = null
        }
        if (!isRedirect && (canonical == activeApprovedCanonical || approvedWarn)) {
            return false
        }
        if (isRedirect && canonical == activeApprovedCanonical) {
            return false
        }

        // Prevent duplicate concurrent scan loops for the same pending URL.
        if (canonical == activeScanCanonical && _uiState.value.isScanning) {
            return true
        }

        clearPendingHistoryNavigation()
        startScanAndNavigate(url, forceRescan = isRedirect || activeWarnExpired)
        return true
    }

    override fun onPageStartedIntercept(url: String): Boolean {
        val check = UrlPolicy.checkNavigationScheme(url)
        if (check is UrlPolicy.InputResolution.Blocked) {
            clearPendingHistoryNavigation()
            showLocalBlock(url, check.reason, check.scheme)
            return true
        }

        val canonical = canonicalForMatch(url)
        val wasActiveWarn = canonical == activeApprovedCanonical &&
            _uiState.value.lastScanAction == ScanAction.WARN
        val approvedWarn = isWarnApproved(canonical)
        val activeWarnExpired = wasActiveWarn && !approvedWarn
        if (activeWarnExpired) {
            activeApprovedCanonical = null
        }
        if (canonical == activeApprovedCanonical || approvedWarn) {
            clearPendingHistoryNavigation()
            _uiState.update {
                it.copy(
                    addressInput = url,
                    currentUrl = url,
                    isHome = false,
                    isLoading = true,
                )
            }
            return false
        }

        // Allow a user-initiated Back/Forward step ONLY when the destination matches
        // the pending history navigation AND was already approved in this session.
        val approvedVerdict = sessionApprovedVerdicts[canonical]
        val matchesPendingHistory = pendingHistoryNavigation &&
            (pendingHistoryCanonical == null || canonical == pendingHistoryCanonical) &&
            approvedVerdict != null
        if (matchesPendingHistory) {
            clearPendingHistoryNavigation()
            activeApprovedCanonical = canonical
            _uiState.update {
                it.copy(
                    addressInput = url,
                    currentUrl = url,
                    isHome = false,
                    isLoading = true,
                    pendingLoad = null,
                    pendingWarning = null,
                    pendingWarningRawUrl = "",
                    blockedResult = null,
                    lastScanAction = approvedVerdict.first,
                    lastScanScore = approvedVerdict.second,
                    securityNotice = null,
                    isNoticeError = false,
                )
            }
            return false
        }

        // Unscanned server-side/JS redirect or unapproved history URL: stop and scan first.
        clearPendingHistoryNavigation()
        if (canonical != activeScanCanonical || !_uiState.value.isScanning) {
            startScanAndNavigate(url, forceRescan = activeWarnExpired)
        }
        return true
    }

    override fun onPageFinished(url: String, canGoBack: Boolean, canGoForward: Boolean) {
        clearPendingHistoryNavigation()
        _uiState.update { state ->
            if (state.pendingWarning != null || state.blockedResult != null || state.isScanning) {
                state.copy(canGoBack = canGoBack, canGoForward = canGoForward)
            } else {
                state.copy(
                    addressInput = url.ifBlank { state.addressInput },
                    currentUrl = url.ifBlank { state.currentUrl },
                    isLoading = false,
                    progress = 100,
                    canGoBack = canGoBack,
                    canGoForward = canGoForward,
                )
            }
        }
    }

    override fun onProgressChanged(progress: Int) {
        _uiState.update { state ->
            if (state.isScanning || state.pendingWarning != null || state.blockedResult != null) {
                state
            } else {
                state.copy(
                    progress = progress,
                    isLoading = progress in 1..99,
                )
            }
        }
    }

    override fun onTitleChanged(title: String) {
        _uiState.update { it.copy(pageTitle = title) }
    }

    override fun onRenderProcessGone(didCrash: Boolean) {
        cancelActiveScan()
        clearPendingHistoryNavigation()
        activeApprovedCanonical = null
        oneTimeApprovedCanonical = null
        userConfirmedWarnCanonicals.clear()
        sessionApprovedVerdicts.clear()
        viewModelScope.launch {
            scanRepository.clearCache()
        }
        _uiState.update { state ->
            BrowserUiState(
                isDefaultBrowser = state.isDefaultBrowser,
                isHome = true,
                securityNotice = if (didCrash) {
                    "The browser renderer crashed and was safely reset. No page was reloaded automatically."
                } else {
                    "The browser page stopped unexpectedly and was safely reset. No page was reloaded automatically."
                },
                isNoticeError = true,
            )
        }
    }

    /**
     * Routes a safe alternate host suggestion (e.g. without 'www.' after an SSL_IDMISMATCH)
     * strictly through the normal external URL validation, fresh scan, and TLS verification flow.
     */
    fun tryAlternateUrl(url: String) {
        handleExternalUrl(url)
    }

    override fun onSslErrorBlocked(url: String, primaryError: Int) {
        cancelActiveScan()
        clearPendingHistoryNavigation()
        activeApprovedCanonical = null
        oneTimeApprovedCanonical = null
        val safeUrl = UrlScanJson.redactForDisplay(url)
        val details = describeSslError(url, primaryError)
        _uiState.update {
            it.copy(
                isScanning = false,
                scanningUrl = "",
                isLoading = false,
                progress = 0,
                pendingLoad = null,
                pendingWarning = null,
                pendingWarningRawUrl = "",
                blockedResult = UrlScanResult(
                    action = ScanAction.BLOCK,
                    riskLevel = details.riskLevel,
                    riskScore = null,
                    scheme = UrlPolicy.extractScheme(url),
                    normalizedHost = "",
                    sanitizedUrl = safeUrl.ifBlank { "Untrusted HTTPS connection" },
                    hasQueryParams = false,
                    suspiciousIndicators = listOf(details.indicator),
                    explanation = details.explanation,
                    recommendedActions = details.recommendations,
                    analysisProvider = "local_tls_policy",
                    isFallback = false,
                    cached = false,
                    disclaimer = UrlScanJson.DEFAULT_DISCLAIMER,
                    suspiciousCharacteristics = listOf(details.indicator),
                    informationalObservations = details.informational,
                    alternateSafeUrl = details.alternateWithoutWww,
                ),
                lastScanAction = ScanAction.BLOCK,
                lastScanScore = null,
            )
        }
    }

    override fun onScriptLoadError(hint: String) {
        val current = _uiState.value.currentUrl
        val altWithoutWww = stripWwwIfHttps(current)
        val notice = if (altWithoutWww != null) {
            "This site failed to load a script on its 'www.' address ($hint). " +
                "If the page stays blank, try opening ${UrlScanJson.redactForDisplay(altWithoutWww)}."
        } else {
            "This website reported a script loading error ($hint) and may appear blank."
        }
        _uiState.update {
            if (it.blockedResult != null || it.pendingWarning != null || it.isScanning) {
                it
            } else {
                it.copy(securityNotice = notice, isNoticeError = true)
            }
        }
    }

    private data class SslErrorDetails(
        val riskLevel: String,
        val indicator: String,
        val explanation: String,
        val recommendations: List<String>,
        val informational: List<String> = emptyList(),
        val alternateWithoutWww: String? = null,
    )

    private fun describeSslError(url: String, primaryError: Int): SslErrorDetails {
        val altWithoutWww = stripWwwIfHttps(url)
        return when (primaryError) {
            // SslError.SSL_IDMISMATCH == 2
            2 -> SslErrorDetails(
                riskLevel = "medium",
                indicator = "TLS certificate hostname mismatch (SSL_IDMISMATCH)",
                explanation = "Connection cancelled because the server's TLS certificate does not match the requested hostname. " +
                    "This is a connection-security error, not a confirmed phishing verdict—some legitimate sites misconfigure their 'www.' certificate.",
                recommendations = buildList {
                    add("Do not bypass certificate errors.")
                    if (altWithoutWww != null) {
                        add("You can try the address without 'www.'—CyberShield will scan it first and enforce full TLS verification.")
                    } else {
                        add("Verify the official website address before retrying.")
                    }
                },
                informational = if (altWithoutWww != null) {
                    listOf("Alternate address without 'www.' is available for normal scanned loading.")
                } else {
                    emptyList()
                },
                alternateWithoutWww = altWithoutWww,
            )
            // SslError.SSL_EXPIRED == 1, SSL_NOTYETVALID == 0, SSL_DATE_INVALID == 4
            0, 1, 4 -> SslErrorDetails(
                riskLevel = "high",
                indicator = "TLS certificate date is expired or not yet valid",
                explanation = "Connection cancelled because the website's TLS certificate date is invalid or expired. " +
                    "Check your device date and time, or try again once the site renews its certificate.",
                recommendations = listOf(
                    "Do not bypass certificate errors.",
                    "Confirm your phone's date and time are set automatically.",
                ),
            )
            // SslError.SSL_UNTRUSTED == 3
            3 -> SslErrorDetails(
                riskLevel = "high",
                indicator = "TLS certificate is not signed by a trusted authority (SSL_UNTRUSTED)",
                explanation = "Connection cancelled because the website's TLS certificate is self-signed or issued by an untrusted authority. " +
                    "This can happen on captive Wi-Fi portals or during network interception.",
                recommendations = listOf(
                    "Do not bypass certificate errors.",
                    "Switch to a trusted network (such as mobile data) and verify the official address.",
                ),
            )
            else -> SslErrorDetails(
                riskLevel = "high",
                indicator = "TLS certificate verification failed",
                explanation = "Connection was cancelled because the website failed TLS certificate verification. " +
                    "This is a connection-security error and not necessarily proof of a scam.",
                recommendations = listOf(
                    "Do not attempt to bypass certificate errors.",
                    "Go back to safety or verify the official website address.",
                ),
            )
        }
    }

    private fun stripWwwIfHttps(rawUrl: String): String? {
        val trimmed = rawUrl.trim()
        if (!trimmed.startsWith("https://www.", ignoreCase = true)) return null
        val remainder = trimmed.substring("https://www.".length)
        if (remainder.isBlank() || remainder.startsWith("/") || remainder.startsWith(".")) return null
        val candidate = "https://$remainder"
        return if (UrlPolicy.checkNavigationScheme(candidate) is UrlPolicy.InputResolution.LoadUrl) {
            candidate
        } else {
            null
        }
    }

    override fun onLoadError(description: String, failingUrl: String) {
        if (description.contains("ERR_CLEARTEXT_NOT_PERMITTED", ignoreCase = true)) {
            cancelActiveScan()
            activeApprovedCanonical = null
            oneTimeApprovedCanonical = null
            val safeUrl = UrlScanJson.redactForDisplay(
                failingUrl.ifBlank { _uiState.value.currentUrl },
            )
            _uiState.update {
                it.copy(
                    isScanning = false,
                    scanningUrl = "",
                    isLoading = false,
                    progress = 0,
                    pendingLoad = null,
                    pendingWarning = null,
                    pendingWarningRawUrl = "",
                    blockedResult = UrlScanResult(
                        action = ScanAction.BLOCK,
                        riskLevel = "medium",
                        riskScore = null,
                        scheme = "http",
                        normalizedHost = "",
                        sanitizedUrl = safeUrl.ifBlank { "Unencrypted HTTP link" },
                        hasQueryParams = false,
                        suspiciousIndicators = listOf(
                            "Unencrypted HTTP connection blocked by strict network security policy",
                        ),
                        explanation = "CyberShield scanned this link first, but blocked loading it over unencrypted HTTP (ERR_CLEARTEXT_NOT_PERMITTED). CyberShield does not silently upgrade HTTP links to HTTPS.",
                        recommendedActions = listOf(
                            "Check whether the website offers an official https:// address.",
                            "Avoid entering passwords, OTPs, or payment details on unencrypted HTTP websites.",
                        ),
                        analysisProvider = "local_cleartext_policy",
                        isFallback = false,
                        cached = false,
                        disclaimer = UrlScanJson.DEFAULT_DISCLAIMER,
                    ),
                    securityNotice = null,
                    isNoticeError = false,
                )
            }
            return
        }
        _uiState.update {
            it.copy(
                securityNotice = "Could not load page: $description",
                isNoticeError = true,
                isLoading = false,
                progress = 0,
            )
        }
    }

    private fun startScanAndNavigate(url: String, forceRescan: Boolean) {
        val check = UrlPolicy.checkNavigationScheme(url)
        if (check is UrlPolicy.InputResolution.Blocked) {
            showLocalBlock(url, check.reason, check.scheme)
            return
        }

        val canonical = canonicalForMatch(url)
        if (!forceRescan && canonical == activeScanCanonical && _uiState.value.isScanning) {
            return
        }

        cancelActiveScan()
        clearPendingHistoryNavigation()
        activeScanCanonical = canonical
        activeApprovedCanonical = null
        oneTimeApprovedCanonical = null
        _commands.tryEmit(WebViewCommand.Stop)

        _uiState.update {
            it.copy(
                addressInput = url,
                isHome = false,
                isScanning = true,
                scanningUrl = UrlScanJson.redactForDisplay(url),
                isLoading = false,
                progress = 0,
                pendingLoad = null,
                pendingWarning = null,
                pendingWarningRawUrl = "",
                pendingDownload = null,
                blockedResult = null,
                securityNotice = null,
                isNoticeError = false,
            )
        }

        scanJob = viewModelScope.launch {
            val scanResult = scanRepository.scanUrl(
                url = url,
                includeAi = false,
                bypassCache = forceRescan,
            )
            if (activeScanCanonical != canonical) {
                return@launch
            }
            activeScanCanonical = null

            when (scanResult.action) {
                ScanAction.ALLOW -> {
                    activeApprovedCanonical = canonical
                    oneTimeApprovedCanonical = canonical
                    sessionApprovedVerdicts[canonical] = ScanAction.ALLOW to scanResult.riskScore
                    _uiState.update {
                        it.copy(
                            addressInput = url,
                            currentUrl = url,
                            isHome = false,
                            isScanning = false,
                            scanningUrl = "",
                            isLoading = true,
                            progress = 5,
                            pendingLoad = PendingLoadRequest(id = ++nextLoadId, url = url),
                            pendingWarning = null,
                            pendingWarningRawUrl = "",
                            blockedResult = null,
                            lastScanAction = ScanAction.ALLOW,
                            lastScanScore = scanResult.riskScore,
                        )
                    }
                }

                ScanAction.WARN -> {
                    _uiState.update {
                        it.copy(
                            isScanning = false,
                            scanningUrl = "",
                            isLoading = false,
                            progress = 0,
                            pendingWarning = scanResult,
                            pendingWarningRawUrl = url,
                            blockedResult = null,
                            lastScanAction = ScanAction.WARN,
                            lastScanScore = scanResult.riskScore,
                        )
                    }
                }

                ScanAction.BLOCK -> {
                    userConfirmedWarnCanonicals.remove(canonical)
                    sessionApprovedVerdicts.remove(canonical)
                    _uiState.update {
                        it.copy(
                            isScanning = false,
                            scanningUrl = "",
                            isLoading = false,
                            progress = 0,
                            pendingWarning = null,
                            pendingWarningRawUrl = "",
                            blockedResult = scanResult,
                            lastScanAction = ScanAction.BLOCK,
                            lastScanScore = scanResult.riskScore,
                        )
                    }
                }
            }
        }
    }

    private fun showLocalBlock(url: String, reason: String, scheme: String) {
        cancelActiveScan()
        clearPendingHistoryNavigation()
        activeApprovedCanonical = null
        oneTimeApprovedCanonical = null
        _commands.tryEmit(WebViewCommand.Stop)
        val safeDisplay = if (scheme.isNotBlank()) "$scheme:[REDACTED]" else UrlScanJson.redactForDisplay(url)
        _uiState.update {
            it.copy(
                isHome = false,
                isScanning = false,
                scanningUrl = "",
                isLoading = false,
                progress = 0,
                pendingLoad = null,
                pendingWarning = null,
                pendingWarningRawUrl = "",
                blockedResult = UrlScanResult(
                    action = ScanAction.BLOCK,
                    riskLevel = "critical",
                    riskScore = 95,
                    scheme = scheme,
                    normalizedHost = "",
                    sanitizedUrl = safeDisplay.ifBlank { "[BLOCKED_URI]" },
                    hasQueryParams = false,
                    suspiciousIndicators = listOf(reason),
                    explanation = reason,
                    recommendedActions = listOf(
                        "Only open verified HTTP or HTTPS web links in CyberShield Browser.",
                    ),
                    analysisProvider = "local_policy",
                    isFallback = false,
                    cached = false,
                    disclaimer = UrlScanJson.DEFAULT_DISCLAIMER,
                ),
                lastScanAction = ScanAction.BLOCK,
                lastScanScore = 95,
            )
        }
    }

    private fun cancelActiveScan() {
        scanJob?.cancel()
        scanJob = null
        downloadScanJob?.cancel()
        downloadScanJob = null
        activeScanCanonical = null
    }

    private fun isWarnApproved(canonical: String): Boolean {
        pruneExpiredWarnApprovals()
        val expiresAt = userConfirmedWarnCanonicals[canonical] ?: return false
        return if (expiresAt > clockMs()) {
            true
        } else {
            userConfirmedWarnCanonicals.remove(canonical)
            false
        }
    }

    private fun pruneExpiredWarnApprovals() {
        val now = clockMs()
        val iterator = userConfirmedWarnCanonicals.entries.iterator()
        while (iterator.hasNext()) {
            val entry = iterator.next()
            if (entry.value <= now) {
                if (entry.key == activeApprovedCanonical && _uiState.value.lastScanAction == ScanAction.WARN) {
                    activeApprovedCanonical = null
                }
                iterator.remove()
            }
        }
    }

    /**
     * Normalize scheme/host casing, default ports (`:80` HTTP / `:443` HTTPS),
     * empty path (`/`), and strip `#fragment`, while preserving case-sensitive
     * userinfo, path, and query parameters so distinct URLs are never conflated.
     */
    internal fun canonicalForMatch(rawUrl: String): String {
        val trimmed = rawUrl.trim()
        val schemeEnd = trimmed.indexOf("://")
        if (schemeEnd < 0) return trimmed
        val scheme = trimmed.substring(0, schemeEnd).lowercase()
        val afterScheme = trimmed.substring(schemeEnd + 3)
        val withoutFragment = afterScheme.substringBefore('#')
        val authorityEnd = withoutFragment.indexOfAny(charArrayOf('/', '?')).let {
            if (it >= 0) it else withoutFragment.length
        }
        val rawAuthority = withoutFragment.substring(0, authorityEnd)
        val rest = withoutFragment.substring(authorityEnd)

        val userInfoPrefix: String
        val hostPort: String
        val atIdx = rawAuthority.lastIndexOf('@')
        if (atIdx >= 0) {
            userInfoPrefix = rawAuthority.substring(0, atIdx + 1)
            hostPort = rawAuthority.substring(atIdx + 1)
        } else {
            userInfoPrefix = ""
            hostPort = rawAuthority
        }

        val normalizedHostPort = if (hostPort.startsWith('[')) {
            val closeIdx = hostPort.indexOf(']')
            if (closeIdx > 0) {
                val host = hostPort.substring(0, closeIdx + 1).lowercase()
                val portPart = hostPort.substring(closeIdx + 1)
                val strippedPort = if (
                    (scheme == "https" && portPart == ":443") ||
                    (scheme == "http" && portPart == ":80")
                ) {
                    ""
                } else {
                    portPart
                }
                "$host$strippedPort"
            } else {
                hostPort.lowercase()
            }
        } else {
            val colonIdx = hostPort.lastIndexOf(':')
            if (colonIdx >= 0 && hostPort.indexOf(':') == colonIdx) {
                val host = hostPort.substring(0, colonIdx).lowercase()
                val portPart = hostPort.substring(colonIdx)
                val strippedPort = if (
                    (scheme == "https" && portPart == ":443") ||
                    (scheme == "http" && portPart == ":80")
                ) {
                    ""
                } else {
                    portPart
                }
                "$host$strippedPort"
            } else {
                hostPort.lowercase()
            }
        }

        val normalizedRest = when {
            rest.isEmpty() -> "/"
            rest.startsWith('?') -> "/$rest"
            else -> rest
        }
        return "$scheme://$userInfoPrefix$normalizedHostPort$normalizedRest"
    }

    companion object {
        private const val MAX_SESSION_APPROVED_ENTRIES = 64
        private const val MAX_WARN_APPROVAL_ENTRIES = 32
        internal const val WARN_APPROVAL_TTL_MS = 10L * 60L * 1000L
    }
}
