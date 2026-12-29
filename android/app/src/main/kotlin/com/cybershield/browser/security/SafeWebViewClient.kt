package com.cybershield.browser.security

import android.annotation.SuppressLint
import android.graphics.Bitmap
import android.net.http.SslError
import android.webkit.ConsoleMessage
import android.webkit.CookieManager
import android.webkit.GeolocationPermissions
import android.webkit.PermissionRequest
import android.webkit.SslErrorHandler
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebStorage
import android.webkit.WebView
import android.webkit.WebViewClient

/**
 * Applies hardened security defaults to the browser WebView.
 */
@SuppressLint("SetJavaScriptEnabled")
@Suppress("DEPRECATION")
fun configureSecureWebView(webView: WebView) {
    webView.settings.apply {
        javaScriptEnabled = true
        domStorageEnabled = true
        allowFileAccess = false
        allowContentAccess = false
        allowFileAccessFromFileURLs = false
        allowUniversalAccessFromFileURLs = false
        mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
        safeBrowsingEnabled = true
        setSupportMultipleWindows(false)
        javaScriptCanOpenWindowsAutomatically = false
        setGeolocationEnabled(false)
        cacheMode = WebSettings.LOAD_DEFAULT
        builtInZoomControls = true
        displayZoomControls = false
        useWideViewPort = true
        loadWithOverviewMode = true
    }

    CookieManager.getInstance().apply {
        setAcceptCookie(true)
        setAcceptThirdPartyCookies(webView, false)
    }

    // Explicitly avoid registering any @JavascriptInterface bridge.
    webView.isLongClickable = true
}

/**
 * Clears local WebView browsing data (cookies, WebStorage, cache, form data, and history).
 */
fun clearSecureWebViewData(webView: WebView?) {
    CookieManager.getInstance().apply {
        removeAllCookies(null)
        flush()
    }
    WebStorage.getInstance().deleteAllData()
    webView?.apply {
        clearCache(true)
        clearHistory()
        clearFormData()
    }
}

/**
 * Callbacks bridging WebView lifecycle & pre-load scan gate events into the ViewModel.
 */
interface SafeWebViewCallbacks {
    /**
     * Return `true` to intercept/cancel WebView loading (e.g., blocked scheme or pending scan).
     * Return `false` ONLY when this exact URL has already been cleared for loading.
     */
    fun shouldInterceptNavigation(url: String, isRedirect: Boolean): Boolean

    /**
     * Defense-in-depth hook for server-side / JS redirects that bypass shouldOverrideUrlLoading.
     * Return `true` to immediately call `stopLoading()`.
     */
    fun onPageStartedIntercept(url: String): Boolean

    fun onPageFinished(url: String, canGoBack: Boolean, canGoForward: Boolean)
    fun onProgressChanged(progress: Int)
    fun onTitleChanged(title: String)
    fun onSslErrorBlocked(url: String, primaryError: Int = -1)
    fun onLoadError(description: String, failingUrl: String = "")
    fun onScriptLoadError(hint: String) {}
}

/**
 * Hardened WebViewClient enforcing pre-load URL scanning and redirect re-checks:
 * - Blocks dangerous/external URI schemes locally before scanning.
 * - Halts every unapproved top-level navigation and redirect until scanned.
 * - Cancels ALL TLS/SSL certificate errors unconditionally.
 */
class SafeWebViewClient(
    private val callbacks: SafeWebViewCallbacks,
) : WebViewClient() {

    override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
        if (request == null || !request.isForMainFrame) {
            return false
        }
        val targetUrl = request.url?.toString() ?: return true
        return callbacks.shouldInterceptNavigation(targetUrl, isRedirect = request.isRedirect)
    }

    override fun onPageStarted(view: WebView?, url: String?, favicon: Bitmap?) {
        super.onPageStarted(view, url, favicon)
        if (!url.isNullOrBlank()) {
            val mustStop = callbacks.onPageStartedIntercept(url)
            if (mustStop) {
                view?.stopLoading()
            }
        }
    }

    override fun onPageFinished(view: WebView?, url: String?) {
        super.onPageFinished(view, url)
        callbacks.onPageFinished(
            url = url.orEmpty(),
            canGoBack = view?.canGoBack() == true,
            canGoForward = view?.canGoForward() == true,
        )
    }

    override fun onReceivedSslError(
        view: WebView?,
        handler: SslErrorHandler?,
        error: SslError?,
    ) {
        // Security invariant: NEVER call handler.proceed().
        handler?.cancel()
        view?.stopLoading()
        val failingUrl = error?.url.orEmpty()
        val primaryError = error?.primaryError ?: -1
        callbacks.onSslErrorBlocked(failingUrl, primaryError)
    }

    override fun onReceivedError(
        view: WebView?,
        request: WebResourceRequest?,
        error: WebResourceError?,
    ) {
        super.onReceivedError(view, request, error)
        if (request?.isForMainFrame == true) {
            val description = error?.description?.toString()?.takeIf { it.isNotBlank() }
                ?: "Unable to load this website."
            val failingUrl = request.url?.toString().orEmpty()
            callbacks.onLoadError(description, failingUrl)
        }
    }
}

/**
 * Hardened WebChromeClient that reports loading progress/title and denies
 * sensitive browser permissions (camera, microphone, geolocation) by default.
 */
class SafeWebChromeClient(
    private val callbacks: SafeWebViewCallbacks,
) : WebChromeClient() {

    override fun onProgressChanged(view: WebView?, newProgress: Int) {
        super.onProgressChanged(view, newProgress)
        callbacks.onProgressChanged(newProgress.coerceIn(0, 100))
    }

    override fun onReceivedTitle(view: WebView?, title: String?) {
        super.onReceivedTitle(view, title)
        callbacks.onTitleChanged(title.orEmpty())
    }

    override fun onPermissionRequest(request: PermissionRequest?) {
        request?.deny()
    }

    override fun onGeolocationPermissionsShowPrompt(
        origin: String?,
        callback: GeolocationPermissions.Callback?,
    ) {
        callback?.invoke(origin, false, false)
    }

    override fun onConsoleMessage(consoleMessage: ConsoleMessage?): Boolean {
        if (consoleMessage?.messageLevel() == ConsoleMessage.MessageLevel.ERROR) {
            val msg = consoleMessage.message().orEmpty().lowercase()
            if (msg.contains("failed to load module script") ||
                msg.contains("strict mime type checking is enforced")
            ) {
                callbacks.onScriptLoadError(
                    "A website script failed to load due to a server MIME-type mismatch.",
                )
            }
        }
        return false
    }
}
