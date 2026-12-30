package com.cybershield.browser.data

import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.async
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class UrlScanModelsTest {

    @Test
    fun buildRequestJson_escapesSpecialChars() {
        val json = UrlScanJson.buildRequestJson(
            url = """https://example.com/a"b\c""",
            includeAi = false,
        )
        assertEquals("""{"url":"https://example.com/a\"b\\c","include_ai":false}""", json)
    }

    @Test
    fun parseResponseJson_parsesAllowAndBlockPayloads() {
        val allowJson = """
            {
              "success": true,
              "action": "allow",
              "risk_level": "low",
              "risk_score": 0,
              "scheme": "https",
              "normalized_host": "google.com",
              "sanitized_url": "https://google.com",
              "has_query_params": false,
              "suspicious_indicators": [],
              "explanation": "No common phishing indicators detected.",
              "recommended_actions": ["Verify domains."],
              "analysis_provider": "rule_based",
              "is_fallback": false,
              "cached": false,
              "disclaimer": "Probabilistic result."
            }
        """.trimIndent()

        val allow = UrlScanJson.parseResponseJson(allowJson, "https://google.com")
        assertNotNull(allow)
        assertEquals(ScanAction.ALLOW, allow!!.action)
        assertEquals(0, allow.riskScore)
        assertEquals("google.com", allow.normalizedHost)

        val blockJson = """
            {
              "action": "block",
              "risk_level": "critical",
              "risk_score": 95,
              "scheme": "http",
              "normalized_host": "sbi-kyc-verification.xyz",
              "sanitized_url": "http://sbi-kyc-verification.xyz/login",
              "suspicious_indicators": ["Uses unencrypted HTTP", "Brand impersonation"],
              "explanation": "Blocked phishing link.",
              "recommended_actions": ["Do not proceed."]
            }
        """.trimIndent()

        val block = UrlScanJson.parseResponseJson(blockJson, "http://sbi-kyc-verification.xyz/login")
        assertNotNull(block)
        assertEquals(ScanAction.BLOCK, block!!.action)
        assertEquals("critical", block.riskLevel)
        assertEquals(95, block.riskScore)
        assertEquals(2, block.suspiciousIndicators.size)
        assertTrue(block.confirmedThreats.isEmpty())
        assertTrue(block.suspiciousCharacteristics.isEmpty())
        assertTrue(block.informationalObservations.isEmpty())
    }

    @Test
    fun parseResponseJson_parsesStructuredEvidenceGroups() {
        val json = """
            {
              "action": "warn",
              "risk_level": "medium",
              "risk_score": 30,
              "scheme": "https",
              "normalized_host": "example.shop",
              "sanitized_url": "https://example.shop/login",
              "suspicious_indicators": ["Single login term", "Shortened path"],
              "confirmed_threats": ["Blocked embedded script"],
              "suspicious_characteristics": ["Unverified domain resemblance"],
              "informational_observations": ["Uncommon domain extension (.shop)"],
              "explanation": "Evidence breakdown test.",
              "recommended_actions": ["Verify carefully."]
            }
        """.trimIndent()

        val parsed = UrlScanJson.parseResponseJson(json, "https://example.shop/login")
        assertNotNull(parsed)
        assertEquals(listOf("Blocked embedded script"), parsed!!.confirmedThreats)
        assertEquals(listOf("Unverified domain resemblance"), parsed.suspiciousCharacteristics)
        assertEquals(listOf("Uncommon domain extension (.shop)"), parsed.informationalObservations)
        assertNull(parsed.reportId)
    }

    @Test
    fun parseResponseJson_parsesOptionalReportId() {
        val jsonWithReport = """
            {
              "action": "allow",
              "risk_level": "low",
              "risk_score": 0,
              "scheme": "https",
              "normalized_host": "google.com",
              "sanitized_url": "https://google.com",
              "report_id": "90214ca6-49b4-4d4c-b679-35af573b9b80"
            }
        """.trimIndent()
        val withId = UrlScanJson.parseResponseJson(jsonWithReport, "https://google.com")
        assertNotNull(withId)
        assertEquals("90214ca6-49b4-4d4c-b679-35af573b9b80", withId!!.reportId)

        val jsonNullReport = """
            {
              "action": "allow",
              "risk_level": "low",
              "risk_score": 0,
              "scheme": "https",
              "normalized_host": "google.com",
              "sanitized_url": "https://google.com",
              "report_id": null
            }
        """.trimIndent()
        val withoutId = UrlScanJson.parseResponseJson(jsonNullReport, "https://google.com")
        assertNotNull(withoutId)
        assertNull(withoutId!!.reportId)
    }

    @Test
    fun parseResponseJson_rejectsUnknownActionAndMalformedJson() {
        assertNull(
            UrlScanJson.parseResponseJson(
                """{"action":"safe","risk_level":"low","risk_score":0}""",
                "https://example.com",
            )
        )
        assertNull(
            UrlScanJson.parseResponseJson("{not valid json", "https://example.com")
        )
    }

    @Test
    fun redactForDisplay_stripsUserInfoMatrixQueryAndFragment() {
        val redacted = UrlScanJson.redactForDisplay(
            "https://bank.com:secret@evil.xyz/api;jsessionid=SESS99/page?otp=123456#frag"
        )
        assertEquals("https://evil.xyz/api;[REDACTED]/page?[REDACTED]", redacted)
        assertFalse(redacted.contains("secret"))
        assertFalse(redacted.contains("SESS99"))
        assertFalse(redacted.contains("123456"))
        assertFalse(redacted.contains("frag"))
    }

    @Test
    fun repository_failsSafeToUnverifiedWarnAndDoesNotCacheFailures() = runTest {
        var calls = 0
        val repo = UrlScanRepository(
            api = { _, _ ->
                calls++
                if (calls == 1) {
                    UrlScanOutcome.Failure("Timeout")
                } else {
                    UrlScanOutcome.Success(sampleResult(ScanAction.ALLOW, 0, "https://example.com"))
                }
            }
        )

        val first = repo.scanUrl("https://example.com")
        assertEquals(ScanAction.WARN, first.action)
        assertTrue(first.isBackendUnavailable)
        assertNull(first.riskScore)

        val second = repo.scanUrl("https://example.com")
        assertEquals(ScanAction.ALLOW, second.action)
        assertFalse(second.isBackendUnavailable)
        assertFalse(second.cached)

        val third = repo.scanUrl("https://example.com")
        assertEquals(ScanAction.ALLOW, third.action)
        assertTrue(third.cached)
        assertEquals(2, calls)
    }

    @Test
    fun repository_escalatesApkAllowToWarnButNeverDowngradesBlock() = runTest {
        val repoAllow = UrlScanRepository(
            api = { _, _ -> UrlScanOutcome.Success(sampleResult(ScanAction.ALLOW, 5, "https://example.com/app.apk")) }
        )
        val apkWarn = repoAllow.scanUrl("https://example.com/app.apk")
        assertEquals(ScanAction.WARN, apkWarn.action)
        assertTrue(apkWarn.suspiciousIndicators.any { it.contains("APK", ignoreCase = true) })

        val repoBlock = UrlScanRepository(
            api = { _, _ -> UrlScanOutcome.Success(sampleResult(ScanAction.BLOCK, 95, "https://evil.xyz/app.apk")) }
        )
        val apkBlock = repoBlock.scanUrl("https://evil.xyz/app.apk")
        assertEquals(ScanAction.BLOCK, apkBlock.action)
        assertEquals(95, apkBlock.riskScore)
    }

    @Test
    fun repository_clearCachePreventsInFlightScanFromRepopulatingCache() = runTest {
        var calls = 0
        val firstScanGate = CompletableDeferred<Unit>()
        val firstScanStarted = CompletableDeferred<Unit>()
        val repo = UrlScanRepository(
            api = { url, _ ->
                calls++
                if (calls == 1) {
                    firstScanStarted.complete(Unit)
                    firstScanGate.await()
                }
                UrlScanOutcome.Success(sampleResult(ScanAction.ALLOW, 0, url))
            },
        )

        // Start two concurrent callers (single-flight deduplication).
        val first = async { repo.scanUrl("https://example.com") }
        firstScanStarted.await()
        val joined = async { repo.scanUrl("https://example.com") }

        // Clear cache while request is in flight — must not corrupt single-flight waiters.
        repo.clearCache()
        firstScanGate.complete(Unit)

        assertEquals(ScanAction.ALLOW, first.await().action)
        assertEquals(ScanAction.ALLOW, joined.await().action)
        assertEquals(1, calls)

        // Subsequent scan must miss the cache (in-flight result was not repopulated).
        val afterClear = repo.scanUrl("https://example.com")
        assertFalse(afterClear.cached)
        assertEquals(2, calls)
    }

    private fun sampleResult(action: ScanAction, score: Int, url: String) = UrlScanResult(
        action = action,
        riskLevel = when (action) {
            ScanAction.ALLOW -> "low"
            ScanAction.WARN -> "medium"
            ScanAction.BLOCK -> "critical"
        },
        riskScore = score,
        scheme = "https",
        normalizedHost = "example.com",
        sanitizedUrl = url,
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
