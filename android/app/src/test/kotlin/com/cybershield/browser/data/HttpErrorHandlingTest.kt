package com.cybershield.browser.data

import com.cybershield.browser.ui.ChatViewModel
import com.cybershield.browser.ui.ReportsViewModel
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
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
import java.time.Instant
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter

@OptIn(ExperimentalCoroutinesApi::class)
class HttpErrorHandlingTest {

    private val testDispatcher = StandardTestDispatcher()
    private val fixedNow: Instant = Instant.parse("2026-12-30T18:00:00Z")

    @Before
    fun setUp() {
        Dispatchers.setMain(testDispatcher)
    }

    @After
    fun tearDown() {
        Dispatchers.resetMain()
    }

    @Test
    fun parseRetryAfterSeconds_handlesValidSecondsHttpDateAndRejectsInvalidValues() {
        assertEquals(30L, HttpErrorUtils.parseRetryAfterSeconds("30", fixedNow))
        assertEquals(120L, HttpErrorUtils.parseRetryAfterSeconds("  120 ", fixedNow))

        val futureDate = DateTimeFormatter.RFC_1123_DATE_TIME
            .withZone(ZoneOffset.UTC)
            .format(fixedNow.plusSeconds(45))
        assertEquals(45L, HttpErrorUtils.parseRetryAfterSeconds(futureDate, fixedNow))

        val pastDate = DateTimeFormatter.RFC_1123_DATE_TIME
            .withZone(ZoneOffset.UTC)
            .format(fixedNow.minusSeconds(10))
        assertNull(HttpErrorUtils.parseRetryAfterSeconds(pastDate, fixedNow))

        listOf(null, "", "   ", "0", "-15", "+10", "3.5", "not-a-date", "99999999999999999999999", "86400").forEach { raw ->
            assertNull("Expected null for Retry-After='$raw'", HttpErrorUtils.parseRetryAfterSeconds(raw, fixedNow))
        }
    }

    @Test
    fun http429_formatsSafeUserFriendlyMessagesAcrossAllClients() {
        val scannerSeconds = mapScannerHttpError(429, "25", fixedNow)
        assertTrue(scannerSeconds.contains("rate-limited", ignoreCase = true))
        assertTrue(scannerSeconds.contains("25 seconds"))

        val futureDate = DateTimeFormatter.RFC_1123_DATE_TIME
            .withZone(ZoneOffset.UTC)
            .format(fixedNow.plusSeconds(120))
        val reportsDate = mapReportsHttpError(429, futureDate, fixedNow) as ReportsOutcome.Error
        assertEquals(429, reportsDate.httpCode)
        assertTrue(reportsDate.message.contains("2 minutes"))

        val chatMalformed = mapChatHttpError(429, "invalid-retry", fixedNow) as ChatOutcome.Error
        assertEquals(429, chatMalformed.httpCode)
        assertTrue(chatMalformed.message.contains("wait a moment", ignoreCase = true))
        assertFalse(chatMalformed.message.contains("invalid-retry"))

        val chatMissing = mapChatHttpError(429, null, fixedNow) as ChatOutcome.Error
        assertEquals(429, chatMissing.httpCode)
        assertTrue(chatMissing.message.contains("wait a moment", ignoreCase = true))
    }

    @Test
    fun http413_returnsActionableSizeLimitMessagesAcrossAllClients() {
        val scanner413 = mapScannerHttpError(413, null, fixedNow)
        assertTrue(scanner413.contains("too long", ignoreCase = true))

        val reports413 = mapReportsHttpError(413, null, fixedNow) as ReportsOutcome.Error
        assertEquals(413, reports413.httpCode)
        assertTrue(reports413.message.contains("too large", ignoreCase = true))

        val chat413 = mapChatHttpError(413, null, fixedNow) as ChatOutcome.Error
        assertEquals(413, chat413.httpCode)
        assertTrue(chat413.message.contains("too large", ignoreCase = true))
        assertTrue(chat413.message.contains("shorten", ignoreCase = true))
    }

