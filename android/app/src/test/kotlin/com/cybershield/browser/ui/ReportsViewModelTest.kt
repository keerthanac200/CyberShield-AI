package com.cybershield.browser.ui

import com.cybershield.browser.data.AnalysisType
import com.cybershield.browser.data.ReportDeleteResult
import com.cybershield.browser.data.ReportDetail
import com.cybershield.browser.data.ReportListPage
import com.cybershield.browser.data.ReportSummary
import com.cybershield.browser.data.ReportSummaryItem
import com.cybershield.browser.data.ReportsApi
import com.cybershield.browser.data.ReportsOutcome
import com.cybershield.browser.data.ReportsRepository
import com.cybershield.browser.data.ScanAction
import kotlinx.coroutines.CompletableDeferred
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
class ReportsViewModelTest {

    private val testDispatcher = StandardTestDispatcher()

    @Before
    fun setUp() {
        Dispatchers.setMain(testDispatcher)
    }

    @After
    fun tearDown() {
        Dispatchers.resetMain()
    }

    private class FakeReportsApi : ReportsApi {
        var listHandler: (AnalysisType?, String?, Int, Int) -> ReportsOutcome<ReportListPage> =
            { _, _, page, _ -> ReportsOutcome.Success(ReportListPage(emptyList(), 0, page, 20, 0)) }
        var summaryHandler: (AnalysisType?) -> ReportsOutcome<ReportSummary> =
            { ReportsOutcome.Success(ReportSummary(0, emptyMap(), emptyMap())) }
        var detailHandler: (String) -> ReportsOutcome<ReportDetail> =
            { id -> ReportsOutcome.NotFound("Not found: $id") }
        var deleteHandler: (String) -> ReportsOutcome<ReportDeleteResult> =
            { id -> ReportsOutcome.Success(ReportDeleteResult(true, id)) }

        var lastTypeFilter: AnalysisType? = null
        var lastRiskFilter: String? = null
        var deleteCalls = 0

        override suspend fun listReports(
            analysisType: AnalysisType?,
            riskLevel: String?,
            page: Int,
            pageSize: Int,
        ): ReportsOutcome<ReportListPage> {
            lastTypeFilter = analysisType
            lastRiskFilter = riskLevel
            return listHandler(analysisType, riskLevel, page, pageSize)
        }

        override suspend fun getSummary(analysisType: AnalysisType?): ReportsOutcome<ReportSummary> {
            return summaryHandler(analysisType)
        }

        override suspend fun getReportDetail(reportId: String): ReportsOutcome<ReportDetail> {
            return detailHandler(reportId)
        }

        override suspend fun deleteReport(reportId: String): ReportsOutcome<ReportDeleteResult> {
            deleteCalls++
            return deleteHandler(reportId)
        }
    }

    @Test
    fun loadSuccess_populatesItemsAndSummary() = runTest(testDispatcher) {
        val api = FakeReportsApi().apply {
            val item = sampleItem("r1", AnalysisType.URL, "low", 0)
            listHandler = { _, _, _, _ -> ReportsOutcome.Success(ReportListPage(listOf(item), 1, 1, 20, 1)) }
            summaryHandler = {
                ReportsOutcome.Success(
                    ReportSummary(
                        totalReports = 1,
                        byType = mapOf("url" to 1),
                        byRiskLevel = mapOf("low" to 1),
                    ),
                )
            }
        }
        val vm = ReportsViewModel(ReportsRepository(api))
        vm.loadInitialOrRefresh()
        advanceUntilIdle()

        val state = vm.uiState.value
        assertFalse(state.isLoading)
        assertFalse(state.isOffline)
        assertNull(state.errorMessage)
        assertEquals(1, state.items.size)
        assertEquals(1, state.summary?.totalReports)
    }

