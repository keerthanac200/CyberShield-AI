package com.cybershield.browser.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ReportsModelsTest {

    @Test
    fun parseReportList_parsesPaginatedItems() {
        val json = """
            {
              "success": true,
              "items": [
                {
                  "id": "90214ca6-49b4-4d4c-b679-35af573b9b80",
                  "analysis_type": "url",
                  "created_at": "2026-12-29T16:40:00Z",
                  "risk_level": "high",
                  "risk_score": 82,
                  "url_action": "block",
                  "target_summary": "http://sbi-kyc-update.xyz/login",
                  "detected_language": null,
                  "analysis_provider": "rule_based",
                  "is_fallback": false
                },
                {
                  "id": "11111111-2222-3333-4444-555555555555",
                  "analysis_type": "message",
                  "created_at": "2026-12-29T16:45:00Z",
                  "risk_level": "low",
                  "risk_score": 0,
                  "url_action": null,
                  "target_summary": "Meeting at 3pm tomorrow.",
                  "detected_language": "en",
                  "analysis_provider": "gemini",
                  "is_fallback": false
                }
              ],
              "total": 25,
              "page": 1,
              "page_size": 20,
              "total_pages": 2
            }
        """.trimIndent()

        val page = ReportsJson.parseReportList(json)
        assertNotNull(page)
        assertEquals(25, page!!.total)
        assertEquals(1, page.page)
        assertEquals(2, page.totalPages)
        assertEquals(2, page.items.size)
        assertEquals(AnalysisType.URL, page.items[0].analysisType)
        assertEquals(ScanAction.BLOCK, page.items[0].urlAction)
        assertEquals(82, page.items[0].riskScore)
        assertEquals(AnalysisType.MESSAGE, page.items[1].analysisType)
        assertEquals("en", page.items[1].detectedLanguage)
        assertNull(page.items[1].urlAction)
    }

    @Test
    fun parseReportSummary_parsesCountsAndAverageRiskScore() {
        val json = """
            {
              "success": true,
              "total_reports": 7,
              "by_type": {"url": 4, "message": 2, "screenshot": 1},
              "by_risk_level": {"low": 3, "medium": 1, "high": 2, "critical": 1},
              "average_risk_score": 42.6
            }
        """.trimIndent()

        val summary = ReportsJson.parseReportSummary(json)
        assertNotNull(summary)
        assertEquals(7, summary!!.totalReports)
        assertEquals(4, summary.byType["url"])
        assertEquals(2, summary.byType["message"])
        assertEquals(1, summary.byType["screenshot"])
        assertEquals(1, summary.byRiskLevel["critical"])
        assertEquals(42.6, summary.averageRiskScore!!, 0.001)

        val nullAvgJson = """
            {
              "success": true,
              "total_reports": 0,
              "by_type": {},
              "by_risk_level": {},
              "average_risk_score": null
            }
        """.trimIndent()
        val nullSummary = ReportsJson.parseReportSummary(nullAvgJson)
        assertNotNull(nullSummary)
        assertNull(nullSummary!!.averageRiskScore)

        val outOfRangeJson = """
            {
              "success": true,
              "total_reports": 2,
              "by_type": {},
              "by_risk_level": {},
              "average_risk_score": 150.0
            }
        """.trimIndent()
        val badAvgSummary = ReportsJson.parseReportSummary(outOfRangeJson)
        assertNotNull(badAvgSummary)
        assertNull(badAvgSummary!!.averageRiskScore)
    }

    @Test
    fun parseReportSummary_preservesUnclassifiedRiskLevelCount() {
        val json = """
            {
              "success": true,
              "total_reports": 3,
              "by_type": {"url": 3},
              "by_risk_level": {"low": 1, "UNCLASSIFIED": 2},
              "average_risk_score": 12.5
            }
        """.trimIndent()

        val summary = ReportsJson.parseReportSummary(json)
        assertNotNull(summary)
        assertEquals(1, summary!!.byRiskLevel["low"])
        assertEquals(2, summary.byRiskLevel["unclassified"])
        assertEquals(12.5, summary.averageRiskScore!!, 0.001)
    }

    @Test
    fun parseReportDetail_parsesStructuredEvidenceAndMetadata() {
        val json = """
            {
              "success": true,
              "id": "90214ca6-49b4-4d4c-b679-35af573b9b80",
              "analysis_type": "message",
              "created_at": "2026-12-29T16:40:00Z",
              "risk_level": "high",
              "risk_score": 78,
              "target_summary": "Urgent: OTP [REDACTED] required",
              "has_query_params": false,
              "detected_language": "kn",
              "is_romanized": true,
              "detected_languages": ["kn", "en"],
              "explanation": "Message requests an OTP urgently.",
              "suspicious_indicators": ["OTP request"],
              "confirmed_threats": ["Requests one-time password"],
              "suspicious_characteristics": ["Urgency pressure"],
              "informational_observations": ["Detected Kanglish text"],
              "recommended_actions": ["Do not share OTPs."],
              "analysis_provider": "gemini",
              "is_fallback": false,
              "disclaimer": "Probabilistic result."
            }
        """.trimIndent()

        val detail = ReportsJson.parseReportDetail(json)
        assertNotNull(detail)
        assertEquals(AnalysisType.MESSAGE, detail!!.analysisType)
        assertEquals("kn", detail.detectedLanguage)
        assertTrue(detail.isRomanized)
        assertEquals(listOf("kn", "en"), detail.detectedLanguages)
        assertEquals(listOf("Requests one-time password"), detail.confirmedThreats)
        assertEquals(listOf("Urgency pressure"), detail.suspiciousCharacteristics)
        assertEquals(listOf("Detected Kanglish text"), detail.informationalObservations)
        assertEquals(listOf("Do not share OTPs."), detail.recommendedActions)
        assertFalse(detail.isFallback)
    }

    @Test
    fun parseDeleteResult_andRejectsMalformedPayloads() {
        val del = ReportsJson.parseDeleteResult(
            """{"success":true,"deleted_id":"90214ca6-49b4-4d4c-b679-35af573b9b80"}""",
        )
        assertNotNull(del)
        assertTrue(del!!.success)
        assertEquals("90214ca6-49b4-4d4c-b679-35af573b9b80", del.deletedId)

        assertNull(ReportsJson.parseReportList("{bad json"))
        assertNull(ReportsJson.parseReportSummary("""{"success":true}"""))
        assertNull(ReportsJson.parseDeleteResult("""{"success":true}"""))
    }
}