    @Test
    fun existing422_404_503_500_behaviorRemainsIntact() {
        val chat422 = mapChatHttpError(422, null, fixedNow) as ChatOutcome.Error
        assertEquals(422, chat422.httpCode)
        assertTrue(chat422.message.contains("shorter, valid cybersecurity question"))

        assertTrue(mapReportsHttpError(404, null, fixedNow) is ReportsOutcome.NotFound)
        assertTrue(mapReportsHttpError(503, null, fixedNow) is ReportsOutcome.ServiceUnavailable)

        val reports500 = mapReportsHttpError(500, null, fixedNow) as ReportsOutcome.Error
        assertEquals(500, reports500.httpCode)
        assertTrue(reports500.message.contains("internal server error", ignoreCase = true))

        assertTrue(mapScannerHttpError(500, null, fixedNow).contains("internal server error", ignoreCase = true))
    }

    @Test
    fun commonHttpStatuses_produceFriendlyMessagesAcrossScannerReportsAndChat() {
        val statuses = listOf(401, 403, 413, 429, 500, 502, 503, 504)
        for (code in statuses) {
            val scannerMsg = mapScannerHttpError(code, "20", fixedNow)
            val reportsOut = mapReportsHttpError(code, "20", fixedNow)
            val chatOut = mapChatHttpError(code, "20", fixedNow) as ChatOutcome.Error

            assertTrue("Scanner empty msg for $code", scannerMsg.isNotBlank())
            assertFalse("Scanner leaks token", scannerMsg.contains("csa1."))
            assertEquals(code, chatOut.httpCode)
            assertTrue("Chat empty msg for $code", chatOut.message.isNotBlank())
            when (code) {
                503 -> assertTrue(reportsOut is ReportsOutcome.ServiceUnavailable)
                429 -> {
                    val err = reportsOut as ReportsOutcome.Error
                    assertEquals(429, err.httpCode)
                    assertTrue(err.message.contains("20 seconds"))
                    assertTrue(scannerMsg.contains("20 seconds"))
                    assertTrue(chatOut.message.contains("20 seconds"))
                }
                else -> {
                    val err = reportsOut as ReportsOutcome.Error
                    assertEquals(code, err.httpCode)
                    assertTrue(err.message.isNotBlank())
                }
            }
        }
    }

    @Test
    fun urlScanner_retriesOnceOn401AndUsesRefreshedBearerToken() = runTest(testDispatcher) {
        val seenTokens = mutableListOf<String?>()
        var refreshCalls = 0
        val allowJson = """
            {
              "success": true,
              "action": "allow",
              "risk_level": "low",
              "risk_score": 5,
              "scheme": "https",
              "normalized_host": "example.com",
              "sanitized_url": "https://example.com/",
              "has_query_params": false,
              "suspicious_indicators": [],
              "explanation": "Safe static check.",
              "recommended_actions": [],
              "analysis_provider": "rule_based",
              "is_fallback": false,
              "cached": false,
              "disclaimer": "Probabilistic."
            }
        """.trimIndent()

        val client = HttpUrlScannerClient(
            endpointUrl = "https://example.test/api/v1/analyze/url",
            clientIdProvider = { "legacy-must-never-be-sent" },
            accessTokenResultProvider = { forceRefresh ->
                if (forceRefresh) {
                    refreshCalls++
                    AccessTokenResult.Available("token-refreshed")
                } else {
                    AccessTokenResult.Available("token-expired")
                }
            },
            httpExecutor = { _, _, bearerToken, _, _ ->
                seenTokens.add(bearerToken)
                if (seenTokens.size == 1) {
                    ScannerHttpResponse(statusCode = 401)
                } else {
                    ScannerHttpResponse(statusCode = 200, body = allowJson)
                }
            },
        )

        val outcome = client.scanUrl("https://example.com", includeAi = false)
        assertTrue(outcome is UrlScanOutcome.Success)
        assertEquals(1, refreshCalls)
        assertEquals(listOf("token-expired", "token-refreshed"), seenTokens)
    }

