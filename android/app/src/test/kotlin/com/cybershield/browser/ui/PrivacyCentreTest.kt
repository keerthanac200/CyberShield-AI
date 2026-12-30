package com.cybershield.browser.ui

import com.cybershield.browser.data.AnalysisType
import com.cybershield.browser.data.ReportBulkDeleteResult
import com.cybershield.browser.data.ReportDeleteResult
import com.cybershield.browser.data.ReportDetail
import com.cybershield.browser.data.ReportListPage
import com.cybershield.browser.data.ReportSummary
import com.cybershield.browser.data.ReportSummaryItem
import com.cybershield.browser.data.ReportsApi
import com.cybershield.browser.data.ReportsJson
import com.cybershield.browser.data.ReportsOutcome
import com.cybershield.browser.data.ReportsRepository
import com.cybershield.browser.data.ScanAction
import com.cybershield.browser.security.ClearWebViewDataResult
import com.cybershield.browser.security.executeCookieAndDataClear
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

@OptIn(ExperimentalCoroutinesApi::class)
class PrivacyCentreTest {

    private val testDispatcher = StandardTestDispatcher()

    @Before
    fun setUp() {
        Dispatchers.setMain(testDispatcher)
    }

    @After
    fun tearDown() {
        Dispatchers.resetMain()
    }

    @Test
    fun parseBulkDeleteResult_validAndInvalidJson() {
        val valid = ReportsJson.parseBulkDeleteResult("""{"success":true,"deleted_count":5}""")
        assertNotNull(valid)
        assertTrue(valid!!.success)
        assertEquals(5, valid.deletedCount)

        val zero = ReportsJson.parseBulkDeleteResult("""{"success":true,"deleted_count":0}""")
        assertNotNull(zero)
        assertEquals(0, zero!!.deletedCount)

        assertNull(ReportsJson.parseBulkDeleteResult("""{"success":true}"""))
        assertNull(ReportsJson.parseBulkDeleteResult("not-json"))
    }

    @Test
    fun bulkDelete_requiresConfirmation_andRefreshesStateOnSuccess() = runTest(testDispatcher) {
        val fakeApi = FakeBulkReportsApi(
            initialItems = listOf(sampleItem("id-1"), sampleItem("id-2")),
            bulkDeleteOutcome = ReportsOutcome.Success(ReportBulkDeleteResult(true, 2)),
        )
        val vm = ReportsViewModel(ReportsRepository(fakeApi))
        vm.loadInitialOrRefresh()
        advanceUntilIdle()
        assertEquals(2, vm.uiState.value.items.size)

        vm.requestBulkDelete()
        assertTrue(vm.uiState.value.pendingBulkDelete)
        vm.cancelBulkDelete()
        assertFalse(vm.uiState.value.pendingBulkDelete)
        assertEquals(0, fakeApi.bulkDeleteCalls)

        vm.requestBulkDelete()
        vm.confirmBulkDelete()
        advanceUntilIdle()

        assertEquals(1, fakeApi.bulkDeleteCalls)
        assertFalse(vm.uiState.value.pendingBulkDelete)
        assertFalse(vm.uiState.value.isBulkDeleting)
        assertTrue(vm.uiState.value.items.isEmpty())
        assertEquals(0, vm.uiState.value.totalCount)
        assertEquals(0, vm.uiState.value.dashboardStats?.websitesScanned)
        assertEquals("Deleted 2 saved records.", vm.uiState.value.privacyStatusMessage)
        assertFalse(vm.uiState.value.isPrivacyStatusError)
    }

    @Test
    fun bulkDelete_errorSurfacesMessageWithoutClearingHistory() = runTest(testDispatcher) {
        val fakeApi = FakeBulkReportsApi(
            initialItems = listOf(sampleItem("id-1")),
            bulkDeleteOutcome = ReportsOutcome.ServiceUnavailable("Storage unavailable."),
        )
        val vm = ReportsViewModel(ReportsRepository(fakeApi))
        vm.loadInitialOrRefresh()
        advanceUntilIdle()

        vm.requestBulkDelete()
        vm.confirmBulkDelete()
        advanceUntilIdle()

        assertEquals(1, fakeApi.bulkDeleteCalls)
        assertEquals(1, vm.uiState.value.items.size)
        assertTrue(vm.uiState.value.isPrivacyStatusError)
        assertEquals("Storage unavailable.", vm.uiState.value.privacyStatusMessage)
    }

    @Test
    fun notifyLocalDataCleared_setsAndDismissesMessage() {
        val vm = ReportsViewModel(ReportsRepository(FakeBulkReportsApi(emptyList(), ReportsOutcome.Success(ReportBulkDeleteResult(true, 0)))))
        vm.notifyLocalDataCleared()
        assertNotNull(vm.uiState.value.privacyStatusMessage)
        assertFalse(vm.uiState.value.isPrivacyStatusError)
        vm.dismissPrivacyStatusMessage()
        assertNull(vm.uiState.value.privacyStatusMessage)
    }

