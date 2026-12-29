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
import androidx.compose.material3.CircularProgressIndicator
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
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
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
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import com.cybershield.browser.R
import com.cybershield.browser.security.SafeDownloader
import com.cybershield.browser.security.SafeWebChromeClient
import com.cybershield.browser.security.SafeWebViewClient
import com.cybershield.browser.security.configureSecureWebView
import com.cybershield.browser.ui.components.ApkDownloadDialog
import com.cybershield.browser.ui.components.BlockedOverlay
import com.cybershield.browser.ui.components.BrowserToolbar
import com.cybershield.browser.ui.components.HomeScreen
import com.cybershield.browser.ui.components.ReportsScreen
import com.cybershield.browser.ui.components.WarningOverlay

@Composable
fun BrowserScreen(
    modifier: Modifier = Modifier,
    viewModel: BrowserViewModel = viewModel(),
    reportsViewModel: ReportsViewModel? = null,
    onRequestDefaultBrowser: () -> Unit = {},
) {
    val state by viewModel.uiState.collectAsStateWithLifecycle()
    val reportsState = reportsViewModel?.uiState?.collectAsStateWithLifecycle()?.value
    val context = LocalContext.current
    val focusManager = LocalFocusManager.current
    val keyboardController = LocalSoftwareKeyboardController.current
    var webViewRef by remember { mutableStateOf<WebView?>(null) }
    var showReports by remember { mutableStateOf(false) }

    val openReports: () -> Unit = {
        if (reportsViewModel != null) {
            focusManager.clearFocus(force = true)
            keyboardController?.hide()
            showReports = true
            reportsViewModel.loadInitialOrRefresh(forceRefresh = true)
        }
    }

    // If an external link starts scanning or blocks while Reports is open, surface the verdict.
    LaunchedEffect(state.isScanning, state.pendingLoad) {
        if (showReports && (state.isScanning || state.pendingLoad != null)) {
            showReports = false
        }
    }
    var initialBlockedInReports by remember(showReports) { mutableStateOf(state.blockedResult) }
    LaunchedEffect(state.blockedResult, showReports) {
        if (showReports && state.blockedResult != null && state.blockedResult !== initialBlockedInReports) {
            showReports = false
        } else if (!showReports) {
            initialBlockedInReports = state.blockedResult
        }
    }

    // Ensure address-bar focus is cleared and the soft keyboard is dismissed whenever
    // a BLOCK or WARN overlay is displayed so the verdict screen is fully visible.
    LaunchedEffect(state.blockedResult, state.pendingWarning) {
        if (state.blockedResult != null || state.pendingWarning != null) {
            focusManager.clearFocus(force = true)
            keyboardController?.hide()
        }
    }

    // Deliver any approved URL only after WebView is attached so cold-start
    // external links are never dropped and never loaded twice.
    LaunchedEffect(webViewRef, state.pendingLoad) {
        val webView = webViewRef ?: return@LaunchedEffect
        val request = state.pendingLoad ?: return@LaunchedEffect
        if (viewModel.consumePendingLoad(request.id)) {
            webView.loadUrl(request.url)
        }
    }

    LaunchedEffect(viewModel, webViewRef) {
        viewModel.commands.collect { command ->
            when (command) {
                is WebViewCommand.StartDownload -> {
                    val result = SafeDownloader.enqueue(context, command.download)
                    viewModel.onDownloadEnqueueResult(
                        fileName = command.download.fileName,
                        success = result.isSuccess,
                        errorMessage = result.exceptionOrNull()?.message,
                    )
                }
                WebViewCommand.GoBack -> webViewRef?.let { webView ->
                    if (webView.canGoBack()) {
                        webView.goBack()
                        viewModel.updateHistoryState(webView.canGoBack(), webView.canGoForward())
                    }
                }
                WebViewCommand.GoForward -> webViewRef?.let { webView ->
                    if (webView.canGoForward()) {
                        webView.goForward()
                        viewModel.updateHistoryState(webView.canGoBack(), webView.canGoForward())
                    }
                }
                WebViewCommand.Reload -> webViewRef?.reload()
                WebViewCommand.Stop -> webViewRef?.stopLoading()
            }
        }
    }

    DisposableEffect(Unit) {
        onDispose {
            webViewRef?.apply {
                stopLoading()
                destroy()
            }
            webViewRef = null
        }
    }

    val handleBack = showReports ||
        !state.isHome ||
        state.isScanning ||
        state.pendingWarning != null ||
        state.pendingDownload != null ||
        state.blockedResult != null
    BackHandler(enabled = handleBack) {
        when {
            showReports && reportsViewModel != null && reportsState?.selectedReportId != null -> {
                reportsViewModel.closeReportDetail()
            }
            showReports -> showReports = false
            else -> viewModel.goBack()
        }
    }

    val hideWebView = showReports ||
        state.isHome ||
        state.isScanning ||
        state.pendingWarning != null ||
        state.blockedResult != null

    Column(
        modifier = modifier
            .fillMaxSize()
            .safeDrawingPadding(),
    ) {
        if (!showReports) {
            BrowserToolbar(
                state = state,
                onAddressChanged = viewModel::onAddressInputChanged,
                onSubmitAddress = { viewModel.submitAddress() },
                onBack = viewModel::goBack,
                onForward = viewModel::goForward,
                onRefreshOrStop = viewModel::refreshOrStop,
                onHome = viewModel::goHome,
                onOpenReports = openReports,
            )

            state.securityNotice?.let { notice ->
                Surface(
                    color = if (state.isNoticeError) {
                        MaterialTheme.colorScheme.errorContainer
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
                                MaterialTheme.colorScheme.onErrorContainer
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

        Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
            // Keep WebView mounted so history/scroll state survives Home toggles and overlays.
            AndroidView(
                factory = { context ->
                    WebView(context).apply {
                        layoutParams = ViewGroup.LayoutParams(
                            ViewGroup.LayoutParams.MATCH_PARENT,
                            ViewGroup.LayoutParams.MATCH_PARENT,
                        )
                        configureSecureWebView(this)
                        webViewClient = SafeWebViewClient(viewModel)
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
                    webView.visibility = if (hideWebView) View.GONE else View.VISIBLE
                },
                modifier = Modifier.fillMaxSize(),
            )

            when {
                showReports && reportsViewModel != null && reportsState != null -> {
                    ReportsScreen(
                        state = reportsState,
                        onClose = {
                            reportsViewModel.closeReportDetail()
                            showReports = false
                        },
                        onRefresh = { reportsViewModel.loadInitialOrRefresh(forceRefresh = true) },
                        onSelectTypeFilter = reportsViewModel::selectTypeFilter,
                        onSelectRiskFilter = reportsViewModel::selectRiskFilter,
                        onClearFilters = reportsViewModel::clearFilters,
                        onLoadMore = reportsViewModel::loadNextPage,
                        onOpenReport = reportsViewModel::openReportDetail,
                        onCloseDetail = reportsViewModel::closeReportDetail,
                        onRetryDetail = reportsViewModel::retrySelectedDetail,
                        onRequestDelete = reportsViewModel::requestDelete,
                        onCancelDelete = reportsViewModel::cancelDelete,
                        onConfirmDelete = reportsViewModel::confirmDelete,
                        onDismissStatus = reportsViewModel::dismissStatusMessage,
                        modifier = Modifier.fillMaxSize(),
                    )
                }
                state.blockedResult != null -> {
                    val blocked = state.blockedResult!!
                    key(blocked.sanitizedUrl, blocked.explanation, blocked.riskScore) {
                        BlockedOverlay(
                            result = blocked,
                            onGoBack = viewModel::goBack,
                            onGoHome = viewModel::goHome,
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
                            modifier = Modifier
                                .fillMaxSize()
                                .padding(24.dp),
                        ) {
                            CircularProgressIndicator()
                            Spacer(modifier = Modifier.height(16.dp))
                            Text(
                                text = stringResource(R.string.scanning_title),
                                style = MaterialTheme.typography.titleMedium,
                                textAlign = TextAlign.Center,
                            )
                            if (state.scanningUrl.isNotBlank()) {
                                Spacer(modifier = Modifier.height(6.dp))
                                Text(
                                    text = state.scanningUrl,
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    textAlign = TextAlign.Center,
                                )
                            }
                        }
                    }
                }
                state.isHome -> {
                    HomeScreen(
                        onOpenUrl = { url -> viewModel.submitAddress(url) },
                        isDefaultBrowser = state.isDefaultBrowser,
                        onRequestDefaultBrowser = onRequestDefaultBrowser,
                        onOpenReports = openReports,
                        modifier = Modifier.fillMaxSize(),
                    )
                }
            }
        }
    }

    state.pendingDownload?.let { pending ->
        ApkDownloadDialog(
            download = pending,
            onCancel = viewModel::cancelPendingDownload,
            onConfirmDownload = viewModel::confirmPendingDownload,
        )
    }
}