    @Test
    fun offlineAndServiceUnavailable_exposeClearStatesAndAllowRetry() = runTest(testDispatcher) {
        var attempt = 0
        val api = FakeReportsApi().apply {
            listHandler = { _, _, _, _ ->
                attempt++
                when (attempt) {
                    1 -> ReportsOutcome.Offline("You appear to be offline.")
                    2 -> ReportsOutcome.ServiceUnavailable("Storage unavailable.")
                    else -> ReportsOutcome.Success(ReportListPage(listOf(sampleItem("r1")), 1, 1, 20, 1))
                }
            }
        }
        val vm = ReportsViewModel(ReportsRepository(api))

        vm.loadInitialOrRefresh()
        advanceUntilIdle()
        assertTrue(vm.uiState.value.isOffline)
        assertNotNull(vm.uiState.value.errorMessage)

        vm.loadInitialOrRefresh(forceRefresh = true)
        advanceUntilIdle()
        assertFalse(vm.uiState.value.isOffline)
        assertTrue(vm.uiState.value.errorMessage!!.contains("unavailable"))

        vm.loadInitialOrRefresh(forceRefresh = true)
        advanceUntilIdle()
        assertNull(vm.uiState.value.errorMessage)
        assertEquals(1, vm.uiState.value.items.size)
    }

    @Test
    fun filtersAndPagination_passParametersAndDeduplicateItems() = runTest(testDispatcher) {
        val api = FakeReportsApi().apply {
            listHandler = { type, risk, page, _ ->
                when (page) {
                    1 -> ReportsOutcome.Success(
                        ReportListPage(
                            items = listOf(sampleItem("a"), sampleItem("b")),
                            total = 3,
                            page = 1,
                            pageSize = 2,
                            totalPages = 2,
                        ),
                    )
                    else -> ReportsOutcome.Success(
                        ReportListPage(
                            items = listOf(sampleItem("b"), sampleItem("c")),
                            total = 3,
                            page = 2,
                            pageSize = 2,
                            totalPages = 2,
                        ),
                    )
                }
            }
        }
        val vm = ReportsViewModel(ReportsRepository(api))

        vm.selectTypeFilter(AnalysisType.URL)
        advanceUntilIdle()
        assertEquals(AnalysisType.URL, api.lastTypeFilter)

        vm.selectRiskFilter("HIGH")
        advanceUntilIdle()
        assertEquals("high", api.lastRiskFilter)
        assertTrue(vm.uiState.value.canLoadMore)

        vm.loadNextPage()
        advanceUntilIdle()
        assertEquals(listOf("a", "b", "c"), vm.uiState.value.items.map { it.id })
        assertFalse(vm.uiState.value.canLoadMore)

        vm.clearFilters()
        advanceUntilIdle()
        assertNull(api.lastTypeFilter)
        assertNull(api.lastRiskFilter)
    }

    @Test
    fun deleteRequiresConfirmation_cancelKeepsReportAndConfirmDeletesAndRefreshesSummary() =
        runTest(testDispatcher) {
            var remaining = 1
            val api = FakeReportsApi().apply {
                listHandler = { _, _, _, _ ->
                    ReportsOutcome.Success(ReportListPage(listOf(sampleItem("r-del")), 1, 1, 20, 1))
                }
                detailHandler = { id ->
                    ReportsOutcome.Success(sampleDetail(id))
                }
                summaryHandler = {
                    ReportsOutcome.Success(ReportSummary(remaining, mapOf("url" to remaining), mapOf("low" to remaining)))
                }
                deleteHandler = { id ->
                    remaining = 0
                    ReportsOutcome.Success(ReportDeleteResult(true, id))
                }
            }

            val vm = ReportsViewModel(ReportsRepository(api))
            vm.loadInitialOrRefresh()
            advanceUntilIdle()
            vm.openReportDetail("r-del")
            advanceUntilIdle()
            assertNotNull(vm.uiState.value.selectedDetail)

            // Request delete then cancel — backend DELETE must NOT be called.
            vm.requestDelete("r-del")
            assertEquals("r-del", vm.uiState.value.pendingDeleteReportId)
            vm.cancelDelete()
            advanceUntilIdle()
            assertEquals(0, api.deleteCalls)
            assertEquals(1, vm.uiState.value.items.size)

            // Confirm delete — removes report, closes detail, refreshes summary.
            vm.requestDelete("r-del")
            vm.confirmDelete()
            advanceUntilIdle()
            assertEquals(1, api.deleteCalls)
            assertTrue(vm.uiState.value.items.isEmpty())
            assertNull(vm.uiState.value.selectedReportId)
            assertNull(vm.uiState.value.selectedDetail)
            assertEquals(0, vm.uiState.value.summary?.totalReports)
            assertEquals("Record deleted.", vm.uiState.value.statusMessage)
        }