    @Test
    fun notifyLocalDataClearFailed_setsErrorStatusAndDismisses() {
        val vm = ReportsViewModel(ReportsRepository(FakeBulkReportsApi(emptyList(), ReportsOutcome.Success(ReportBulkDeleteResult(true, 0)))))
        vm.notifyLocalDataClearFailed("Cookie store error.")
        assertEquals("Cookie store error.", vm.uiState.value.privacyStatusMessage)
        assertTrue(vm.uiState.value.isPrivacyStatusError)
        vm.dismissPrivacyStatusMessage()
        assertNull(vm.uiState.value.privacyStatusMessage)
        assertFalse(vm.uiState.value.isPrivacyStatusError)
    }

    @Test
    fun clearCookieAndData_flushesAndCompletesStrictlyAfterCookieRemoval() {
        val events = mutableListOf<String>()
        var cookieCallback: ((Boolean) -> Unit)? = null
        var finalResult: ClearWebViewDataResult? = null

        executeCookieAndDataClear(
            clearNonCookieData = { events.add("non_cookie") },
            removeAllCookies = { onRemoved ->
                events.add("remove_start")
                cookieCallback = onRemoved
            },
            flushCookies = { events.add("flush") },
            onComplete = { result ->
                events.add("complete")
                finalResult = result
            },
        )

        // Flush and completion must NOT run before the async callback fires.
        assertEquals(listOf("non_cookie", "remove_start"), events)
        assertNull(finalResult)

        // removed == false (no cookies existed) is still a valid success.
        cookieCallback!!.invoke(false)
        assertEquals(listOf("non_cookie", "remove_start", "flush", "complete"), events)
        val result = requireNotNull(finalResult)
        assertTrue(result.success)
        assertFalse(result.hadCookies)

        // Duplicate callback invocations must be ignored safely.
        cookieCallback.invoke(true)
        assertEquals(listOf("non_cookie", "remove_start", "flush", "complete"), events)
    }

    @Test
    fun clearCookieAndData_nonCookieFailureStillRemovesCookiesAndReportsError() {
        val events = mutableListOf<String>()
        var finalResult: ClearWebViewDataResult? = null

        executeCookieAndDataClear(
            clearNonCookieData = {
                events.add("non_cookie_throw")
                throw IllegalStateException("WebStorage locked")
            },
            removeAllCookies = { onRemoved ->
                events.add("remove")
                onRemoved(true)
            },
            flushCookies = { events.add("flush") },
            onComplete = { finalResult = it },
        )

        assertEquals(listOf("non_cookie_throw", "remove", "flush"), events)
        val result = requireNotNull(finalResult)
        assertFalse(result.success)
        assertTrue(result.hadCookies)
        assertEquals("WebStorage locked", result.errorMessage)
    }

    @Test
    fun clearCookieAndData_syncCookieExceptionReportsFailureWithoutCrashing() {
        var finalResult: ClearWebViewDataResult? = null
        executeCookieAndDataClear(
            clearNonCookieData = {},
            removeAllCookies = { throw RuntimeException("CookieManager unavailable") },
            flushCookies = {},
            onComplete = { finalResult = it },
        )
        val result = requireNotNull(finalResult)
        assertFalse(result.success)
        assertEquals("CookieManager unavailable", result.errorMessage)
    }

    private fun sampleItem(id: String) = ReportSummaryItem(
        id = id,
        analysisType = AnalysisType.URL,
        createdAt = "2026-12-30T00:00:00Z",
        riskLevel = "low",
        riskScore = 0,
        urlAction = ScanAction.ALLOW,
        targetSummary = "https://www.wikipedia.org/",
        detectedLanguage = null,
        analysisProvider = "rule_based",
        isFallback = false,
    )

    private class FakeBulkReportsApi(
        private var initialItems: List<ReportSummaryItem>,
        private val bulkDeleteOutcome: ReportsOutcome<ReportBulkDeleteResult>,
    ) : ReportsApi {
        var bulkDeleteCalls = 0

        override suspend fun listReports(
            analysisType: AnalysisType?,
            riskLevel: String?,
            page: Int,
            pageSize: Int,
        ): ReportsOutcome<ReportListPage> = ReportsOutcome.Success(
            ReportListPage(
                items = initialItems,
                total = initialItems.size,
                page = 1,
                pageSize = pageSize,
                totalPages = if (initialItems.isEmpty()) 0 else 1,
            ),
        )

        override suspend fun getSummary(analysisType: AnalysisType?): ReportsOutcome<ReportSummary> =
            ReportsOutcome.Success(
                ReportSummary(
                    totalReports = initialItems.size,
                    byType = mapOf("url" to initialItems.size, "message" to 0, "screenshot" to 0),
                    byRiskLevel = mapOf("low" to initialItems.size),
                ),
            )

        override suspend fun getReportDetail(reportId: String): ReportsOutcome<ReportDetail> =
            ReportsOutcome.NotFound("Not found")

        override suspend fun deleteReport(reportId: String): ReportsOutcome<ReportDeleteResult> =
            ReportsOutcome.Success(ReportDeleteResult(true, reportId))

        override suspend fun deleteAllReports(): ReportsOutcome<ReportBulkDeleteResult> {
            bulkDeleteCalls++
            if (bulkDeleteOutcome is ReportsOutcome.Success) {
                initialItems = emptyList()
            }
            return bulkDeleteOutcome
        }
    }
}
