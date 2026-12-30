package com.cybershield.browser.data

/**
 * Supported persisted analysis report types matching the backend `AnalysisType` enum.
 */
enum class AnalysisType(val apiValue: String, val label: String) {
    URL("url", "URL"),
    MESSAGE("message", "Message"),
    SCREENSHOT("screenshot", "Screenshot");

    companion object {
        fun fromApiValue(raw: String?): AnalysisType? {
            val normalized = raw?.trim()?.lowercase() ?: return null
            return entries.firstOrNull { it.apiValue == normalized }
        }
    }
}

/**
 * Compact saved-report item returned by `GET /api/v1/reports`.
 */
data class ReportSummaryItem(
    val id: String,
    val analysisType: AnalysisType,
    val createdAt: String,
    val riskLevel: String?,
    val riskScore: Int?,
    val urlAction: ScanAction?,
    val targetSummary: String,
    val detectedLanguage: String?,
    val analysisProvider: String?,
    val isFallback: Boolean,
)

/**
 * Paginated list response returned by `GET /api/v1/reports`.
 */
data class ReportListPage(
    val items: List<ReportSummaryItem>,
    val total: Int,
    val page: Int,
    val pageSize: Int,
    val totalPages: Int,
)

/**
 * Aggregate counts returned by `GET /api/v1/reports/summary`.
 */
data class ReportSummary(
    val totalReports: Int,
    val byType: Map<String, Int>,
    val byRiskLevel: Map<String, Int>,
    val averageRiskScore: Double? = null,
)

/**
 * Full redacted report returned by `GET /api/v1/reports/{report_id}`.
 */
data class ReportDetail(
    val id: String,
    val analysisType: AnalysisType,
    val createdAt: String,
    val riskLevel: String?,
    val riskScore: Int?,
    val urlAction: ScanAction?,
    val targetSummary: String,
    val normalizedHost: String?,
    val scheme: String?,
    val hasQueryParams: Boolean,
    val filename: String?,
    val contentType: String?,
    val fileSizeBytes: Int?,
    val detectedLanguage: String?,
    val isRomanized: Boolean,
    val detectedLanguages: List<String>,
    val explanation: String,
    val suspiciousIndicators: List<String>,
    val confirmedThreats: List<String>,
    val suspiciousCharacteristics: List<String>,
    val informationalObservations: List<String>,
    val recommendedActions: List<String>,
    val analysisProvider: String?,
    val isFallback: Boolean,
    val disclaimer: String,
)

/**
 * Confirmation payload returned by `DELETE /api/v1/reports/{report_id}`.
 */
data class ReportDeleteResult(
    val success: Boolean,
    val deletedId: String,
)

/**
 * Confirmation payload returned by `DELETE /api/v1/reports`.
 */
data class ReportBulkDeleteResult(
    val success: Boolean,
    val deletedCount: Int,
)

/**
 * Pure Kotlin JSON parser for CyberShield AI Reports API endpoints.
 * Reuses [MinimalJsonParser] from `UrlScanModels.kt` to avoid extra dependencies.
 */
object ReportsJson {

    fun parseReportList(rawJson: String): ReportListPage? {
        val root = parseRootObject(rawJson) ?: return null
        val rawItems = root["items"] as? List<*> ?: return null
        val items = rawItems.mapNotNull { entry ->
            val obj = entry as? Map<*, *> ?: return@mapNotNull null
            parseSummaryItem(obj)
        }
        val total = (root["total"] as? Number)?.toInt()?.coerceAtLeast(0) ?: items.size
        val page = (root["page"] as? Number)?.toInt()?.coerceAtLeast(1) ?: 1
        val pageSize = (root["page_size"] as? Number)?.toInt()?.coerceAtLeast(1) ?: 20
        val totalPages = (root["total_pages"] as? Number)?.toInt()?.coerceAtLeast(0) ?: 0
        return ReportListPage(
            items = items,
            total = total,
            page = page,
            pageSize = pageSize,
            totalPages = totalPages,
        )
    }

    fun parseReportSummary(rawJson: String): ReportSummary? {
        val root = parseRootObject(rawJson) ?: return null
        val totalReports = (root["total_reports"] as? Number)?.toInt()?.coerceAtLeast(0)
            ?: return null
        val avgRisk = (root["average_risk_score"] as? Number)
            ?.toDouble()
            ?.takeIf { it.isFinite() && it in 0.0..100.0 }
        return ReportSummary(
            totalReports = totalReports,
            byType = parseCountMap(root["by_type"]),
            byRiskLevel = parseCountMap(root["by_risk_level"]),
            averageRiskScore = avgRisk,
        )
    }