    @Test
    fun detailNotFound_displaysErrorState() = runTest(testDispatcher) {
        val api = FakeReportsApi()
        val vm = ReportsViewModel(ReportsRepository(api))
        vm.openReportDetail("missing-id")
        advanceUntilIdle()

        assertFalse(vm.uiState.value.isLoadingDetail)
        assertNull(vm.uiState.value.selectedDetail)
        assertNotNull(vm.uiState.value.detailError)
    }

    @Test
    fun loadDashboard_usesFullHistorySummaryOver500ReportsAndFetchesOnlyRecent5() =
        runTest(testDispatcher) {
            val requestedPageSizes = mutableListOf<Int>()
            val api = FakeReportsApi().apply {
                val recent = listOf(
                    sampleItemWithAction("newest", ScanAction.BLOCK, "critical", 98),
                    sampleItemWithAction("second", ScanAction.WARN, "medium", 40),
                    sampleItemWithAction("third", ScanAction.ALLOW, "low", 5),
                )
                summaryHandler = {
                    ReportsOutcome.Success(
                        ReportSummary(
                            totalReports = 1250,
                            byType = mapOf("url" to 1250),
                            byRiskLevel = mapOf("low" to 800, "medium" to 250, "high" to 120, "critical" to 80),
                            averageRiskScore = 41.3,
                        ),
                    )
                }
                listHandler = { _, _, _, pageSize ->
                    requestedPageSizes.add(pageSize)
                    ReportsOutcome.Success(ReportListPage(recent, 1250, 1, pageSize, 250))
                }
            }
            val vm = ReportsViewModel(ReportsRepository(api))
            vm.loadDashboard()
            advanceUntilIdle()

            // Must fetch ONLY the 5 recent records (never 500 records).
            assertEquals(listOf(ReportsViewModel.MAX_RECENT_ACTIVITY), requestedPageSizes)
            val stats = vm.uiState.value.dashboardStats
            assertNotNull(stats)
            assertEquals(1250, stats!!.websitesScanned)
            assertEquals(800, stats.lowRiskCount)
            assertEquals(250, stats.mediumRiskCount)
            assertEquals(200, stats.highCriticalRiskCount)
            assertEquals(41.3, stats.averageRiskScore!!, 0.001)
            assertEquals(listOf("newest", "second", "third"), vm.uiState.value.recentActivity.map { it.id })
            assertNull(vm.uiState.value.dashboardError)
        }

    @Test
    fun loadDashboard_handlesEmptyHistoryAndNullAverageRiskScore() = runTest(testDispatcher) {
        val api = FakeReportsApi().apply {
            summaryHandler = {
                ReportsOutcome.Success(
                    ReportSummary(
                        totalReports = 0,
                        byType = emptyMap(),
                        byRiskLevel = emptyMap(),
                        averageRiskScore = null,
                    ),
                )
            }
            listHandler = { _, _, _, pageSize ->
                ReportsOutcome.Success(ReportListPage(emptyList(), 0, 1, pageSize, 0))
            }
        }
        val vm = ReportsViewModel(ReportsRepository(api))
        vm.loadDashboard()
        advanceUntilIdle()

        val stats = vm.uiState.value.dashboardStats
        assertNotNull(stats)
        assertEquals(0, stats!!.websitesScanned)
        assertEquals(0, stats.lowRiskCount)
        assertEquals(0, stats.mediumRiskCount)
        assertEquals(0, stats.highCriticalRiskCount)
        assertNull(stats.averageRiskScore)
        assertTrue(vm.uiState.value.recentActivity.isEmpty())
    }