    @Test
    fun urlScanner_401RefreshFailureAndRepeated401_neverRetryForeverOrReturnAllow() = runTest(testDispatcher) {
        // Case A: refresh fails -> 1 HTTP call, fails safely to WARN in repository.
        var httpCallsA = 0
        var refreshCallsA = 0
        val clientA = HttpUrlScannerClient(
            endpointUrl = "https://example.test/api/v1/analyze/url",
            accessTokenResultProvider = { forceRefresh ->
                if (forceRefresh) {
                    refreshCallsA++
                    AccessTokenResult.Unauthorized(isReuseDetected = true)
                } else {
                    AccessTokenResult.Available("stale-token")
                }
            },
            httpExecutor = { _, _, _, _, _ ->
                httpCallsA++
                ScannerHttpResponse(statusCode = 401)
            },
        )
        val repoA = UrlScanRepository(clientA)
        val resultA = repoA.scanUrl("https://example.com")
        assertEquals(1, httpCallsA)
        assertEquals(1, refreshCallsA)
        assertEquals(ScanAction.WARN, resultA.action)
        assertTrue(resultA.isBackendUnavailable)

        // Case B: retried request still returns 401 -> stops after 2 HTTP calls & 1 refresh.
        var httpCallsB = 0
        var refreshCallsB = 0
        val clientB = HttpUrlScannerClient(
            endpointUrl = "https://example.test/api/v1/analyze/url",
            accessTokenResultProvider = { forceRefresh ->
                if (forceRefresh) {
                    refreshCallsB++
                    AccessTokenResult.Available("new-token-still-rejected")
                } else {
                    AccessTokenResult.Available("old-token")
                }
            },
            httpExecutor = { _, _, _, _, _ ->
                httpCallsB++
                ScannerHttpResponse(statusCode = 401)
            },
        )
        val outcomeB = clientB.scanUrl("https://example.com", includeAi = false)
        assertTrue(outcomeB is UrlScanOutcome.Failure)
        assertEquals(2, httpCallsB)
        assertEquals(1, refreshCallsB)
    }

    @Test
    fun urlScanner_doesNotRefreshOrRetryOn403_413_429_5xxAndNeverReturnsAllow() = runTest(testDispatcher) {
        for (code in listOf(403, 413, 429, 500, 502, 503, 504)) {
            var httpCalls = 0
            var refreshCalls = 0
            val client = HttpUrlScannerClient(
                endpointUrl = "https://example.test/api/v1/analyze/url",
                accessTokenResultProvider = { forceRefresh ->
                    if (forceRefresh) refreshCalls++
                    AccessTokenResult.Available("valid-token")
                },
                httpExecutor = { _, _, _, _, _ ->
                    httpCalls++
                    ScannerHttpResponse(statusCode = code, retryAfterHeader = if (code == 429) "15" else null)
                },
            )
            val result = UrlScanRepository(client).scanUrl("https://example.com")
            assertEquals("Unexpected retry count for HTTP $code", 1, httpCalls)
            assertEquals("Unexpected refresh for HTTP $code", 0, refreshCalls)
            assertEquals("Failed scan for HTTP $code must be WARN", ScanAction.WARN, result.action)
            assertTrue(result.isBackendUnavailable)
            if (code == 429) {
                assertTrue(result.explanation.contains("15 seconds"))
            }
        }
    }