    fun parseReportDetail(rawJson: String): ReportDetail? {
        val root = parseRootObject(rawJson) ?: return null
        val base = parseSummaryItem(root) ?: return null
        val explanation = (root["explanation"] as? String)?.trim().orEmpty()
            .ifEmpty { "No explanation was recorded for this report." }
        val disclaimer = (root["disclaimer"] as? String)?.trim().orEmpty()
            .ifEmpty { UrlScanJson.DEFAULT_DISCLAIMER }

        return ReportDetail(
            id = base.id,
            analysisType = base.analysisType,
            createdAt = base.createdAt,
            riskLevel = base.riskLevel,
            riskScore = base.riskScore,
            urlAction = base.urlAction,
            targetSummary = base.targetSummary,
            normalizedHost = optionalString(root["normalized_host"]),
            scheme = optionalString(root["scheme"])?.lowercase(),
            hasQueryParams = (root["has_query_params"] as? Boolean) ?: false,
            filename = optionalString(root["filename"]),
            contentType = optionalString(root["content_type"]),
            fileSizeBytes = (root["file_size_bytes"] as? Number)?.toInt()?.takeIf { it >= 0 },
            detectedLanguage = base.detectedLanguage,
            isRomanized = (root["is_romanized"] as? Boolean) ?: false,
            detectedLanguages = stringList(root["detected_languages"]),
            explanation = explanation,
            suspiciousIndicators = stringList(root["suspicious_indicators"]),
            confirmedThreats = stringList(root["confirmed_threats"]),
            suspiciousCharacteristics = stringList(root["suspicious_characteristics"]),
            informationalObservations = stringList(root["informational_observations"]),
            recommendedActions = stringList(root["recommended_actions"]),
            analysisProvider = base.analysisProvider,
            isFallback = base.isFallback,
            disclaimer = disclaimer,
        )
    }

    fun parseDeleteResult(rawJson: String): ReportDeleteResult? {
        val root = parseRootObject(rawJson) ?: return null
        val success = (root["success"] as? Boolean) ?: return null
        val deletedId = optionalString(root["deleted_id"]) ?: return null
        return ReportDeleteResult(success = success, deletedId = deletedId)
    }

    fun parseBulkDeleteResult(rawJson: String): ReportBulkDeleteResult? {
        val root = parseRootObject(rawJson) ?: return null
        val success = (root["success"] as? Boolean) ?: return null
        val deletedCount = (root["deleted_count"] as? Number)?.toInt()?.coerceAtLeast(0)
            ?: return null
        return ReportBulkDeleteResult(success = success, deletedCount = deletedCount)
    }

    private fun parseSummaryItem(obj: Map<*, *>): ReportSummaryItem? {
        val id = optionalString(obj["id"]) ?: return null
        val type = AnalysisType.fromApiValue(obj["analysis_type"] as? String) ?: return null
        val createdAt = optionalString(obj["created_at"]) ?: return null
        val riskLevel = optionalString(obj["risk_level"])?.lowercase()
        val riskScore = (obj["risk_score"] as? Number)?.toInt()?.coerceIn(0, 100)
        val urlAction = when (optionalString(obj["url_action"])?.lowercase()) {
            "allow" -> ScanAction.ALLOW
            "warn" -> ScanAction.WARN
            "block" -> ScanAction.BLOCK
            else -> null
        }
        val targetSummary = optionalString(obj["target_summary"]) ?: "(Redacted target)"
        val detectedLanguage = optionalString(obj["detected_language"])?.lowercase()
        val analysisProvider = optionalString(obj["analysis_provider"])?.lowercase()
        val isFallback = (obj["is_fallback"] as? Boolean) ?: false

        return ReportSummaryItem(
            id = id,
            analysisType = type,
            createdAt = createdAt,
            riskLevel = riskLevel,
            riskScore = riskScore,
            urlAction = urlAction,
            targetSummary = targetSummary,
            detectedLanguage = detectedLanguage,
            analysisProvider = analysisProvider,
            isFallback = isFallback,
        )
    }

    private fun parseRootObject(rawJson: String): Map<*, *>? {
        return try {
            MinimalJsonParser(rawJson).parseValue() as? Map<*, *>
        } catch (_: IllegalArgumentException) {
            null
        }
    }

    private fun parseCountMap(value: Any?): Map<String, Int> {
        val map = value as? Map<*, *> ?: return emptyMap()
        val result = LinkedHashMap<String, Int>(map.size)
        for ((key, rawCount) in map) {
            val k = (key as? String)?.trim()?.lowercase()?.takeIf(String::isNotEmpty) ?: continue
            val count = (rawCount as? Number)?.toInt()?.coerceAtLeast(0) ?: continue
            result[k] = count
        }
        return result
    }

    private fun optionalString(value: Any?): String? {
        return (value as? String)?.trim()?.takeIf(String::isNotEmpty)
    }

    private fun stringList(value: Any?): List<String> {
        val list = value as? List<*> ?: return emptyList()
        return list.mapNotNull { (it as? String)?.trim()?.takeIf(String::isNotEmpty) }
    }
}
