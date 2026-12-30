package com.cybershield.browser.ui

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.cybershield.browser.data.ChatApi
import com.cybershield.browser.data.ChatHistoryTurn
import com.cybershield.browser.data.ChatJson
import com.cybershield.browser.data.ChatOutcome
import com.cybershield.browser.data.ChatReply
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class ChatMessageItem(
    val id: Long,
    val isUser: Boolean,
    val text: String,
    val replyMeta: ChatReply? = null,
)

data class ChatUiState(
    val input: String = "",
    val messages: List<ChatMessageItem> = emptyList(),
    val isSending: Boolean = false,
    val isOffline: Boolean = false,
    val errorMessage: String? = null,
    val lastFailedPrompt: String? = null,
)

/**
 * Drives the live Cyber Safety Assistant connected strictly to `POST /api/v1/chat`.
 * Never inserts dummy conversations or fabricated fallback replies.
 */
class ChatViewModel(
    private val api: ChatApi,
) : ViewModel() {

    private val _uiState = MutableStateFlow(ChatUiState())
    val uiState: StateFlow<ChatUiState> = _uiState.asStateFlow()

    private var nextId = 1L
    private var activeJob: Job? = null
    private var pendingFailedUserMessageId: Long? = null

    fun onInputChanged(value: String) {
        if (ChatJson.codePointCount(value) <= ChatJson.MAX_MESSAGE_LENGTH) {
            _uiState.update { it.copy(input = value) }
        }
    }

    fun sendCurrentInput() {
        val text = _uiState.value.input.trim()
        if (text.isEmpty() || _uiState.value.isSending) return
        sendMessage(text)
    }

    fun sendPrompt(prompt: String) {
        val text = prompt.trim()
        if (text.isEmpty() || _uiState.value.isSending) return
        sendMessage(text)
    }

    fun retryLastFailed() {
        val prompt = _uiState.value.lastFailedPrompt ?: return
        if (_uiState.value.isSending) return
        val failedId = pendingFailedUserMessageId ?: return
        dispatchToBackend(prompt, userMessageId = failedId)
    }

    fun clearConversation() {
        activeJob?.cancel()
        pendingFailedUserMessageId = null
        _uiState.value = ChatUiState()
    }

    fun dismissError() {
        _uiState.update { it.copy(errorMessage = null, isOffline = false) }
    }

    private fun sendMessage(text: String) {
        val trimmed = ChatJson.truncateCodePoints(text.trim(), ChatJson.MAX_MESSAGE_LENGTH)
        if (trimmed.isEmpty()) return

        // Drop any unanswered failed trailing user bubble so conversation history
        // never contains consecutive user turns while preserving earlier exchanges.
        val staleFailedId = pendingFailedUserMessageId
        pendingFailedUserMessageId = null
        val newUserId = nextId++
        _uiState.update { current ->
            val baseMessages = if (staleFailedId != null) {
                current.messages.filterNot { it.id == staleFailedId }
            } else {
                current.messages
            }
            current.copy(
                input = "",
                messages = baseMessages + ChatMessageItem(
                    id = newUserId,
                    isUser = true,
                    text = trimmed,
                ),
                errorMessage = null,
                isOffline = false,
                lastFailedPrompt = null,
            )
        }
        dispatchToBackend(trimmed, userMessageId = newUserId)
    }

    private fun dispatchToBackend(prompt: String, userMessageId: Long) {
        activeJob?.cancel()
        val priorHistory = _uiState.value.messages
            .filterNot { it.id == userMessageId }
            .takeLast(ChatJson.MAX_HISTORY_ITEMS)
            .map { ChatHistoryTurn(role = if (it.isUser) "user" else "assistant", content = it.text) }

        _uiState.update {
            it.copy(
                isSending = true,
                isOffline = false,
                errorMessage = null,
                lastFailedPrompt = null,
            )
        }

        activeJob = viewModelScope.launch {
            when (val outcome = api.sendMessage(prompt, priorHistory)) {
                is ChatOutcome.Success -> {
                    pendingFailedUserMessageId = null
                    _uiState.update {
                        it.copy(
                            isSending = false,
                            messages = it.messages + ChatMessageItem(
                                id = nextId++,
                                isUser = false,
                                text = outcome.reply.reply,
                                replyMeta = outcome.reply,
                            ),
                        )
                    }
                }

                is ChatOutcome.Offline -> {
                    pendingFailedUserMessageId = userMessageId
                    _uiState.update {
                        it.copy(
                            isSending = false,
                            isOffline = true,
                            errorMessage = outcome.message,
                            lastFailedPrompt = prompt,
                        )
                    }
                }

                is ChatOutcome.Timeout -> {
                    pendingFailedUserMessageId = userMessageId
                    _uiState.update {
                        it.copy(
                            isSending = false,
                            isOffline = false,
                            errorMessage = outcome.message,
                            lastFailedPrompt = prompt,
                        )
                    }
                }

                is ChatOutcome.Error -> {
                    pendingFailedUserMessageId = userMessageId
                    _uiState.update {
                        it.copy(
                            isSending = false,
                            isOffline = false,
                            errorMessage = outcome.message,
                            lastFailedPrompt = prompt,
                        )
                    }
                }
            }
        }
    }
}
