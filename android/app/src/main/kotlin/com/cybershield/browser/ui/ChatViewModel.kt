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

    fun onInputChanged(value: String) {
        if (value.length <= ChatJson.MAX_MESSAGE_LENGTH) {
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
        dispatchToBackend(prompt, appendUserBubble = false)
    }

    fun clearConversation() {
        activeJob?.cancel()
        _uiState.value = ChatUiState()
    }

    fun dismissError() {
        _uiState.update { it.copy(errorMessage = null, isOffline = false) }
    }

    private fun sendMessage(text: String) {
        val trimmed = text.take(ChatJson.MAX_MESSAGE_LENGTH)
        _uiState.update {
            it.copy(
                input = "",
                messages = it.messages + ChatMessageItem(
                    id = nextId++,
                    isUser = true,
                    text = trimmed,
                ),
                errorMessage = null,
                isOffline = false,
                lastFailedPrompt = null,
            )
        }
        dispatchToBackend(trimmed, appendUserBubble = false)
    }

    private fun dispatchToBackend(prompt: String, appendUserBubble: Boolean) {
        activeJob?.cancel()
        val priorHistory = _uiState.value.messages
            .dropLast(if (!appendUserBubble) 1 else 0)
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
                is ChatOutcome.Success -> _uiState.update {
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

                is ChatOutcome.Offline -> _uiState.update {
                    it.copy(
                        isSending = false,
                        isOffline = true,
                        errorMessage = outcome.message,
                        lastFailedPrompt = prompt,
                    )
                }

                is ChatOutcome.Timeout -> _uiState.update {
                    it.copy(
                        isSending = false,
                        isOffline = false,
                        errorMessage = outcome.message,
                        lastFailedPrompt = prompt,
                    )
                }

                is ChatOutcome.Error -> _uiState.update {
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