    @Test
    fun urlScanner_and_reportsClient_preserveOffline_429_503_withoutMisreportingAs401() = runTest(testDispatcher) {
        // Offline from auth manager stays Offline in ReportsClient & ViewModel.
        val offlineReports = HttpReportsClient(
            baseUrl = "https://example.test",
            accessTokenResultProvider = { AccessTokenResult.Offline },
            httpExecutor = { _, _, _, _, _ -> error("HTTP must not be called when offline") },
        )
        val offOutcome = offlineReports.listReports()
        assertTrue(offOutcome is ReportsOutcome.Offline)

        val offVm = ReportsViewModel(ReportsRepository(offlineReports))
        offVm.loadInitialOrRefresh()
        advanceUntilIdle()
        assertTrue(offVm.uiState.value.isOffline)

        // 503 from auth manager stays ServiceUnavailable (never 401).
        val unavailReports = HttpReportsClient(
            baseUrl = "https://example.test",
            accessTokenResultProvider = { AccessTokenResult.ServiceUnavailable(503) },
            httpExecutor = { _, _, _, _, _ -> error("HTTP must not be called on auth 503") },
        )
        assertTrue(unavailReports.listReports() is ReportsOutcome.ServiceUnavailable)

        // 429 from auth manager preserves Retry-After (never 401).
        val rlReports = HttpReportsClient(
            baseUrl = "https://example.test",
            accessTokenResultProvider = { AccessTokenResult.RateLimited("40") },
            httpExecutor = { _, _, _, _, _ -> error("HTTP must not be called on auth 429") },
        )
        val rlOutcome = rlReports.listReports() as ReportsOutcome.Error
        assertEquals(429, rlOutcome.httpCode)
        assertTrue(rlOutcome.message.contains("40 seconds"))

        // Offline from auth manager on URL scanner produces offline failure -> WARN (never ALLOW).
        val offlineScanner = HttpUrlScannerClient(
            endpointUrl = "https://example.test/api/v1/analyze/url",
            accessTokenResultProvider = { AccessTokenResult.Offline },
            httpExecutor = { _, _, _, _, _ -> error("HTTP must not be called when offline") },
        )
        val offlineScan = UrlScanRepository(offlineScanner).scanUrl("https://example.com")
        assertEquals(ScanAction.WARN, offlineScan.action)
        assertTrue(offlineScan.explanation.contains("offline", ignoreCase = true))

        // UnknownHostException during scanner request stays offline message.
        val dnsScanner = HttpUrlScannerClient(
            endpointUrl = "https://example.test/api/v1/analyze/url",
            accessTokenResultProvider = { AccessTokenResult.Available("tok") },
            httpExecutor = { _, _, _, _, _ -> throw java.net.UnknownHostException("no dns") },
        )
        val dnsOutcome = dnsScanner.scanUrl("https://example.com", includeAi = false) as UrlScanOutcome.Failure
        assertTrue(dnsOutcome.reason.contains("offline", ignoreCase = true))
    }

    @Test
    fun errorPropagation_reachesRepositoryAndViewModelsWithoutSilentTruncationOrRetryLoops() = runTest(testDispatcher) {
        // 1. URL scanner 429 fails safe to unverified WARN with friendly explanation & no tight retry loop.
        var scanCalls = 0
        val repo = UrlScanRepository(
            api = { _, _ ->
                scanCalls++
                UrlScanOutcome.Failure(mapScannerHttpError(429, "10", fixedNow))
            },
        )
        val scanResult = repo.scanUrl("https://example.com")
        assertEquals(1, scanCalls)
        assertEquals(ScanAction.WARN, scanResult.action)
        assertTrue(scanResult.isBackendUnavailable)
        assertTrue(scanResult.explanation.contains("10 seconds"))

        // 2. ChatViewModel surfaces 413 cleanly and preserves original prompt for user retry without truncating.
        var sentMessage = ""
        val chatVm = ChatViewModel { msg, _ ->
            sentMessage = msg
            mapChatHttpError(413, null, fixedNow)
        }
        val prompt = "A".repeat(400)
        chatVm.sendPrompt(prompt)
        advanceUntilIdle()
        assertEquals(prompt, sentMessage)
        assertEquals(prompt, chatVm.uiState.value.lastFailedPrompt)
        assertNotNull(chatVm.uiState.value.errorMessage)
        assertTrue(chatVm.uiState.value.errorMessage!!.contains("too large", ignoreCase = true))

        // 3. ReportsViewModel surfaces 429 error cleanly without marking offline.
        val reportsVm = ReportsViewModel(
            ReportsRepository(
                api = object : ReportsApi {
                    override suspend fun listReports(
                        analysisType: AnalysisType?,
                        riskLevel: String?,
                        page: Int,
                        pageSize: Int,
                    ): ReportsOutcome<ReportListPage> = mapReportsHttpError(429, "30", fixedNow)

                    override suspend fun getSummary(analysisType: AnalysisType?): ReportsOutcome<ReportSummary> =
                        mapReportsHttpError(429, "30", fixedNow)

                    override suspend fun getReportDetail(reportId: String): ReportsOutcome<ReportDetail> =
                        mapReportsHttpError(429, "30", fixedNow)

                    override suspend fun deleteReport(reportId: String): ReportsOutcome<ReportDeleteResult> =
                        mapReportsHttpError(429, "30", fixedNow)
                },
            ),
        )
        reportsVm.loadInitialOrRefresh()
        advanceUntilIdle()
        assertFalse(reportsVm.uiState.value.isOffline)
        assertTrue(reportsVm.uiState.value.errorMessage!!.contains("30 seconds"))
    }

