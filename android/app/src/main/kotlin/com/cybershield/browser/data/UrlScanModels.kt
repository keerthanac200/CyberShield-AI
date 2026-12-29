package com.cybershield.browser.data

/**
 * Navigation decision returned by the CyberShield AI URL-scanning backend.
 */
enum class ScanAction {
    ALLOW,
    WARN,
    BLOCK,
}

/**
 * Normalized URL scan verdict consumed by the browser state machine and UI.
 */
data class UrlScanResult(
    val action: ScanAction,
    val riskLevel: String,
    val riskScore: Int?,
    val scheme: String,
    val normalizedHost: String,
    val sanitizedUrl: String,
    val hasQueryParams: Boolean,
    val suspiciousIndicators: List<String>,
    val explanation: String,
    val recommendedActions: List<String>,
    val analysisProvider: String,
    val isFallback: Boolean,
    val cached: Boolean,
    val disclaimer: String,
    val isBackendUnavailable: Boolean = false,
    val confirmedThreats: List<String> = emptyList(),
    val suspiciousCharacteristics: List<String> = emptyList(),
    val informationalObservations: List<String> = emptyList(),
    val alternateSafeUrl: String? = null,
    val reportId: String? = null,
)

/**
 * Pure Kotlin JSON serializer/parser for `/api/v1/analyze/url`.
 *
 * Avoids `org.json` (stubbed on JVM unit tests) and avoids extra third-party
 * dependencies while strictly enforcing safe defaults for unknown actions.
 */
object UrlScanJson {
    const val DEFAULT_DISCLAIMER =
        "Automated analysis is probabilistic and cannot guarantee that a website is safe or fraudulent. " +
            "Always verify domains and links independently."

    fun buildRequestJson(url: String, includeAi: Boolean = false): String {
        val escapedUrl = escapeJsonString(url)
        return """{"url":"$escapedUrl","include_ai":$includeAi}"""
    }

    fun parseResponseJson(rawJson: String, fallbackSanitizedUrl: String): UrlScanResult? {
        val root = try {
            MinimalJsonParser(rawJson).parseValue() as? Map<*, *>
        } catch (_: IllegalArgumentException) {
            null
        } ?: return null

        val rawAction = (root["action"] as? String)?.trim()?.lowercase().orEmpty()
        // Security invariant: unknown or missing actions NEVER map to ALLOW.
        val action = when (rawAction) {
            "allow" -> ScanAction.ALLOW
            "warn" -> ScanAction.WARN
            "block" -> ScanAction.BLOCK
            else -> return null
        }

        val riskLevel = (root["risk_level"] as? String)?.trim()?.lowercase()
            ?.takeIf { it.isNotEmpty() } ?: "unknown"
        val riskScore = (root["risk_score"] as? Number)?.toInt()?.coerceIn(0, 100)
        val scheme = (root["scheme"] as? String)?.trim()?.lowercase().orEmpty()
        val normalizedHost = (root["normalized_host"] as? String)?.trim().orEmpty()
        val sanitizedUrl = (root["sanitized_url"] as? String)?.takeIf { it.isNotBlank() }
            ?: fallbackSanitizedUrl
        val hasQueryParams = (root["has_query_params"] as? Boolean) ?: false
        val suspiciousIndicators = stringList(root["suspicious_indicators"])
        val confirmedThreats = stringList(root["confirmed_threats"])
        val suspiciousCharacteristics = stringList(root["suspicious_characteristics"])
        val informationalObservations = stringList(root["informational_observations"])
        val explanation = (root["explanation"] as? String)?.takeIf { it.isNotBlank() }
            ?: defaultExplanation(action)
        val recommendedActions = stringList(root["recommended_actions"])
        val analysisProvider = (root["analysis_provider"] as? String)?.trim().orEmpty()
            .ifEmpty { "rule_based" }
        val isFallback = (root["is_fallback"] as? Boolean) ?: false
        val cached = (root["cached"] as? Boolean) ?: false
        val disclaimer = (root["disclaimer"] as? String)?.takeIf { it.isNotBlank() }
            ?: DEFAULT_DISCLAIMER
        val reportId = (root["report_id"] as? String)?.trim()?.takeIf { it.isNotEmpty() }

        return UrlScanResult(
            action = action,
            riskLevel = riskLevel,
            riskScore = riskScore,
            scheme = scheme,
            normalizedHost = normalizedHost,
            sanitizedUrl = sanitizedUrl,
            hasQueryParams = hasQueryParams,
            suspiciousIndicators = suspiciousIndicators,
            explanation = explanation,
            recommendedActions = recommendedActions,
            analysisProvider = analysisProvider,
            isFallback = isFallback,
            cached = cached,
            disclaimer = disclaimer,
            isBackendUnavailable = false,
            confirmedThreats = confirmedThreats,
            suspiciousCharacteristics = suspiciousCharacteristics,
            informationalObservations = informationalObservations,
            reportId = reportId,
        )
    }

    fun redactForDisplay(rawUrl: String): String {
        val withoutFragment = rawUrl.substringBefore('#')
        val hasQuery = withoutFragment.contains('?')
        val base = withoutFragment.substringBefore('?')
        val safeBase = base.replace(Regex(";[^/]*"), ";[REDACTED]")
        val schemeIdx = safeBase.indexOf("://")
        val withoutUserInfo = if (schemeIdx >= 0) {
            val prefix = safeBase.substring(0, schemeIdx + 3)
            val rest = safeBase.substring(schemeIdx + 3)
            val slashIdx = rest.indexOf('/')
            val authority = if (slashIdx >= 0) rest.substring(0, slashIdx) else rest
            val path = if (slashIdx >= 0) rest.substring(slashIdx) else ""
            val cleanAuthority = if (authority.contains('@')) authority.substringAfterLast('@') else authority
            prefix + cleanAuthority + path
        } else {
            safeBase
        }
        return if (hasQuery) "$withoutUserInfo?[REDACTED]" else withoutUserInfo
    }

