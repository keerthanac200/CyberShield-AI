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
}