    @Test
    fun reportsAndUrlScanner_convertThrownAuthProviderExceptionsToSafeUnavailableOutcomes() = runTest(testDispatcher) {
        val secretDetail = "secret-keystore-detail-xyz"

        // 1. ReportsClient initial auth provider exception -> ServiceUnavailable without leaking details.
        val reportsInitFail = HttpReportsClient(
            baseUrl = "https://example.test",
            accessTokenResultProvider = { throw SecurityException(secretDetail) },
            httpExecutor = { _, _, _, _, _ -> error("HTTP must not be called") },
        )
        val reportsInitOut = reportsInitFail.listReports()
        assertTrue(reportsInitOut is ReportsOutcome.ServiceUnavailable)
        assertFalse((reportsInitOut as ReportsOutcome.ServiceUnavailable).message.contains(secretDetail))

        // 2. ReportsClient refresh auth provider exception after 401 -> ServiceUnavailable, no extra HTTP retry.
        var reportHttpCalls = 0
        val reportsRefreshFail = HttpReportsClient(
            baseUrl = "https://example.test",
            accessTokenResultProvider = { forceRefresh ->
                if (forceRefresh) throw IllegalStateException(secretDetail)
                AccessTokenResult.Available("expired-token")
            },
            httpExecutor = { _, _, _, _, _ ->
                reportHttpCalls++
                ReportsHttpResponse(statusCode = 401)
            },
        )
        val reportsRefreshOut = reportsRefreshFail.listReports()
        assertEquals(1, reportHttpCalls)
        assertTrue(reportsRefreshOut is ReportsOutcome.ServiceUnavailable)
        assertFalse((reportsRefreshOut as ReportsOutcome.ServiceUnavailable).message.contains(secretDetail))

        // 3. UrlScannerClient initial auth provider exception -> safe failure & WARN (never ALLOW).
        val scannerInitFail = HttpUrlScannerClient(
            endpointUrl = "https://example.test/api/v1/analyze/url",
            accessTokenResultProvider = { throw SecurityException(secretDetail) },
            httpExecutor = { _, _, _, _, _ -> error("HTTP must not be called") },
        )
        val scanInitFailOut = scannerInitFail.scanUrl("https://example.com", includeAi = false) as UrlScanOutcome.Failure
        assertFalse(scanInitFailOut.reason.contains(secretDetail))
        val scanInitWarn = UrlScanRepository(scannerInitFail).scanUrl("https://example.com")
        assertEquals(ScanAction.WARN, scanInitWarn.action)
        assertTrue(scanInitWarn.isBackendUnavailable)
        assertFalse(scanInitWarn.explanation.contains(secretDetail))

        // 4. UrlScannerClient refresh auth provider exception after 401 -> safe failure, no extra retry, WARN.
        var scanHttpCalls = 0
        val scannerRefreshFail = HttpUrlScannerClient(
            endpointUrl = "https://example.test/api/v1/analyze/url",
            accessTokenResultProvider = { forceRefresh ->
                if (forceRefresh) throw IllegalStateException(secretDetail)
                AccessTokenResult.Available("expired-token")
            },
            httpExecutor = { _, _, _, _, _ ->
                scanHttpCalls++
                ScannerHttpResponse(statusCode = 401)
            },
        )
        val scanRefreshResult = UrlScanRepository(scannerRefreshFail).scanUrl("https://example.com")
        assertEquals(1, scanHttpCalls)
        assertEquals(ScanAction.WARN, scanRefreshResult.action)
        assertTrue(scanRefreshResult.isBackendUnavailable)
        assertFalse(scanRefreshResult.explanation.contains(secretDetail))
    }
}
