package com.cybershield.browser.ui

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.cybershield.browser.data.AnalysisType
import com.cybershield.browser.data.ReportDetail
import com.cybershield.browser.data.ReportSummary
import com.cybershield.browser.data.ReportSummaryItem
import com.cybershield.browser.data.ReportsOutcome
import com.cybershield.browser.data.ReportsRepository
import com.cybershield.browser.data.ScanAction
import kotlinx.coroutines.Job
import kotlinx.coroutines.async
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/**
 * Live URL security dashboard statistics sourced strictly from the backend's
 * full-history `GET /api/v1/reports/summary` endpoint (zero hardcoded or demo numbers).
 */
data class DashboardStats(
    val websitesScanned: Int,
    val lowRiskCount: Int,
    val mediumRiskCount: Int,
    val highCriticalRiskCount: Int,
    val averageRiskScore: Double? = null,
    val byType: Map<String, Int> = emptyMap(),
    val byRiskLevel: Map<String, Int> = emptyMap(),
)

/**
 * Immutable UI state for both the Home Dashboard and Browsing History screens.
 */
data class ReportsUiState(
    val isLoading: Boolean = false,
    val isRefreshing: Boolean = false,
    val isLoadingMore: Boolean = false,
    val items: List<ReportSummaryItem> = emptyList(),
    val summary: ReportSummary? = null,
    val totalCount: Int = 0,
    val currentPage: Int = 1,
    val totalPages: Int = 0,
    val selectedTypeFilter: AnalysisType? = null,
    val selectedRiskFilter: String? = null,
    val isOffline: Boolean = false,
    val errorMessage: String? = null,
    val selectedReportId: String? = null,
    val selectedDetail: ReportDetail? = null,
    val isLoadingDetail: Boolean = false,
    val detailOffline: Boolean = false,
    val detailError: String? = null,
    val pendingDeleteReportId: String? = null,
    val isDeleting: Boolean = false,
    val pendingBulkDelete: Boolean = false,
    val isBulkDeleting: Boolean = false,
    val privacyStatusMessage: String? = null,
    val isPrivacyStatusError: Boolean = false,
    val statusMessage: String? = null,
    val isStatusError: Boolean = false,
    // Home dashboard state (strictly real backend URL records)
    val isDashboardLoading: Boolean = false,
    val dashboardStats: DashboardStats? = null,
    val recentActivity: List<ReportSummaryItem> = emptyList(),
    val dashboardOffline: Boolean = false,
    val dashboardError: String? = null,
) {
    val canLoadMore: Boolean
        get() = !isLoading && !isRefreshing && !isLoadingMore && currentPage < totalPages

    val hasActiveFilters: Boolean
        get() = selectedTypeFilter != null || selectedRiskFilter != null
}

/**
 * Manages client-scoped saved analysis reports ("Browsing History") and the
 * live Home Dashboard statistics & recent activity.
 */