    @Test
    fun loadDashboard_olderConcurrentRequestCannotOverwriteNewerResult() = runTest(testDispatcher) {
        val firstGate = CompletableDeferred<Unit>()
        // Use a suspending wrapper so request 1 completes AFTER request 2.
        val repo = ReportsRepository(
            object : ReportsApi {
                private var callCount = 0
                override suspend fun listReports(
                    analysisType: AnalysisType?,
                    riskLevel: String?,
                    page: Int,
                    pageSize: Int,
                ): ReportsOutcome<ReportListPage> = ReportsOutcome.Success(
                    ReportListPage(emptyList(), 0, 1, pageSize, 0),
                )

                override suspend fun getSummary(analysisType: AnalysisType?): ReportsOutcome<ReportSummary> {
                    val mine = ++callCount
                    if (mine == 1) {
                        firstGate.await()
                        return ReportsOutcome.Success(
                            ReportSummary(10, mapOf("url" to 10), mapOf("low" to 10), 5.0),
                        )
                    }
                    return ReportsOutcome.Success(
                        ReportSummary(42, mapOf("url" to 42), mapOf("high" to 12, "low" to 30), 28.4),
                    )
                }

                override suspend fun getReportDetail(reportId: String): ReportsOutcome<ReportDetail> =
                    ReportsOutcome.NotFound("n/a")

                override suspend fun deleteReport(reportId: String): ReportsOutcome<ReportDeleteResult> =
                    ReportsOutcome.Success(ReportDeleteResult(true, reportId))
            },
        )
        val vm = ReportsViewModel(repo)
        vm.loadDashboard()
        testDispatcher.scheduler.runCurrent()
        vm.loadDashboard(forceRefresh = true)
        advanceUntilIdle()
        firstGate.complete(Unit)
        advanceUntilIdle()

        val stats = vm.uiState.value.dashboardStats
        assertNotNull(stats)
        assertEquals(42, stats!!.websitesScanned)
        assertEquals(30, stats.lowRiskCount)
        assertEquals(12, stats.highCriticalRiskCount)
        assertEquals(28.4, stats.averageRiskScore!!, 0.001)
    }

    @Test
    fun loadDashboard_offlineNeverLooksLikeZeroReports() = runTest(testDispatcher) {
        val api = FakeReportsApi().apply {
            summaryHandler = { ReportsOutcome.Offline("Offline") }
            listHandler = { _, _, _, _ -> ReportsOutcome.Offline("Offline") }
        }
        val vm = ReportsViewModel(ReportsRepository(api))
        vm.loadDashboard()
        advanceUntilIdle()

        assertTrue(vm.uiState.value.dashboardOffline)
        assertNotNull(vm.uiState.value.dashboardError)
        assertNull(vm.uiState.value.dashboardStats)
    }

    private fun sampleItemWithAction(
        id: String,
        action: ScanAction,
        riskLevel: String,
        score: Int,
    ) = ReportSummaryItem(
        id = id,
        analysisType = AnalysisType.URL,
        createdAt = "2026-12-29T16:40:00Z",
        riskLevel = riskLevel,
        riskScore = score,
        urlAction = action,
        targetSummary = "https://example.com/$id",
        detectedLanguage = null,
        analysisProvider = "rule_based",
        isFallback = false,
    )

    private fun sampleItem(
        id: String,
        type: AnalysisType = AnalysisType.URL,
        riskLevel: String = "low",
        score: Int = 0,
    ) = ReportSummaryItem(
        id = id,
        analysisType = type,
        createdAt = "2026-12-29T16:40:00Z",
        riskLevel = riskLevel,
        riskScore = score,
        urlAction = if (type == AnalysisType.URL) ScanAction.ALLOW else null,
        targetSummary = "https://example.com/$id",
        detectedLanguage = null,
        analysisProvider = "rule_based",
        isFallback = false,
    )

    private fun sampleDetail(id: String) = ReportDetail(
        id = id,
        analysisType = AnalysisType.URL,
        createdAt = "2026-12-29T16:40:00Z",
        riskLevel = "low",
        riskScore = 0,
        urlAction = ScanAction.ALLOW,
        targetSummary = "https://example.com/$id",
        normalizedHost = "example.com",
        scheme = "https",
        hasQueryParams = false,
        filename = null,
        contentType = null,
        fileSizeBytes = null,
        detectedLanguage = null,
        isRomanized = false,
        detectedLanguages = emptyList(),
        explanation = "No suspicious indicators.",
        suspiciousIndicators = emptyList(),
        confirmedThreats = emptyList(),
        suspiciousCharacteristics = emptyList(),
        informationalObservations = emptyList(),
        recommendedActions = emptyList(),
        analysisProvider = "rule_based",
        isFallback = false,
        disclaimer = "Probabilistic result.",
    )
}
