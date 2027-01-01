package com.cybershield.browser.ui

import android.view.View
import android.view.ViewGroup
import android.webkit.WebView
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import kotlinx.coroutines.launch
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import com.cybershield.browser.R
import com.cybershield.browser.data.AppThemeMode
import com.cybershield.browser.data.ScanAction
import com.cybershield.browser.security.SafeDownloader
import com.cybershield.browser.security.SafeWebChromeClient
import com.cybershield.browser.security.SafeWebViewCallbacks
import com.cybershield.browser.security.SafeWebViewClient
import com.cybershield.browser.security.clearSecureWebViewData
import com.cybershield.browser.security.configureSecureWebView
import com.cybershield.browser.ui.components.ApkDownloadDialog
import com.cybershield.browser.ui.components.AppTab
import com.cybershield.browser.ui.components.AssistantScreen
import com.cybershield.browser.ui.components.BlockedOverlay
import com.cybershield.browser.ui.components.BrandedLoadingIndicator
import com.cybershield.browser.ui.components.BrowserToolbar
import com.cybershield.browser.ui.components.CyberShieldBottomNav
import com.cybershield.browser.ui.components.CyberShieldLogoMark
import com.cybershield.browser.ui.components.HomeScreen
import com.cybershield.browser.ui.components.PrivacyCentreScreen
import com.cybershield.browser.ui.components.ReportsScreen
import com.cybershield.browser.ui.components.SettingsScreen
import com.cybershield.browser.ui.components.WarningOverlay
import com.cybershield.browser.ui.theme.CyberShieldTheme