class ReportsViewModel(
    private val repository: ReportsRepository,
) : ViewModel() {

    private val _uiState = MutableStateFlow(ReportsUiState())
    val uiState: StateFlow<ReportsUiState> = _uiState.asStateFlow()

    private var listJob: Job? = null
    private var detailJob: Job? = null
    private var dashboardJob: Job? = null
    private var dashboardRequestId: Long = 0L

    /**
     * Fetches authoritative full-history URL statistics from `GET /api/v1/reports/summary`
     * and only the latest [MAX_RECENT_ACTIVITY] records for Recent Security Activity.
     * Uses a monotonic request ID so an older response can never overwrite a newer one.
     */
    fun loadDashboard(forceRefresh: Boolean = false) {
        if (!forceRefresh && _uiState.value.isDashboardLoading) return
        val requestId = ++dashboardRequestId
        dashboardJob?.cancel()
        _uiState.update {
            it.copy(
                isDashboardLoading = true,
                dashboardOffline = false,
                dashboardError = null,
            )
        }

        dashboardJob = viewModelScope.launch {
            val summaryDeferred = async {
                repository.fetchSummary(analysisType = AnalysisType.URL)
            }
            val recentDeferred = async {
                repository.fetchReports(
                    analysisType = AnalysisType.URL,
                    riskLevel = null,
                    page = 1,
                    pageSize = MAX_RECENT_ACTIVITY,
                )
            }

            val summaryOutcome = summaryDeferred.await()
            val recentOutcome = recentDeferred.await()

            // Discard stale responses if a newer refresh was started.
            if (requestId != dashboardRequestId) return@launch

            if (summaryOutcome !is ReportsOutcome.Success) {
                val (isOff, errMsg) = extractFailure(summaryOutcome)
                _uiState.update {
                    it.copy(
                        isDashboardLoading = false,
                        dashboardOffline = isOff,
                        dashboardError = errMsg,
                    )
                }
                return@launch
            }

            val summary = summaryOutcome.data
            val stats = DashboardStats(
                websitesScanned = summary.totalReports,
                lowRiskCount = summary.byRiskLevel["low"] ?: 0,
                mediumRiskCount = summary.byRiskLevel["medium"] ?: 0,
                highCriticalRiskCount = (summary.byRiskLevel["high"] ?: 0) +
                    (summary.byRiskLevel["critical"] ?: 0),
                averageRiskScore = summary.averageRiskScore,
                byType = summary.byType,
                byRiskLevel = summary.byRiskLevel,
            )

            val recentItems = if (recentOutcome is ReportsOutcome.Success) {
                recentOutcome.data.items.take(MAX_RECENT_ACTIVITY)
            } else {
                _uiState.value.recentActivity
            }

            _uiState.update {
                it.copy(
                    isDashboardLoading = false,
                    dashboardStats = stats,
                    recentActivity = recentItems,
                    dashboardOffline = false,
                    dashboardError = if (recentOutcome is ReportsOutcome.Success) {
                        null
                    } else {
                        extractFailure(recentOutcome).second
                    },
                )
            }
        }
    }

    private fun extractFailure(outcome: ReportsOutcome<*>): Pair<Boolean, String> = when (outcome) {
        is ReportsOutcome.Offline -> true to outcome.message
        is ReportsOutcome.Timeout -> false to outcome.message
        is ReportsOutcome.NotFound -> false to outcome.message
        is ReportsOutcome.ServiceUnavailable -> false to outcome.message
        is ReportsOutcome.Error -> false to outcome.message
        is ReportsOutcome.Success -> false to ""
    }

    fun loadInitialOrRefresh(forceRefresh: Boolean = false) {
        val state = _uiState.value
        val showFullSpinner = state.items.isEmpty() && !forceRefresh
        fetchListAndSummary(isRefresh = !showFullSpinner)
    }

    fun selectTypeFilter(type: AnalysisType?) {
        if (_uiState.value.selectedTypeFilter == type) return
        _uiState.update {
            it.copy(
                selectedTypeFilter = type,
                statusMessage = null,
                isStatusError = false,
            )
        }
        fetchListAndSummary(isRefresh = false)
    }

    fun selectRiskFilter(riskLevel: String?) {
        val normalized = riskLevel?.trim()?.lowercase()?.takeIf(String::isNotEmpty)
        if (_uiState.value.selectedRiskFilter == normalized) return
        _uiState.update {
            it.copy(
                selectedRiskFilter = normalized,
                statusMessage = null,
                isStatusError = false,
            )
        }
        fetchListAndSummary(isRefresh = false)
    }

    fun clearFilters() {
        if (!_uiState.value.hasActiveFilters) return
        _uiState.update {
            it.copy(
                selectedTypeFilter = null,
                selectedRiskFilter = null,
                statusMessage = null,
                isStatusError = false,
            )
        }
        fetchListAndSummary(isRefresh = false)
    }

    fun loadNextPage() {
        val state = _uiState.value
        if (!state.canLoadMore) return
        val nextPage = state.currentPage + 1
        _uiState.update { it.copy(isLoadingMore = true, errorMessage = null, isOffline = false) }
        viewModelScope.launch {
            when (
                val outcome = repository.fetchReports(
                    analysisType = state.selectedTypeFilter,
                    riskLevel = state.selectedRiskFilter,
                    page = nextPage,
                    pageSize = ReportsRepository.DEFAULT_PAGE_SIZE,
                )
            ) {
                is ReportsOutcome.Success -> {
                    val page = outcome.data
                    _uiState.update { current ->
                        val existingIds = current.items.mapTo(HashSet()) { it.id }
                        val merged = current.items + page.items.filterNot { it.id in existingIds }
                        current.copy(
                            isLoadingMore = false,
                            items = merged,
                            totalCount = page.total,
                            currentPage = page.page,
                            totalPages = page.totalPages,
                        )
                    }
                }

                is ReportsOutcome.Offline -> _uiState.update {
                    it.copy(isLoadingMore = false, statusMessage = outcome.message, isStatusError = true)
                }

                is ReportsOutcome.Timeout -> _uiState.update {
                    it.copy(isLoadingMore = false, statusMessage = outcome.message, isStatusError = true)
                }

                is ReportsOutcome.NotFound -> _uiState.update {
                    it.copy(isLoadingMore = false, statusMessage = outcome.message, isStatusError = true)
                }

                is ReportsOutcome.ServiceUnavailable -> _uiState.update {
                    it.copy(isLoadingMore = false, statusMessage = outcome.message, isStatusError = true)
                }

                is ReportsOutcome.Error -> _uiState.update {
                    it.copy(isLoadingMore = false, statusMessage = outcome.message, isStatusError = true)
                }
            }
        }
    }

    fun openReportDetail(reportId: String) {
        detailJob?.cancel()
        _uiState.update {
            it.copy(
                selectedReportId = reportId,
                selectedDetail = null,
                isLoadingDetail = true,
                detailOffline = false,
                detailError = null,
                pendingDeleteReportId = null,
                statusMessage = null,
                isStatusError = false,
            )
        }
        detailJob = viewModelScope.launch {
            when (val outcome = repository.fetchDetail(reportId)) {
                is ReportsOutcome.Success -> _uiState.update {
                    it.copy(
                        selectedDetail = outcome.data,
                        isLoadingDetail = false,
                        detailOffline = false,
                        detailError = null,
                    )
                }

                is ReportsOutcome.Offline -> _uiState.update {
                    it.copy(isLoadingDetail = false, detailOffline = true, detailError = outcome.message)
                }

                is ReportsOutcome.Timeout -> _uiState.update {
                    it.copy(isLoadingDetail = false, detailOffline = false, detailError = outcome.message)
                }

                is ReportsOutcome.NotFound -> _uiState.update {
                    it.copy(isLoadingDetail = false, detailOffline = false, detailError = outcome.message)
                }

                is ReportsOutcome.ServiceUnavailable -> _uiState.update {
                    it.copy(isLoadingDetail = false, detailOffline = false, detailError = outcome.message)
                }

                is ReportsOutcome.Error -> _uiState.update {
                    it.copy(isLoadingDetail = false, detailOffline = false, detailError = outcome.message)
                }
            }
        }
    }

    fun retrySelectedDetail() {
        val id = _uiState.value.selectedReportId ?: return
        openReportDetail(id)
    }

    fun closeReportDetail() {
        detailJob?.cancel()
        _uiState.update {
            it.copy(
                selectedReportId = null,
                selectedDetail = null,
                isLoadingDetail = false,
                detailOffline = false,
                detailError = null,
                pendingDeleteReportId = null,
            )
        }
    }

    fun requestDelete(reportId: String) {
        _uiState.update { it.copy(pendingDeleteReportId = reportId) }
    }

    fun cancelDelete() {
        if (_uiState.value.isDeleting) return
        _uiState.update { it.copy(pendingDeleteReportId = null) }
    }

    fun confirmDelete() {
        val reportId = _uiState.value.pendingDeleteReportId ?: return
        if (_uiState.value.isDeleting) return
        _uiState.update { it.copy(isDeleting = true, statusMessage = null, isStatusError = false) }
        viewModelScope.launch {
            when (val outcome = repository.deleteReport(reportId)) {
                is ReportsOutcome.Success -> {
                    val deletedId = outcome.data.deletedId
                    _uiState.update { current ->
                        val updatedItems = current.items.filterNot { it.id == deletedId }
                        val closingDetail = current.selectedReportId == deletedId
                        current.copy(
                            items = updatedItems,
                            recentActivity = current.recentActivity.filterNot { it.id == deletedId },
                            totalCount = (current.totalCount - 1).coerceAtLeast(0),
                            pendingDeleteReportId = null,
                            isDeleting = false,
                            selectedReportId = if (closingDetail) null else current.selectedReportId,
                            selectedDetail = if (closingDetail) null else current.selectedDetail,
                            detailError = if (closingDetail) null else current.detailError,
                            detailOffline = if (closingDetail) false else current.detailOffline,
                            statusMessage = "Record deleted.",
                            isStatusError = false,
                        )
                    }
                    refreshSummaryQuietly()
                    loadDashboard(forceRefresh = true)
                }

                is ReportsOutcome.NotFound -> {
                    _uiState.update { current ->
                        val closingDetail = current.selectedReportId == reportId
                        current.copy(
                            items = current.items.filterNot { it.id == reportId },
                            recentActivity = current.recentActivity.filterNot { it.id == reportId },
                            pendingDeleteReportId = null,
                            isDeleting = false,
                            selectedReportId = if (closingDetail) null else current.selectedReportId,
                            selectedDetail = if (closingDetail) null else current.selectedDetail,
                            statusMessage = "This record was already deleted.",
                            isStatusError = false,
                        )
                    }
                    refreshSummaryQuietly()
                    loadDashboard(forceRefresh = true)
                }

                is ReportsOutcome.Offline -> _uiState.update {
                    it.copy(pendingDeleteReportId = null, isDeleting = false, statusMessage = outcome.message, isStatusError = true)
                }

                is ReportsOutcome.Timeout -> _uiState.update {
                    it.copy(pendingDeleteReportId = null, isDeleting = false, statusMessage = outcome.message, isStatusError = true)
                }

                is ReportsOutcome.ServiceUnavailable -> _uiState.update {
                    it.copy(pendingDeleteReportId = null, isDeleting = false, statusMessage = outcome.message, isStatusError = true)
                }

                is ReportsOutcome.Error -> _uiState.update {
                    it.copy(pendingDeleteReportId = null, isDeleting = false, statusMessage = outcome.message, isStatusError = true)
                }
            }
        }
    }

    fun dismissStatusMessage() {
        _uiState.update { it.copy(statusMessage = null, isStatusError = false) }
    }

    fun requestBulkDelete() {
        if (_uiState.value.isBulkDeleting) return
        _uiState.update { it.copy(pendingBulkDelete = true) }
    }

    fun cancelBulkDelete() {
        if (_uiState.value.isBulkDeleting) return
        _uiState.update { it.copy(pendingBulkDelete = false) }
    }

    fun dismissPrivacyStatusMessage() {
        _uiState.update { it.copy(privacyStatusMessage = null, isPrivacyStatusError = false) }
    }

    fun notifyLocalDataCleared() {
        _uiState.update {
            it.copy(
                privacyStatusMessage = "Local WebView cookies, cache, storage, and history cleared.",
                isPrivacyStatusError = false,
            )
        }
    }

    fun notifyLocalDataClearFailed(message: String) {
        _uiState.update {
            it.copy(
                privacyStatusMessage = message.ifBlank { "Unable to clear local browsing data." },
                isPrivacyStatusError = true,
            )
        }
    }

    fun notifySessionLoggedOut(remoteRevoked: Boolean) {
        _uiState.update { current ->
            val msg = if (remoteRevoked) {
                "Session signed out and revoked. A new anonymous session will start on the next scan."
            } else {
                "Local session credentials cleared, but server revocation could not be confirmed (check connection)."
            }
            current.copy(
                items = emptyList(),
                recentActivity = emptyList(),
                totalCount = 0,
                currentPage = 1,
                totalPages = 0,
                selectedReportId = null,
                selectedDetail = null,
                detailError = null,
                detailOffline = false,
                summary = null,
                dashboardStats = null,
                privacyStatusMessage = msg,
                isPrivacyStatusError = !remoteRevoked,
            )
        }
    }

    fun notifySessionLogoutFailed(message: String) {
        _uiState.update {
            it.copy(
                privacyStatusMessage = message.ifBlank { "Unable to reset installation session." },
                isPrivacyStatusError = true,
            )
        }
    }

    fun confirmBulkDelete() {
        if (_uiState.value.isBulkDeleting) return
        _uiState.update {
            it.copy(
                isBulkDeleting = true,
                privacyStatusMessage = null,
                isPrivacyStatusError = false,
            )
        }
        viewModelScope.launch {
            when (val outcome = repository.deleteAllReports()) {
                is ReportsOutcome.Success -> {
                    val count = outcome.data.deletedCount
                    val message = if (count == 1) {
                        "Deleted 1 saved record."
                    } else {
                        "Deleted $count saved records."
                    }
                    _uiState.update { current ->
                        current.copy(
                            pendingBulkDelete = false,
                            isBulkDeleting = false,
                            items = emptyList(),
                            recentActivity = emptyList(),
                            totalCount = 0,
                            currentPage = 1,
                            totalPages = 0,
                            selectedReportId = null,
                            selectedDetail = null,
                            detailError = null,
                            detailOffline = false,
                            summary = null,
                            dashboardStats = DashboardStats(
                                websitesScanned = 0,
                                lowRiskCount = 0,
                                mediumRiskCount = 0,
                                highCriticalRiskCount = 0,
                                averageRiskScore = null,
                            ),
                            privacyStatusMessage = message,
                            isPrivacyStatusError = false,
                            statusMessage = message,
                            isStatusError = false,
                        )
                    }
                    refreshSummaryQuietly()
                    loadDashboard(forceRefresh = true)
                }

                is ReportsOutcome.Offline -> _uiState.update {
                    it.copy(
                        pendingBulkDelete = false,
                        isBulkDeleting = false,
                        privacyStatusMessage = outcome.message,
                        isPrivacyStatusError = true,
                    )
                }

                is ReportsOutcome.Timeout -> _uiState.update {
                    it.copy(
                        pendingBulkDelete = false,
                        isBulkDeleting = false,
                        privacyStatusMessage = outcome.message,
                        isPrivacyStatusError = true,
                    )
                }

                is ReportsOutcome.NotFound -> _uiState.update {
                    it.copy(
                        pendingBulkDelete = false,
                        isBulkDeleting = false,
                        privacyStatusMessage = outcome.message,
                        isPrivacyStatusError = true,
                    )
                }

                is ReportsOutcome.ServiceUnavailable -> _uiState.update {
                    it.copy(
                        pendingBulkDelete = false,
                        isBulkDeleting = false,
                        privacyStatusMessage = outcome.message,
                        isPrivacyStatusError = true,
                    )
                }

                is ReportsOutcome.Error -> _uiState.update {
                    it.copy(
                        pendingBulkDelete = false,
                        isBulkDeleting = false,
                        privacyStatusMessage = outcome.message,
                        isPrivacyStatusError = true,
                    )
                }
            }
        }
    }

    private fun fetchListAndSummary(isRefresh: Boolean) {
        listJob?.cancel()
        val typeFilter = _uiState.value.selectedTypeFilter
        val riskFilter = _uiState.value.selectedRiskFilter

        _uiState.update {
            it.copy(
                isLoading = !isRefresh,
                isRefreshing = isRefresh,
                isLoadingMore = false,
                isOffline = false,
                errorMessage = null,
            )
        }

        listJob = viewModelScope.launch {
            val listDeferred = async {
                repository.fetchReports(
                    analysisType = typeFilter,
                    riskLevel = riskFilter,
                    page = 1,
                    pageSize = ReportsRepository.DEFAULT_PAGE_SIZE,
                )
            }
            val summaryDeferred = async {
                repository.fetchSummary(analysisType = null)
            }

            val listOutcome = listDeferred.await()
            val summaryOutcome = summaryDeferred.await()

            _uiState.update { current ->
                val updatedSummary = if (summaryOutcome is ReportsOutcome.Success) {
                    summaryOutcome.data
                } else {
                    current.summary
                }
                when (listOutcome) {
                    is ReportsOutcome.Success -> current.copy(
                        isLoading = false,
                        isRefreshing = false,
                        items = listOutcome.data.items,
                        summary = updatedSummary,
                        totalCount = listOutcome.data.total,
                        currentPage = listOutcome.data.page,
                        totalPages = listOutcome.data.totalPages,
                        isOffline = false,
                        errorMessage = null,
                    )

                    is ReportsOutcome.Offline -> current.copy(
                        isLoading = false,
                        isRefreshing = false,
                        summary = updatedSummary,
                        isOffline = true,
                        errorMessage = listOutcome.message,
                    )

                    is ReportsOutcome.Timeout -> current.copy(
                        isLoading = false,
                        isRefreshing = false,
                        summary = updatedSummary,
                        isOffline = false,
                        errorMessage = listOutcome.message,
                    )

                    is ReportsOutcome.NotFound -> current.copy(
                        isLoading = false,
                        isRefreshing = false,
                        summary = updatedSummary,
                        isOffline = false,
                        errorMessage = listOutcome.message,
                    )

                    is ReportsOutcome.ServiceUnavailable -> current.copy(
                        isLoading = false,
                        isRefreshing = false,
                        summary = updatedSummary,
                        isOffline = false,
                        errorMessage = listOutcome.message,
                    )

                    is ReportsOutcome.Error -> current.copy(
                        isLoading = false,
                        isRefreshing = false,
                        summary = updatedSummary,
                        isOffline = false,
                        errorMessage = listOutcome.message,
                    )
                }
            }
        }
    }

    private suspend fun refreshSummaryQuietly() {
        val summaryOutcome = repository.fetchSummary(analysisType = null)
        if (summaryOutcome is ReportsOutcome.Success) {
            _uiState.update { it.copy(summary = summaryOutcome.data) }
        }
    }

    companion object {
        const val MAX_RECENT_ACTIVITY = 5
    }
}