    private fun defaultExplanation(action: ScanAction): String = when (action) {
        ScanAction.ALLOW -> "No common phishing or spoofing indicators were detected."
        ScanAction.WARN -> "Potential risk indicators were detected. Proceed only if you trust this site."
        ScanAction.BLOCK -> "This URL was blocked due to high-risk security indicators."
    }

    private fun stringList(value: Any?): List<String> {
        val list = value as? List<*> ?: return emptyList()
        return list.mapNotNull { (it as? String)?.trim()?.takeIf(String::isNotEmpty) }
    }

    private fun escapeJsonString(input: String): String {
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
                else -> {
                    if (ch.code < 0x20) {
                        sb.append("\\u%04x".format(ch.code))
                    } else {
                        sb.append(ch)
                    }
                }
            }
        }
        return sb.toString()
    }
}

/**
 * Compact strict JSON parser for decoding backend scan responses without external libraries.
 */
internal class MinimalJsonParser(private val source: String) {
    private var index = 0

    fun parseValue(): Any? {
        skipWhitespace()
        if (index >= source.length) throw IllegalArgumentException("Unexpected end of JSON")
        return when (source[index]) {
            '{' -> parseObject()
            '[' -> parseArray()
            '"' -> parseString()
            't' -> parseLiteral("true", true)
            'f' -> parseLiteral("false", false)
            'n' -> parseLiteral("null", null)
            '-', in '0'..'9' -> parseNumber()
            else -> throw IllegalArgumentException("Unexpected character at $index")
        }
    }

    private fun parseObject(): Map<String, Any?> {
        expect('{')
        skipWhitespace()
        val map = LinkedHashMap<String, Any?>()
        if (peek() == '}') {
            index++
            return map
        }
        while (true) {
            skipWhitespace()
            val key = parseString()
            skipWhitespace()
            expect(':')
            val value = parseValue()
            map[key] = value
            skipWhitespace()
            when (peek()) {
                ',' -> index++
                '}' -> {
                    index++
                    return map
                }
                else -> throw IllegalArgumentException("Expected ',' or '}' at $index")
            }
        }
    }

    private fun parseArray(): List<Any?> {
        expect('[')
        skipWhitespace()
        val list = ArrayList<Any?>()
        if (peek() == ']') {
            index++
            return list
        }
        while (true) {
            list.add(parseValue())
            skipWhitespace()
            when (peek()) {
                ',' -> index++
                ']' -> {
                    index++
                    return list
                }
                else -> throw IllegalArgumentException("Expected ',' or ']' at $index")
            }
        }
    }

    private fun parseString(): String {
        expect('"')
        val sb = StringBuilder()
        while (index < source.length) {
            val ch = source[index++]
            if (ch == '"') return sb.toString()
            if (ch == '\\') {
                if (index >= source.length) throw IllegalArgumentException("Unterminated escape")
                when (val esc = source[index++]) {
                    '"', '\\', '/' -> sb.append(esc)
                    'b' -> sb.append('\b')
                    'f' -> sb.append('\u000C')
                    'n' -> sb.append('\n')
                    'r' -> sb.append('\r')
                    't' -> sb.append('\t')
                    'u' -> {
                        if (index + 4 > source.length) throw IllegalArgumentException("Invalid unicode escape")
                        val hex = source.substring(index, index + 4)
                        val codePoint = hex.toIntOrNull(16)
                            ?: throw IllegalArgumentException("Invalid hex escape")
                        sb.append(codePoint.toChar())
                        index += 4
                    }
                    else -> throw IllegalArgumentException("Unsupported escape '\\$esc'")
                }
            } else {
                sb.append(ch)
            }
        }
        throw IllegalArgumentException("Unterminated string")
    }

    private fun parseNumber(): Number {
        val start = index
        if (peek() == '-') index++
        while (index < source.length && source[index].isDigit()) index++
        var isFloating = false
        if (index < source.length && source[index] == '.') {
            isFloating = true
            index++
            while (index < source.length && source[index].isDigit()) index++
        }
        if (index < source.length && (source[index] == 'e' || source[index] == 'E')) {
            isFloating = true
            index++
            if (index < source.length && (source[index] == '+' || source[index] == '-')) index++
            while (index < source.length && source[index].isDigit()) index++
        }
        val token = source.substring(start, index)
        return if (isFloating) {
            token.toDoubleOrNull() ?: throw IllegalArgumentException("Invalid number")
        } else {
            token.toLongOrNull() ?: token.toDoubleOrNull() ?: throw IllegalArgumentException("Invalid number")
        }
    }

    private fun parseLiteral(literal: String, value: Any?): Any? {
        if (!source.startsWith(literal, index)) {
            throw IllegalArgumentException("Expected '$literal' at $index")
        }
        index += literal.length
        return value
    }

    private fun skipWhitespace() {
        while (index < source.length && source[index].isWhitespace()) index++
    }

    private fun expect(expected: Char) {
        if (index >= source.length || source[index] != expected) {
            throw IllegalArgumentException("Expected '$expected' at $index")
        }
        index++
    }

    private fun peek(): Char? = if (index < source.length) source[index] else null
}