@Composable
fun BrowserScreen(
    modifier: Modifier = Modifier,
    viewModel: BrowserViewModel = viewModel(),
    reportsViewModel: ReportsViewModel? = null,
    chatViewModel: ChatViewModel? = null,
    themeMode: AppThemeMode = AppThemeMode.SYSTEM,
    onSelectTheme: (AppThemeMode) -> Unit = {},
    onRequestDefaultBrowser: () -> Unit = {},
    onLogoutSession: () -> Unit = {},
    isLoggingOutSession: Boolean = false,
) {
    val state by viewModel.uiState.collectAsStateWithLifecycle()
    val reportsState = reportsViewModel?.uiState?.collectAsStateWithLifecycle()?.value ?: ReportsUiState()
    val chatState = chatViewModel?.uiState?.collectAsStateWithLifecycle()?.value ?: ChatUiState()
    val context = LocalContext.current
    val focusManager = LocalFocusManager.current
    val keyboardController = LocalSoftwareKeyboardController.current
    var webViewRef by remember { mutableStateOf<WebView?>(null) }
    var webViewInstanceKey by remember { mutableIntStateOf(0) }
    var currentTab by remember { mutableStateOf(AppTab.HOME) }
    var showPrivacyCentre by remember { mutableStateOf(false) }

    // Initial live dashboard fetch on startup.
    LaunchedEffect(reportsViewModel) {
        reportsViewModel?.loadDashboard()
    }

    // Refresh dashboard stats whenever a URL scan transitions back to a verdict or completes.
    var prevScanning by remember { mutableStateOf(false) }
    LaunchedEffect(state.isScanning) {
        if (prevScanning && !state.isScanning) {
            reportsViewModel?.loadDashboard(forceRefresh = true)
        }
        prevScanning = state.isScanning
    }

    // Automatically surface Browser tab when a scan, load, or external link starts.
    LaunchedEffect(state.isScanning, state.pendingLoad) {
        if (currentTab != AppTab.BROWSER && (state.isScanning || state.pendingLoad != null)) {
            currentTab = AppTab.BROWSER
        }
    }
    var initialBlockedOnTab by remember(currentTab) { mutableStateOf(state.blockedResult) }
    LaunchedEffect(state.blockedResult, currentTab) {
        if (currentTab != AppTab.BROWSER &&
            state.blockedResult != null &&
            state.blockedResult !== initialBlockedOnTab
        ) {
            currentTab = AppTab.BROWSER
        } else if (currentTab == AppTab.BROWSER) {
            initialBlockedOnTab = state.blockedResult
        }
    }

    val openTab: (AppTab) -> Unit = { tab ->
        focusManager.clearFocus(force = true)
        keyboardController?.hide()
        showPrivacyCentre = false
        currentTab = tab
        when (tab) {
            AppTab.HOME -> reportsViewModel?.loadDashboard(forceRefresh = true)
            AppTab.HISTORY -> reportsViewModel?.loadInitialOrRefresh(forceRefresh = true)
            else -> Unit
        }
    }

    // Clear address-bar focus & hide soft keyboard whenever a BLOCK/WARN overlay appears.
    LaunchedEffect(state.blockedResult, state.pendingWarning) {
        if (state.blockedResult != null || state.pendingWarning != null) {
            focusManager.clearFocus(force = true)
            keyboardController?.hide()
        }
    }

    // Deliver approved URLs only once WebView is attached so cold-start external links never drop.
    LaunchedEffect(webViewRef, state.pendingLoad) {
        val webView = webViewRef ?: return@LaunchedEffect
        val request = state.pendingLoad ?: return@LaunchedEffect
        if (viewModel.consumePendingLoad(request.id)) {
            webView.loadUrl(request.url)
        }
    }

    val latestWebViewRef by rememberUpdatedState(webViewRef)
    LaunchedEffect(viewModel) {
        viewModel.commands.collect { command ->
            when (command) {
                is WebViewCommand.StartDownload -> {
                    launch {
                        val outcome = SafeDownloader.download(
                            context = context,
                            pending = command.download,
                            userConfirmed = command.userConfirmed,
                            scanUrl = viewModel::scanDownloadTarget,
                        )
                        viewModel.onDownloadOutcome(outcome)
                    }
                }
                WebViewCommand.GoBack -> latestWebViewRef?.let { webView ->
                    if (webView.canGoBack()) {
                        val targetUrl = webView.copyBackForwardList().let { list ->
                            if (list.currentIndex > 0) list.getItemAtIndex(list.currentIndex - 1)?.url else null
                        }
                        viewModel.setPendingHistoryTarget(targetUrl)
                        webView.goBack()
                        viewModel.updateHistoryState(webView.canGoBack(), webView.canGoForward())
                    } else {
                        viewModel.clearPendingHistoryNavigation()
                    }
                }
                WebViewCommand.GoForward -> latestWebViewRef?.let { webView ->
                    if (webView.canGoForward()) {
                        val targetUrl = webView.copyBackForwardList().let { list ->
                            if (list.currentIndex + 1 < list.size) {
                                list.getItemAtIndex(list.currentIndex + 1)?.url
                            } else {
                                null
                            }
                        }
                        viewModel.setPendingHistoryTarget(targetUrl)
                        webView.goForward()
                        viewModel.updateHistoryState(webView.canGoBack(), webView.canGoForward())
                    } else {
                        viewModel.clearPendingHistoryNavigation()
                    }
                }
                WebViewCommand.Reload -> latestWebViewRef?.reload()
                WebViewCommand.Stop -> latestWebViewRef?.stopLoading()
            }
        }
    }

    DisposableEffect(webViewInstanceKey) {
        onDispose {
            webViewRef?.apply {
                stopLoading()
                destroy()
            }
            webViewRef = null
        }
    }

    val handleBack = currentTab != AppTab.HOME ||
        showPrivacyCentre ||
        state.pendingDownload != null ||
        reportsState.selectedReportId != null
    BackHandler(enabled = handleBack) {
        when {
            state.pendingDownload != null -> viewModel.cancelPendingDownload()
            showPrivacyCentre -> showPrivacyCentre = false
            currentTab == AppTab.HISTORY && reportsState.selectedReportId != null -> {
                reportsViewModel?.closeReportDetail()
            }
            currentTab == AppTab.BROWSER && (
                state.pendingWarning != null ||
                    state.blockedResult != null ||
                    state.isScanning ||
                    (!state.isHome && state.canGoBack)
                ) -> viewModel.goBack()
            currentTab != AppTab.HOME -> openTab(AppTab.HOME)
        }
    }

    val showWebView = currentTab == AppTab.BROWSER &&
        !state.isHome &&
        !state.isScanning &&
        state.pendingWarning == null &&
        state.blockedResult == null

    Column(
        modifier = modifier
            .fillMaxSize()
            .safeDrawingPadding(),
    ) {
        // Browser toolbar only on the Browser tab.
        if (currentTab == AppTab.BROWSER) {
            BrowserToolbar(
                state = state,
                onAddressChanged = viewModel::onAddressInputChanged,
                onSubmitAddress = { viewModel.submitAddress() },
                onBack = viewModel::goBack,
                onForward = viewModel::goForward,
                onRefreshOrStop = viewModel::refreshOrStop,
                onHome = {
                    viewModel.goHome()
                    openTab(AppTab.HOME)
                },
                onOpenReports = { openTab(AppTab.HISTORY) },
            )

            state.securityNotice?.let { notice ->
                val semantic = CyberShieldTheme.colors
                Surface(
                    color = if (state.isNoticeError) {
                        semantic.dangerContainer
                    } else {
                        MaterialTheme.colorScheme.secondaryContainer
                    },
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(start = 16.dp, end = 4.dp, top = 6.dp, bottom = 6.dp),
                    ) {
                        Text(
                            text = notice,
                            style = MaterialTheme.typography.bodySmall,
                            color = if (state.isNoticeError) {
                                semantic.danger
                            } else {
                                MaterialTheme.colorScheme.onSecondaryContainer
                            },
                            modifier = Modifier.weight(1f),
                        )
                        IconButton(onClick = viewModel::dismissNotice) {
                            Icon(
                                painter = painterResource(R.drawable.ic_close),
                                contentDescription = stringResource(R.string.cd_dismiss_notice),
                            )
                        }
                    }
                }
            }
        }

        Box(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth(),
        ) {
            // Keep WebView mounted so tabs, history, and scroll position are never lost.
            // Recreate with a fresh instance key only if the renderer process terminates.
            key(webViewInstanceKey) {
                AndroidView(
                    factory = { ctx ->
                        WebView(ctx).apply {
                            layoutParams = ViewGroup.LayoutParams(
                                ViewGroup.LayoutParams.MATCH_PARENT,
                                ViewGroup.LayoutParams.MATCH_PARENT,
                            )
                            configureSecureWebView(this)
                            val deadSafeCallbacks = object : SafeWebViewCallbacks by viewModel {
                                override fun onRenderProcessGone(didCrash: Boolean) {
                                    viewModel.onRenderProcessGone(didCrash)
                                    webViewInstanceKey++
                                }
                            }
                            webViewClient = SafeWebViewClient(deadSafeCallbacks)
                            webChromeClient = SafeWebChromeClient(viewModel)
                            setDownloadListener { url, _, contentDisposition, mimeType, _ ->
                                viewModel.onDownloadRequested(
                                    url = url,
                                    contentDisposition = contentDisposition,
                                    mimeType = mimeType,
                                )
                            }
                            webViewRef = this
                        }
                    },
                    update = { webView ->
                        webView.visibility = if (showWebView) View.VISIBLE else View.GONE
                    },
                    modifier = Modifier.fillMaxSize(),
                )
            }

            when (currentTab) {
                AppTab.HOME -> {
                    HomeScreen(
                        reportsState = reportsState,
                        isDefaultBrowser = state.isDefaultBrowser,
                        onRequestDefaultBrowser = onRequestDefaultBrowser,
                        onRefreshDashboard = { reportsViewModel?.loadDashboard(forceRefresh = true) },
                        onOpenBrowser = { openTab(AppTab.BROWSER) },
                        onOpenHistory = { openTab(AppTab.HISTORY) },
                        onOpenAssistant = { openTab(AppTab.ASSISTANT) },
                        onOpenSettings = { openTab(AppTab.SETTINGS) },
                        onOpenActivityDetail = { reportId ->
                            reportsViewModel?.openReportDetail(reportId)
                            currentTab = AppTab.HISTORY
                        },
                        modifier = Modifier.fillMaxSize(),
                    )
                }

                AppTab.BROWSER -> {
                    when {
                        state.blockedResult != null -> {
                            val blocked = state.blockedResult!!
                            key(blocked.sanitizedUrl, blocked.explanation, blocked.riskScore) {
                                BlockedOverlay(
                                    result = blocked,
                                    onGoBack = viewModel::goBack,
                                    onGoHome = {
                                        viewModel.goHome()
                                        openTab(AppTab.HOME)
                                    },
                                    onTryAlternateUrl = viewModel::tryAlternateUrl,
                                )
                            }
                        }

                        state.pendingWarning != null -> {
                            val warning = state.pendingWarning!!
                            key(warning.sanitizedUrl, warning.explanation, warning.riskScore) {
                                WarningOverlay(
                                    result = warning,
                                    onGoBack = viewModel::goBack,
                                    onProceedAnyway = viewModel::proceedPastWarning,
                                    onRetryScan = viewModel::retryPendingScan,
                                )
                            }
                        }

                        state.isScanning -> {
                            Surface(
                                color = MaterialTheme.colorScheme.background,
                                modifier = Modifier.fillMaxSize(),
                            ) {
                                Column(
                                    horizontalAlignment = Alignment.CenterHorizontally,
                                    verticalArrangement = Arrangement.Center,
                                    modifier = Modifier.fillMaxSize(),
                                ) {
                                    BrandedLoadingIndicator(
                                        message = stringResource(R.string.scanning_title),
                                        subtitle = state.scanningUrl.ifBlank {
                                            stringResource(R.string.scanning_subtitle)
                                        },
                                        logoHeight = 56.dp,
                                    )
                                }
                            }
                        }

                        state.isHome -> {
                            BrowserReadyState(
                                onOpenUrl = { url -> viewModel.submitAddress(url) },
                            )
                        }
                    }
                }

                AppTab.HISTORY -> {
                    ReportsScreen(
                        state = reportsState,
                        onClose = { openTab(AppTab.HOME) },
                        onRefresh = { reportsViewModel?.loadInitialOrRefresh(forceRefresh = true) },
                        onSelectTypeFilter = { type -> reportsViewModel?.selectTypeFilter(type) },
                        onSelectRiskFilter = { risk -> reportsViewModel?.selectRiskFilter(risk) },
                        onClearFilters = { reportsViewModel?.clearFilters() },
                        onLoadMore = { reportsViewModel?.loadNextPage() },
                        onOpenReport = { id -> reportsViewModel?.openReportDetail(id) },
                        onCloseDetail = { reportsViewModel?.closeReportDetail() },
                        onRetryDetail = { reportsViewModel?.retrySelectedDetail() },
                        onRequestDelete = { id -> reportsViewModel?.requestDelete(id) },
                        onCancelDelete = { reportsViewModel?.cancelDelete() },
                        onConfirmDelete = { reportsViewModel?.confirmDelete() },
                        onDismissStatus = { reportsViewModel?.dismissStatusMessage() },
                        showBackButton = false,
                        modifier = Modifier.fillMaxSize(),
                    )
                }

                AppTab.ASSISTANT -> {
                    AssistantScreen(
                        state = chatState,
                        onInputChanged = { chatViewModel?.onInputChanged(it) },
                        onSend = { chatViewModel?.sendCurrentInput() },
                        onPromptClick = { chatViewModel?.sendPrompt(it) },
                        onRetry = { chatViewModel?.retryLastFailed() },
                        onClear = { chatViewModel?.clearConversation() },
                        onDismissError = { chatViewModel?.dismissError() },
                        onOpenSafeUrl = { url -> viewModel.handleExternalUrl(url) },
                        modifier = Modifier.fillMaxSize(),
                    )
                }

                AppTab.SETTINGS -> {
                    if (showPrivacyCentre) {
                        PrivacyCentreScreen(
                            reportsState = reportsState,
                            onBack = { showPrivacyCentre = false },
                            onClearWebViewData = {
                                viewModel.clearBrowsingData(
                                    clearWebView = { onDone ->
                                        clearSecureWebViewData(context, webViewRef, onDone)
                                    },
                                    onComplete = { result ->
                                        if (result.success) {
                                            reportsViewModel?.notifyLocalDataCleared()
                                        } else {
                                            reportsViewModel?.notifyLocalDataClearFailed(
                                                result.errorMessage
                                                    ?: "Unable to clear all local browsing data.",
                                            )
                                        }
                                    },
                                )
                            },
                            onRequestDeleteAllHistory = { reportsViewModel?.requestBulkDelete() },
                            onCancelDeleteAllHistory = { reportsViewModel?.cancelBulkDelete() },
                            onConfirmDeleteAllHistory = { reportsViewModel?.confirmBulkDelete() },
                            onDismissPrivacyStatus = { reportsViewModel?.dismissPrivacyStatusMessage() },
                            isClearingLocalData = state.isClearingBrowsingData,
                            onLogoutSession = onLogoutSession,
                            isLoggingOutSession = isLoggingOutSession,
                            modifier = Modifier.fillMaxSize(),
                        )
                    } else {
                        SettingsScreen(
                            themeMode = themeMode,
                            isDefaultBrowser = state.isDefaultBrowser,
                            onSelectTheme = onSelectTheme,
                            onRequestDefaultBrowser = onRequestDefaultBrowser,
                            onOpenPrivacyCentre = { showPrivacyCentre = true },
                            modifier = Modifier.fillMaxSize(),
                        )
                    }
                }
            }
        }

        CyberShieldBottomNav(
            currentTab = currentTab,
            onSelectTab = openTab,
        )
    }

    state.pendingDownload?.let { pending ->
        ApkDownloadDialog(
            download = pending,
            onCancel = viewModel::cancelPendingDownload,
            onConfirmDownload = viewModel::confirmPendingDownload,
        )
    }
}

