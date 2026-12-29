package com.cybershield.browser.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ChatModelsTest {

    @Test
    fun buildRequestJson_escapesAndBoundsHistoryToLast10() {
        val history = (1..12).map { i ->
            ChatHistoryTurn(
                role = if (i % 2 == 1) "user" else "assistant",
                content = "turn \"$i\"",
            )
        }
        val json = ChatJson.buildRequestJson("Line1\nLine2", history)
        assertTrue(json.contains("\"message\":\"Line1\\nLine2\""))
        assertTrue(json.contains("turn \\\"12\\\""))
        assertTrue(!json.contains("turn \\\"1\\\""))
        assertTrue(!json.contains("turn \\\"2\\\""))
    }

    @Test
    fun parseResponseJson_parsesFullReplyWithEmergencyContacts() {
        val raw = """
            {
              "success": true,
              "reply": "Never share your OTP with anyone.",
              "topic": "otp_banking",
              "next_steps": ["Block your card", "Call 1930"],
              "official_contacts": [
                {"name": "National Cyber Crime Helpline", "contact": "1930", "url": "https://cybercrime.gov.in/"}
              ],
              "suggested_questions": ["What if I already paid?"],
              "detected_language": "en",
              "is_romanized": false,
              "emergency_guidance_included": true,
              "analysis_provider": "gemini",
              "is_fallback": false,
              "disclaimer": "Educational guidance."
            }
        """.trimIndent()

        val parsed = ChatJson.parseResponseJson(raw)
        assertNotNull(parsed)
        assertEquals("otp_banking", parsed!!.topic)
        assertEquals(2, parsed.nextSteps.size)
        assertEquals(1, parsed.officialContacts.size)
        assertEquals("1930", parsed.officialContacts[0].contact)
        assertTrue(parsed.emergencyGuidanceIncluded)
        assertEquals(listOf("What if I already paid?"), parsed.suggestedQuestions)
    }

    @Test
    fun parseResponseJson_rejectsMissingReplyOrMalformedJson() {
        assertNull(ChatJson.parseResponseJson("""{"success":true,"topic":"general_safety"}"""))
        assertNull(ChatJson.parseResponseJson("{not json"))
    }
}
