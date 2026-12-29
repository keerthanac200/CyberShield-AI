package com.cybershield.browser.data

/**
 * Thin repository facade over [ReportsApi] for easy unit testing and future expansion.
 */
class ReportsRepository(
    private val api: ReportsApi,
) {
    suspend fun fetchReports(
        analysisType: AnalysisType? = null,
        riskLevel: String? = null,
        page: Int = 1,
        pageSize: Int = DEFAULT_PAGE_SIZE,
    ): ReportsOutcome<ReportListPage> = api.listReports(
        analysisType = analysisType,
        riskLevel = riskLevel,
        page = page,
        pageSize = pageSize,
    )

    suspend fun fetchSummary(
        analysisType: AnalysisType? = null,
    ): ReportsOutcome<ReportSummary> = api.getSummary(analysisType = analysisType)

    suspend fun fetchDetail(
        reportId: String,
    ): ReportsOutcome<ReportDetail> = api.getReportDetail(reportId = reportId)

    suspend fun deleteReport(
        reportId: String,
    ): ReportsOutcome<ReportDeleteResult> = api.deleteReport(reportId = reportId)

    suspend fun deleteAllReports(): ReportsOutcome<ReportBulkDeleteResult> =
        api.deleteAllReports()

    companion object {
        const val DEFAULT_PAGE_SIZE = 20
    }
}
