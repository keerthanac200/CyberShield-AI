package com.cybershield.browser.security

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class UrlPolicyTest {

    @Test
    fun resolveInput_routesPlainTextToGoogleSearch() {
        val result = UrlPolicy.resolveInput("cyber safety india")
        assertTrue(result is UrlPolicy.InputResolution.LoadUrl)
        val url = (result as UrlPolicy.InputResolution.LoadUrl).url
        assertEquals("https://www.google.com/search?q=cyber+safety+india", url)
    }

    @Test
    fun resolveInput_normalizesBareDomainToHttps() {
        val result = UrlPolicy.resolveInput("example.com/path")
        assertEquals(UrlPolicy.InputResolution.LoadUrl("https://example.com/path"), result)
    }

    @Test
    fun resolveInput_preservesExplicitHttpAndHttps() {
        assertEquals(
            UrlPolicy.InputResolution.LoadUrl("https://google.com"),
            UrlPolicy.resolveInput("https://google.com"),
        )
        assertEquals(
            UrlPolicy.InputResolution.LoadUrl("http://example.com"),
            UrlPolicy.resolveInput("http://example.com"),
        )
    }

    @Test
    fun resolveInput_blocksDangerousSchemes() {
        val blocked = listOf(
            "javascript:alert(1)",
            "file:///etc/passwd",
            "content://com.example/secret",
            "data:text/html,<script>alert(1)</script>",
            "intent://scan/#Intent;end",
            "vbscript:msgbox(1)",
        )
        blocked.forEach { target ->
            val result = UrlPolicy.resolveInput(target)
            assertTrue("Expected block for $target", result is UrlPolicy.InputResolution.Blocked)
        }
    }

    @Test
    fun resolveInput_blocksExternalAppSchemesFromAutoLaunching() {
        listOf("upi://pay?pa=merchant@bank", "tel:100", "sms:1930").forEach { target ->
            val result = UrlPolicy.resolveInput(target)
            assertTrue("Expected block for $target", result is UrlPolicy.InputResolution.Blocked)
        }
    }

    @Test
    fun resolveInput_normalizesBareHostPortToHttps() {
        assertEquals(
            UrlPolicy.InputResolution.LoadUrl("https://localhost:8000/api"),
            UrlPolicy.resolveInput("localhost:8000/api"),
        )
    }

    @Test
    fun resolveInput_rejectsUnicodeBidiOverrideChars() {
        val result = UrlPolicy.resolveInput("https://example.com/\u202Eevil.com")
        assertTrue(result is UrlPolicy.InputResolution.Blocked)
    }

    @Test
    fun isApkDownloadUrl_detectsApkAndXapkIgnoringQuery() {
        assertTrue(UrlPolicy.isApkDownloadUrl("https://example.com/app.apk?token=123"))
        assertTrue(UrlPolicy.isApkDownloadUrl("https://example.com/bundle.XAPK"))
        assertFalse(UrlPolicy.isApkDownloadUrl("https://example.com/page.html?next=app.apk"))
    }

    @Test
    fun checkNavigationScheme_rejectsEmptyHostBackslashAndMalformedPorts() {
        val invalidUrls = listOf(
            "https://",
            "http://",
            "https:///path",
            "http://:8080/path",
            "https://evil.com\\@trusted.com/login",
            "https://trusted.com\\evil.com",
            "https://example.com:99999/page",
            "https://example.com:0/page",
            "https://example.com:abc/page",
            "https://example.com:/page",
            "https://example.com:80:90/page",
            "https://example..com/page",
            "https://.example.com/page",
            "https://exa mple.com/page",
            "https://[::1/page",
            "https://[::1]:99999/page",
            "https://user@",
        )
        invalidUrls.forEach { bad ->
            assertTrue(
                "Expected Blocked for '$bad'",
                UrlPolicy.checkNavigationScheme(bad) is UrlPolicy.InputResolution.Blocked,
            )
            assertTrue(
                "Expected resolveInput Blocked for '$bad'",
                UrlPolicy.resolveInput(bad) is UrlPolicy.InputResolution.Blocked,
            )
        }
    }

    @Test
    fun checkNavigationScheme_preservesValidHttpsIdnIpv6AndPaths() {
        val validUrls = listOf(
            "https://www.wikipedia.org/wiki/Cybersecurity?lang=en#top",
            "https://example.com:8443/api/v1/check",
            "https://bücher.example/path?q=नमस्ते",
            "https://xn--bcher-kva.example/items",
            "https://[::1]:8080/local",
            "http://example.com/info",
        )
        validUrls.forEach { good ->
            assertEquals(
                "Expected LoadUrl for '$good'",
                UrlPolicy.InputResolution.LoadUrl(good),
                UrlPolicy.checkNavigationScheme(good),
            )
        }
    }

    @Test
    fun iframeNavigation_blocksUnsafeSchemesLocallyWithoutCallingScannerAndAllowsHttps() {
        var mainFrameCalls = 0
        val callbacks = object : SafeWebViewCallbacks {
            override fun shouldInterceptNavigation(url: String, isRedirect: Boolean): Boolean {
                mainFrameCalls++
                return true
            }
            override fun onPageStartedIntercept(url: String): Boolean = false
            override fun onPageFinished(url: String, canGoBack: Boolean, canGoForward: Boolean) = Unit
            override fun onProgressChanged(progress: Int) = Unit
            override fun onTitleChanged(title: String) = Unit
            override fun onSslErrorBlocked(url: String, primaryError: Int) = Unit
            override fun onLoadError(description: String, failingUrl: String) = Unit
        }

        // Unsafe / external iframe schemes must be blocked locally without calling backend scanner.
        listOf(
            "javascript:alert(1)",
            "data:text/html,<script>evil()</script>",
            "file:///etc/passwd",
            "intent://scan/#Intent;end",
            "upi://pay?pa=scammer@upi",
            "tel:100",
            "https://evil.com\\@trusted.com",
            "https://",
        ).forEach { unsafe ->
            assertTrue(
                "Expected iframe block for $unsafe",
                handleWebViewNavigationRequest(unsafe, isForMainFrame = false, isRedirect = false, callbacks = callbacks),
            )
        }

        // Valid HTTPS iframe must be allowed without triggering main-frame backend scan.
        assertFalse(
            handleWebViewNavigationRequest(
                "https://cdn.example.com/embed/player",
                isForMainFrame = false,
                isRedirect = false,
                callbacks = callbacks,
            ),
        )
        assertEquals(0, mainFrameCalls)

        // Main-frame navigation must still go through callbacks.
        assertTrue(
            handleWebViewNavigationRequest(
                "https://example.com/page",
                isForMainFrame = true,
                isRedirect = false,
                callbacks = callbacks,
            ),
        )
        assertEquals(1, mainFrameCalls)
    }

    @Test
    fun shouldOverrideUrlLoading_failsClosedWhenRequestIsNull() {
        var callbackInvoked = false
        val callbacks = object : SafeWebViewCallbacks {
            override fun shouldInterceptNavigation(url: String, isRedirect: Boolean): Boolean {
                callbackInvoked = true
                return false
            }
            override fun onPageStartedIntercept(url: String): Boolean = false
            override fun onPageFinished(url: String, canGoBack: Boolean, canGoForward: Boolean) = Unit
            override fun onProgressChanged(progress: Int) = Unit
            override fun onTitleChanged(title: String) = Unit
            override fun onSslErrorBlocked(url: String, primaryError: Int) = Unit
            override fun onLoadError(description: String, failingUrl: String) = Unit
        }
        val client = SafeWebViewClient(callbacks)

        assertTrue(client.shouldOverrideUrlLoading(null, null as android.webkit.WebResourceRequest?))
        assertFalse(callbackInvoked)
    }
}
