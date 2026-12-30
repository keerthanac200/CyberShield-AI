package com.cybershield.browser.ui

import com.cybershield.browser.data.ChatOutcome
import com.cybershield.browser.data.ChatReply
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class ChatViewModelTest {

    private val testDispatcher = StandardTestDispatcher()

    @Before
    fun setUp() {
        Dispatchers.setMain(testDispatcher)
    }

    @After
    fun tearDown() {
        Dispatchers.resetMain()
    }

    @Test
    fun sendPrompt_appendsRealReplyAndSendsPriorHistory() = runTest(testDispatcher) {
        val seenHistorySizes = mutableListOf<Int>()
        val vm = ChatViewModel { msg, history ->
            seenHistorySizes.add(history.size)
            ChatOutcome.Success(sampleReply("Reply to: $msg"))
        }

        vm.sendPrompt("What is phishing?")
        advanceUntilIdle()
        assertEquals(2, vm.uiState.value.messages.size)
        assertFalse(vm.uiState.value.messages[0].text.isBlank())
        assertEquals("Reply to: What is phishing?", vm.uiState.value.messages[1].text)
        assertNull(vm.uiState.value.errorMessage)

        vm.onInputChanged("How do I report it?")
        vm.sendCurrentInput()
        advanceUntilIdle()
        assertEquals(listOf(0, 2), seenHistorySizes)
        assertEquals(4, vm.uiState.value.messages.size)
    }

    @Test
    fun offlineFailure_exposesRetryWithoutFabricatingReply() = runTest(testDispatcher) {
        var calls = 0
        val vm = ChatViewModel { msg, _ ->
            calls++
            if (calls == 1) {
                ChatOutcome.Offline("You appear to be offline.")
            } else {
                ChatOutcome.Success(sampleReply("Real backend answer for: $msg"))
            }
        }

        vm.sendPrompt("Is this OTP scam real?")
        advanceUntilIdle()
        assertEquals(1, vm.uiState.value.messages.size) // User bubble only, zero fake reply.
        assertTrue(vm.uiState.value.isOffline)
        assertNotNull(vm.uiState.value.lastFailedPrompt)

        vm.retryLastFailed()
        advanceUntilIdle()
        assertEquals(2, vm.uiState.value.messages.size)
        assertFalse(vm.uiState.value.isOffline)
        assertNull(vm.uiState.value.errorMessage)
        assertEquals(2, calls)
    }

    @Test
    fun sendNewMessageAfterFailure_dropsFailedTurnWithoutConsecutiveUserHistoryOrLosingPriorTurns() =
        runTest(testDispatcher) {
            val recordedHistories = mutableListOf<List<Pair<String, String>>>()
            var call = 0
            val vm = ChatViewModel { msg, history ->
                recordedHistories.add(history.map { it.role to it.content })
                call++
                if (call == 2) {
                    ChatOutcome.Offline("Offline")
                } else {
                    ChatOutcome.Success(sampleReply("Reply:$msg"))
                }
            }

            // 1. Successful turn.
            vm.sendPrompt("First")
            advanceUntilIdle()
            assertEquals(2, vm.uiState.value.messages.size)

            // 2. Failed turn leaves visible user bubble for retry.
            vm.sendPrompt("Second")
            advanceUntilIdle()
            assertEquals(3, vm.uiState.value.messages.size)
            assertEquals("Second", vm.uiState.value.lastFailedPrompt)

            // 3. New prompt after failure drops unanswered "Second" so history strictly alternates.
            vm.sendPrompt("Third")
            advanceUntilIdle()
            assertEquals(
                listOf("user" to "First", "assistant" to "Reply:First"),
                recordedHistories[2],
            )
            assertEquals(
                listOf("First", "Reply:First", "Third", "Reply:Third"),
                vm.uiState.value.messages.map { it.text },
            )
        }

    @Test
    fun blankWhitespaceIgnored_andDuplicateSubmissionsPreventedWhileSending() = runTest(testDispatcher) {
        val gate = CompletableDeferred<Unit>()
        var calls = 0
        val vm = ChatViewModel { msg, _ ->
            calls++
            gate.await()
            ChatOutcome.Success(sampleReply("Ok:$msg"))
        }

        vm.sendPrompt("   ")
        vm.onInputChanged("   ")
        vm.sendCurrentInput()
        advanceUntilIdle()
        assertEquals(0, calls)
        assertTrue(vm.uiState.value.messages.isEmpty())

        vm.sendPrompt("Hello")
        vm.sendPrompt("Duplicate")
        vm.sendCurrentInput()
        advanceUntilIdle()
        assertEquals(1, calls)
        assertTrue(vm.uiState.value.isSending)

        gate.complete(Unit)
        advanceUntilIdle()
        assertFalse(vm.uiState.value.isSending)
        assertEquals(2, vm.uiState.value.messages.size)
    }

    @Test
    fun emojiAtLengthBoundary_isAcceptedAndSentIntactWithoutSplittingSurrogate() = runTest(testDispatcher) {
        var sentText = ""
        val vm = ChatViewModel { msg, _ ->
            sentText = msg
            ChatOutcome.Success(sampleReply("Safe!"))
        }
        val emoji = "\uD83D\uDEE1"
        val exact1000 = "x".repeat(999) + emoji
        vm.onInputChanged(exact1000)
        assertEquals(exact1000, vm.uiState.value.input)

        // 1001 code points must be rejected without corrupting existing input.
        vm.onInputChanged(exact1000 + "z")
        assertEquals(exact1000, vm.uiState.value.input)

        vm.sendCurrentInput()
        advanceUntilIdle()
        assertEquals(exact1000, sentText)
    }

    private fun sampleReply(text: String) = ChatReply(
        reply = text,
        topic = "scams_phishing",
        nextSteps = listOf("Verify independently."),
        officialContacts = emptyList(),
        suggestedQuestions = emptyList(),
        detectedLanguage = "en",
        isRomanized = false,
        emergencyGuidanceIncluded = false,
        analysisProvider = "rule_based",
        isFallback = false,
        disclaimer = "Educational guidance.",
    )
}
