package com.cybershield.browser.ui

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.cybershield.browser.data.AnalysisType
import com.cybershield.browser.data.ReportDetail
import com.cybershield.browser.data.ReportSummary
import com.cybershield.browser.data.ReportSummaryItem
import com.cybershield.browser.data.ReportsOutcome
import com.cybershield.browser.data.ReportsRepository
import kotlinx.coroutines.Job
import kotlinx.coroutines.async
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/**
 * Immutable UI state for the client-scoped Security Reports screens.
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
    val statusMessage: String? = null,
    val isStatusError: Boolean = false,
) {
    val canLoadMore: Boolean
        get() = !isLoading && !isRefreshing && !isLoadingMore && currentPage < totalPages

    val hasActiveFilters: Boolean
        get() = selectedTypeFilter != null || selectedRiskFilter != null
}

/**
 * Manages client-scoped saved analysis reports (list, summary, filters,
 * pagination, detail view, and explicit-confirmation deletion).
 */
class ReportsViewModel(
    private val repository: ReportsRepository,
) : ViewModel() {

    private val _uiState = MutableStateFlow(ReportsUiState())
    val uiState: StateFlow<ReportsUiState> = _uiState.asStateFlow()

    private var listJob: Job? = null
    private var detailJob: Job? = null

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
                    it.copy(
                        isLoadingMore = false,
                        statusMessage = outcome.message,
                        isStatusError = true,
                    )
                }

                is ReportsOutcome.Timeout -> _uiState.update {
                    it.copy(
                        isLoadingMore = false,
                        statusMessage = outcome.message,
                        isStatusError = true,
                    )
                }

                is ReportsOutcome.NotFound -> _uiState.update {
                    it.copy(
                        isLoadingMore = false,
                        statusMessage = outcome.message,
                        isStatusError = true,
                    )
                }

                is ReportsOutcome.ServiceUnavailable -> _uiState.update {
                    it.copy(
                        isLoadingMore = false,
                        statusMessage = outcome.message,
                        isStatusError = true,
                    )
                }

                is ReportsOutcome.Error -> _uiState.update {
                    it.copy(
                        isLoadingMore = false,
                        statusMessage = outcome.message,
                        isStatusError = true,
                    )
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
                    it.copy(
                        isLoadingDetail = false,
                        detailOffline = true,
                        detailError = outcome.message,
                    )
                }

                is ReportsOutcome.Timeout -> _uiState.update {
                    it.copy(
                        isLoadingDetail = false,
                        detailOffline = false,
                        detailError = outcome.message,
                    )
                }

                is ReportsOutcome.NotFound -> _uiState.update {
                    it.copy(
                        isLoadingDetail = false,
                        detailOffline = false,
                        detailError = outcome.message,
                    )
                }

                is ReportsOutcome.ServiceUnavailable -> _uiState.update {
                    it.copy(
                        isLoadingDetail = false,
                        detailOffline = false,
                        detailError = outcome.message,
                    )
                }

                is ReportsOutcome.Error -> _uiState.update {
                    it.copy(
                        isLoadingDetail = false,
                        detailOffline = false,
                        detailError = outcome.message,
                    )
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
                            totalCount = (current.totalCount - 1).coerceAtLeast(0),
                            pendingDeleteReportId = null,
                            isDeleting = false,
                            selectedReportId = if (closingDetail) null else current.selectedReportId,
                            selectedDetail = if (closingDetail) null else current.selectedDetail,
                            detailError = if (closingDetail) null else current.detailError,
                            detailOffline = if (closingDetail) false else current.detailOffline,
                            statusMessage = "Report deleted.",
                            isStatusError = false,
                        )
                    }
                    refreshSummaryQuietly()
                }

                is ReportsOutcome.NotFound -> {
                    _uiState.update { current ->
                        val closingDetail = current.selectedReportId == reportId
                        current.copy(
                            items = current.items.filterNot { it.id == reportId },
                            pendingDeleteReportId = null,
                            isDeleting = false,
                            selectedReportId = if (closingDetail) null else current.selectedReportId,
                            selectedDetail = if (closingDetail) null else current.selectedDetail,
                            statusMessage = "This report was already deleted.",
                            isStatusError = false,
                        )
                    }
                    refreshSummaryQuietly()
                }

                is ReportsOutcome.Offline -> _uiState.update {
                    it.copy(
                        pendingDeleteReportId = null,
                        isDeleting = false,
                        statusMessage = outcome.message,
                        isStatusError = true,
                    )
                }

                is ReportsOutcome.Timeout -> _uiState.update {
                    it.copy(
                        pendingDeleteReportId = null,
                        isDeleting = false,
                        statusMessage = outcome.message,
                        isStatusError = true,
                    )
                }

                is ReportsOutcome.ServiceUnavailable -> _uiState.update {
                    it.copy(
                        pendingDeleteReportId = null,
                        isDeleting = false,
                        statusMessage = outcome.message,
                        isStatusError = true,
                    )
                }

                is ReportsOutcome.Error -> _uiState.update {
                    it.copy(
                        pendingDeleteReportId = null,
                        isDeleting = false,
                        statusMessage = outcome.message,
                        isStatusError = true,
                    )
                }
            }
        }
    }

    fun dismissStatusMessage() {
        _uiState.update { it.copy(statusMessage = null, isStatusError = false) }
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
                // Keep dashboard summary global so users always see real totals across types.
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
}
