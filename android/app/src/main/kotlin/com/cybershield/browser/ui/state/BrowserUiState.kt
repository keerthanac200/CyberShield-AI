package com.cybershield.browser.ui.state

import com.cybershield.browser.data.ScanAction
import com.cybershield.browser.data.UrlScanResult
import com.cybershield.browser.security.PendingDownload

/**
 * Pending one-shot URL load request buffered in UI state so cold-start
 * external links are never dropped before WebView finishes attaching.
 */
data class PendingLoadRequest(
    val id: Long,
    val url: String,
)

/**
 * Immutable UI state for the CyberShield AI Security Browser.
 */
data class BrowserUiState(
    val addressInput: String = "",
    val currentUrl: String = "",
    val pageTitle: String = "",
    val isHome: Boolean = true,
    val isLoading: Boolean = false,
    val isScanning: Boolean = false,
    val scanningUrl: String = "",
    val progress: Int = 0,
    val canGoBack: Boolean = false,
    val canGoForward: Boolean = false,
    val isDefaultBrowser: Boolean = false,
    val pendingLoad: PendingLoadRequest? = null,
    val lastScanAction: ScanAction? = null,
    val lastScanScore: Int? = null,
    val pendingWarning: UrlScanResult? = null,
    val pendingWarningRawUrl: String = "",
    val pendingDownload: PendingDownload? = null,
    val blockedResult: UrlScanResult? = null,
    val securityNotice: String? = null,
    val isNoticeError: Boolean = false,
    val isClearingBrowsingData: Boolean = false,
)