@Composable
private fun BrowserReadyState(
    onOpenUrl: (String) -> Unit,
) {
    Surface(
        color = MaterialTheme.colorScheme.background,
        modifier = Modifier.fillMaxSize(),
    ) {
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center,
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 24.dp, vertical = 28.dp),
        ) {
            CyberShieldLogoMark(height = 60.dp)
            Spacer(modifier = Modifier.height(14.dp))
            Text(
                text = "Secure Browser Ready",
                style = MaterialTheme.typography.titleMedium,
                textAlign = TextAlign.Center,
            )
            Spacer(modifier = Modifier.height(6.dp))
            Text(
                text = "Enter a website URL or search Google above. Every link and redirect is scanned before loading.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                textAlign = TextAlign.Center,
            )
            Spacer(modifier = Modifier.height(20.dp))
            Row(
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Button(
                    onClick = { onOpenUrl("https://www.google.com") },
                    modifier = Modifier.weight(1f),
                ) {
                    Text("Google")
                }
                Button(
                    onClick = { onOpenUrl("https://www.wikipedia.org") },
                    modifier = Modifier.weight(1f),
                ) {
                    Text("Wikipedia")
                }
            }
            Spacer(modifier = Modifier.height(10.dp))
            Button(
                onClick = { onOpenUrl("https://cybercrime.gov.in") },
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text("National Cybercrime Portal")
            }
        }
    }
}
