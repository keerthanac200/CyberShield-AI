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
        assertTrue(reports500.message.contains("HTTP 500"))

        assertTrue(mapScannerHttpError(500, null, fixedNow).contains("HTTP 500"))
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
}
