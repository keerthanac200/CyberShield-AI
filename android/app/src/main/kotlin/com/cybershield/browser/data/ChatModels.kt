package com.cybershield.browser.data

/**
 * Matches backend `OfficialResource` returned by `/api/v1/chat`.
 */
data class OfficialResourceItem(
    val name: String,
    val contact: String,
    val url: String? = null,
    val description: String? = null,
)

/**
 * Prior conversation turn sent to `POST /api/v1/chat`.
 */
data class ChatHistoryTurn(
    val role: String, // "user" or "assistant"
    val content: String,
)

/**
 * Response payload from `POST /api/v1/chat`.
 */
data class ChatReply(
    val reply: String,
    val topic: String,
    val nextSteps: List<String>,
    val officialContacts: List<OfficialResourceItem>,
    val suggestedQuestions: List<String>,
    val detectedLanguage: String?,
    val isRomanized: Boolean,
    val emergencyGuidanceIncluded: Boolean,
    val analysisProvider: String,
    val isFallback: Boolean,
    val disclaimer: String,
)

/**
 * Pure Kotlin JSON serializer/parser for `POST /api/v1/chat`.
 * Reuses [MinimalJsonParser] from `UrlScanModels.kt` (zero extra dependencies).
 */
object ChatJson {

    const val MAX_MESSAGE_LENGTH = 1000
    const val MAX_HISTORY_ITEMS = 10

    /**
     * Counts Unicode code points so supplementary characters (e.g. emojis) count as
     * 1 character, matching Python's `str` length limit on the backend.
     */
    fun codePointCount(text: String): Int = text.codePointCount(0, text.length)

    /**
     * Truncates [text] to at most [maxCodePoints] Unicode code points without ever
     * splitting a UTF-16 surrogate pair.
     */
    fun truncateCodePoints(text: String, maxCodePoints: Int = MAX_MESSAGE_LENGTH): String {
        if (maxCodePoints <= 0 || text.isEmpty()) return ""
        if (text.codePointCount(0, text.length) <= maxCodePoints) return text
        val endIndex = text.offsetByCodePoints(0, maxCodePoints)
        return text.substring(0, endIndex)
    }

    fun buildRequestJson(
        message: String,
        history: List<ChatHistoryTurn> = emptyList(),
    ): String {
        val sb = StringBuilder()
        sb.append("{\"message\":\"")
        sb.append(escapeJson(truncateCodePoints(message.trim(), MAX_MESSAGE_LENGTH)))
        sb.append("\",\"history\":[")
        val trimmedHistory = history.takeLast(MAX_HISTORY_ITEMS)
        trimmedHistory.forEachIndexed { idx, turn ->
            if (idx > 0) sb.append(',')
            sb.append("{\"role\":\"")
            sb.append(escapeJson(turn.role))
            sb.append("\",\"content\":\"")
            sb.append(escapeJson(truncateCodePoints(turn.content, MAX_MESSAGE_LENGTH)))
            sb.append("\"}")
        }
        sb.append("]}")
        return sb.toString()
    }

    fun parseResponseJson(rawJson: String): ChatReply? {
        val root = try {
            MinimalJsonParser(rawJson).parseValue() as? Map<*, *>
        } catch (_: IllegalArgumentException) {
            null
        } ?: return null

        val reply = (root["reply"] as? String)?.trim()?.takeIf(String::isNotEmpty) ?: return null
        val topic = (root["topic"] as? String)?.trim()?.ifEmpty { "general_safety" } ?: "general_safety"
        val nextSteps = stringList(root["next_steps"])
        val suggested = stringList(root["suggested_questions"])
        val contacts = parseContacts(root["official_contacts"]).ifEmpty {
            parseContacts(root["official_resources"])
        }
        val detectedLanguage = (root["detected_language"] as? String)?.trim()?.takeIf(String::isNotEmpty)
        val isRomanized = (root["is_romanized"] as? Boolean) ?: false
        val emergencyIncluded = (root["emergency_guidance_included"] as? Boolean) ?: false
        val provider = (root["analysis_provider"] as? String)?.trim()?.ifEmpty { "rule_based" } ?: "rule_based"
        val isFallback = (root["is_fallback"] as? Boolean) ?: false
        val disclaimer = (root["disclaimer"] as? String)?.trim()?.ifEmpty {
            UrlScanJson.DEFAULT_DISCLAIMER
        } ?: UrlScanJson.DEFAULT_DISCLAIMER

        return ChatReply(
            reply = reply,
            topic = topic,
            nextSteps = nextSteps,
            officialContacts = contacts,
            suggestedQuestions = suggested,
            detectedLanguage = detectedLanguage,
            isRomanized = isRomanized,
            emergencyGuidanceIncluded = emergencyIncluded,
            analysisProvider = provider,
            isFallback = isFallback,
            disclaimer = disclaimer,
        )
    }

    private fun parseContacts(raw: Any?): List<OfficialResourceItem> {
        val list = raw as? List<*> ?: return emptyList()
        return list.mapNotNull { entry ->
            val obj = entry as? Map<*, *> ?: return@mapNotNull null
            val name = (obj["name"] as? String)?.trim()?.takeIf(String::isNotEmpty) ?: return@mapNotNull null
            val contact = (obj["contact"] as? String)?.trim()
                ?: (obj["value"] as? String)?.trim()
                ?: (obj["phone"] as? String)?.trim()
                ?: (obj["url"] as? String)?.trim()
                ?: return@mapNotNull null
            val url = (obj["url"] as? String)?.trim()?.takeIf(String::isNotEmpty)
            val desc = (obj["description"] as? String)?.trim()?.takeIf(String::isNotEmpty)
            OfficialResourceItem(name = name, contact = contact, url = url, description = desc)
        }
    }

    private fun stringList(raw: Any?): List<String> {
        val list = raw as? List<*> ?: return emptyList()
        return list.mapNotNull { (it as? String)?.trim()?.takeIf(String::isNotEmpty) }
    }

    private fun escapeJson(input: String): String {
        val sb = StringBuilder(input.length + 8)
        for (ch in input) {
            when (ch) {
                '\\' -> sb.append("\\\\")
                '"' -> sb.append("\\\"")
                '\b' -> sb.append("\\b")
                '\u000C' -> sb.append("\\f")
                '\n' -> sb.append("\\n")
                '\r' -> sb.append("\\r")
                '\t' -> sb.append("\\t")
                else -> if (ch.code < 0x20) sb.append("\\u%04x".format(ch.code)) else sb.append(ch)
            }
        }
        return sb.toString()
    }
}
