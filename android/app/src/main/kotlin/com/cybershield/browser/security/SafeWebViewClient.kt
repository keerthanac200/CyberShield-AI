package com.cybershield.browser.security

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Bitmap
import android.net.http.SslError
import android.os.Handler
import android.os.Looper
import android.webkit.ConsoleMessage
import android.webkit.CookieManager
import android.webkit.GeolocationPermissions
import android.webkit.PermissionRequest
import android.webkit.RenderProcessGoneDetail
import android.webkit.SslErrorHandler
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebStorage
import android.webkit.WebView
import android.webkit.WebViewClient
import android.webkit.WebViewDatabase
import java.util.concurrent.atomic.AtomicBoolean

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
 * Result of clearing local WebView browsing data.
 *
 * [hadCookies] mirrors Android's `CookieManager.removeAllCookies` boolean
 * (`false` means no cookies existed to remove, which is still a success).
 */
data class ClearWebViewDataResult(
    val success: Boolean,
    val hadCookies: Boolean = false,
    val errorMessage: String? = null,
)

/**
 * Coordinates local WebView data clearing so `flushCookies()` and `onComplete()`
 * run strictly after asynchronous cookie removal completes, at most once.
 *
 * Non-cookie clearing errors are recorded without aborting cookie removal.
 */
internal fun executeCookieAndDataClear(
    clearNonCookieData: () -> Unit,
    removeAllCookies: (onRemoved: (Boolean) -> Unit) -> Unit,
    flushCookies: () -> Unit,
    onComplete: (ClearWebViewDataResult) -> Unit,
) {
    val completed = AtomicBoolean(false)
    var firstError: Throwable? = null

    fun finish(result: ClearWebViewDataResult) {
        if (completed.compareAndSet(false, true)) {
            onComplete(result)
        }
    }

    try {
        clearNonCookieData()
    } catch (t: Throwable) {
        firstError = t
    }

    try {
        removeAllCookies { removed ->
            if (!completed.compareAndSet(false, true)) {
                return@removeAllCookies
            }
            try {
                flushCookies()
            } catch (t: Throwable) {
                if (firstError == null) firstError = t
            }
            val err = firstError
            if (err == null) {
                onComplete(ClearWebViewDataResult(success = true, hadCookies = removed))
            } else {
                onComplete(
                    ClearWebViewDataResult(
                        success = false,
                        hadCookies = removed,
                        errorMessage = err.message?.takeIf(String::isNotBlank)
                            ?: "Unable to clear all local browsing data.",
                    ),
                )
            }
        }
    } catch (t: Throwable) {
        val err = firstError ?: t
        finish(
            ClearWebViewDataResult(
                success = false,
                hadCookies = false,
                errorMessage = err.message?.takeIf(String::isNotBlank)
                    ?: "Unable to clear cookies and local browsing data.",
            ),
        )
    }
}

/**
 * Clears local WebView browsing data (cache, history, form data, WebStorage,
 * geolocation permissions, WebView database / HTTP auth credentials, and cookies).
 *
 * Runs WebView operations on the main thread and calls `CookieManager.flush()`
 * strictly inside the `removeAllCookies` completion callback.
 */
@Suppress("DEPRECATION")
fun clearSecureWebViewData(
    context: Context,
    webView: WebView?,
    onComplete: (ClearWebViewDataResult) -> Unit,
) {
    val appContext = context.applicationContext
    val mainHandler = Handler(Looper.getMainLooper())
    val runOnMain: (() -> Unit) -> Unit = { action ->
        if (Looper.myLooper() == Looper.getMainLooper()) {
            action()
        } else {
            mainHandler.post(action)
        }
    }

    runOnMain {
        executeCookieAndDataClear(
            clearNonCookieData = {
                var firstError: Throwable? = null
                fun runStep(block: () -> Unit) {
                    try {
                        block()
                    } catch (t: Throwable) {
                        if (firstError == null) firstError = t
                    }
                }

                runStep {
                    webView?.apply {
                        stopLoading()
                        clearCache(true)
                        clearHistory()
                        clearFormData()
                    }
                }
                runStep { WebStorage.getInstance().deleteAllData() }
                runStep { GeolocationPermissions.getInstance().clearAll() }
                runStep {
                    WebViewDatabase.getInstance(appContext).apply {
                        clearHttpAuthUsernamePassword()
                        clearFormData()
                    }
                }

                firstError?.let { throw it }
            },
            removeAllCookies = { onRemoved ->
                val cookieManager = CookieManager.getInstance()
                cookieManager.removeAllCookies { removed ->
                    runOnMain { onRemoved(removed) }
                }
            },
            flushCookies = {
                CookieManager.getInstance().flush()
            },
            onComplete = onComplete,
        )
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
    fun onRenderProcessGone(didCrash: Boolean) {}
}

/**
 * Evaluates WebView navigation requests safely:
 * - Main-frame requests pass through full pre-load scanning and redirect checks.
 * - Subframe (`<iframe>`) requests are NOT sent to the backend scanner, but unsafe
 *   or external URI schemes are blocked locally via [UrlPolicy].
 */
internal fun handleWebViewNavigationRequest(
    url: String?,
    isForMainFrame: Boolean,
    isRedirect: Boolean,
    callbacks: SafeWebViewCallbacks,
): Boolean {
    if (url == null) return true
    if (!isForMainFrame) {
        return UrlPolicy.checkNavigationScheme(url) is UrlPolicy.InputResolution.Blocked
    }
    return callbacks.shouldInterceptNavigation(url, isRedirect = isRedirect)
}

/**
 * Hardened WebViewClient enforcing pre-load URL scanning and redirect re-checks:
 * - Blocks dangerous/external URI schemes locally before scanning (including iframes).
 * - Halts every unapproved top-level navigation and redirect until scanned.
 * - Cancels ALL TLS/SSL certificate errors unconditionally.
 */
class SafeWebViewClient(
    private val callbacks: SafeWebViewCallbacks,
) : WebViewClient() {

    override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
        if (request == null) {
            // Fail closed when navigation metadata cannot be verified.
            return true
        }
        return handleWebViewNavigationRequest(
            url = request.url?.toString(),
            isForMainFrame = request.isForMainFrame,
            isRedirect = request.isRedirect,
            callbacks = callbacks,
        )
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

    override fun onRenderProcessGone(
        view: WebView?,
        detail: RenderProcessGoneDetail?,
    ): Boolean {
        // Prevent the host app process from terminating when the WebView renderer stops.
        callbacks.onRenderProcessGone(detail?.didCrash() == true)
        return true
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
