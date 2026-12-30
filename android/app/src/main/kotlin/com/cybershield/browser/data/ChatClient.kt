package com.cybershield.browser.data

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.SocketTimeoutException
import java.net.URL
import java.net.UnknownHostException
import java.nio.charset.StandardCharsets

/**
 * Typed outcome for `POST /api/v1/chat`.
 */
sealed interface ChatOutcome {
    data class Success(val reply: ChatReply) : ChatOutcome
    data class Offline(val message: String) : ChatOutcome
    data class Timeout(val message: String) : ChatOutcome
    data class Error(val httpCode: Int?, val message: String) : ChatOutcome
}

fun interface ChatApi {
    suspend fun sendMessage(
        message: String,
        history: List<ChatHistoryTurn>,
    ): ChatOutcome
}

/**
 * Native HTTPS client calling `POST /api/v1/chat` using `HttpURLConnection`.
 * Zero third-party dependencies, zero embedded secrets, bounded response size.
 */
class HttpChatClient(
    baseUrl: String,
    private val clientIdProvider: (() -> String)? = null,
    private val connectTimeoutMs: Int = DEFAULT_CONNECT_TIMEOUT_MS,
    private val readTimeoutMs: Int = DEFAULT_READ_TIMEOUT_MS,
) : ChatApi {

    private val endpointUrl = "${baseUrl.trim().trimEnd('/')}/api/v1/chat"

    override suspend fun sendMessage(
        message: String,
        history: List<ChatHistoryTurn>,
    ): ChatOutcome = withContext(Dispatchers.IO) {
        if (!endpointUrl.startsWith("https://")) {
            return@withContext ChatOutcome.Error(null, "Assistant endpoint must use HTTPS.")
        }

        var connection: HttpURLConnection? = null
        try {
            connection = (URL(endpointUrl).openConnection() as HttpURLConnection).apply {
                requestMethod = "POST"
                doOutput = true
                doInput = true
                useCaches = false
                instanceFollowRedirects = false
                connectTimeout = connectTimeoutMs
                readTimeout = readTimeoutMs
                setRequestProperty("Content-Type", "application/json; charset=UTF-8")
                setRequestProperty("Accept", "application/json")
                val clientId = clientIdProvider?.invoke()?.trim().orEmpty()
                if (clientId.isNotEmpty()) {
                    setRequestProperty(HttpUrlScannerClient.HEADER_CLIENT_ID, clientId)
                }
            }

            val payload = ChatJson.buildRequestJson(message, history)
                .toByteArray(StandardCharsets.UTF_8)
            connection.setFixedLengthStreamingMode(payload.size)
            connection.outputStream.use { out ->
                out.write(payload)
                out.flush()
            }

            when (val statusCode = connection.responseCode) {
                HttpURLConnection.HTTP_OK -> {
                    val body = readBoundedUtf8(connection.inputStream, MAX_RESPONSE_BYTES)
                    val parsed = ChatJson.parseResponseJson(body)
                        ?: return@withContext ChatOutcome.Error(
                            statusCode,
                            "Received an unexpected response from the Cyber Safety Assistant.",
                        )
                    ChatOutcome.Success(parsed)
                }

                else -> mapChatHttpError(statusCode, connection.getHeaderField("Retry-After"))
            }
        } catch (_: SocketTimeoutException) {
            ChatOutcome.Timeout(
                "The assistant timed out while responding. Please tap Retry.",
            )
        } catch (_: UnknownHostException) {
            ChatOutcome.Offline(
                "You appear to be offline. Connect to the internet to ask CyberShield AI.",
            )
        } catch (_: IOException) {
            ChatOutcome.Offline(
                "Unable to reach CyberShield AI Assistant. Check your connection and retry.",
            )
        } catch (_: Exception) {
            ChatOutcome.Error(null, "Could not complete your question right now.")
        } finally {
            connection?.disconnect()
        }
    }

    private fun readBoundedUtf8(stream: InputStream, maxBytes: Int): String {
        val output = ByteArrayOutputStream()
        val buffer = ByteArray(4096)
        var total = 0
        stream.use { input ->
            while (true) {
                val read = input.read(buffer)
                if (read == -1) break
                total += read
                if (total > maxBytes) {
                    throw IOException("Chat response exceeded maximum allowed size.")
                }
                output.write(buffer, 0, read)
            }
        }
        return output.toString(StandardCharsets.UTF_8.name())
    }

    companion object {
        const val DEFAULT_CONNECT_TIMEOUT_MS = 15_000
        const val DEFAULT_READ_TIMEOUT_MS = 35_000
        private const val MAX_RESPONSE_BYTES = 128 * 1024
    }
}

internal fun mapChatHttpError(
    statusCode: Int,
    retryAfterHeader: String?,
    now: java.time.Instant = java.time.Instant.now(),
): ChatOutcome = when (statusCode) {
    HttpErrorUtils.HTTP_TOO_MANY_REQUESTS -> ChatOutcome.Error(
        HttpErrorUtils.HTTP_TOO_MANY_REQUESTS,
        HttpErrorUtils.formatRateLimitMessage(
            serviceName = "Cyber Safety Assistant",
            retryAfterHeader = retryAfterHeader,
            now = now,
        ),
    )

    HttpErrorUtils.HTTP_PAYLOAD_TOO_LARGE -> ChatOutcome.Error(
        HttpErrorUtils.HTTP_PAYLOAD_TOO_LARGE,
        "Your message and conversation history are too large to send. Please shorten your message or start a new chat.",
    )

    422 -> ChatOutcome.Error(
        422,
        "Please enter a shorter, valid cybersecurity question (no control characters).",
    )

    else -> ChatOutcome.Error(
        statusCode,
        "Cyber Safety Assistant returned HTTP $statusCode. Please try again.",
    )
}
