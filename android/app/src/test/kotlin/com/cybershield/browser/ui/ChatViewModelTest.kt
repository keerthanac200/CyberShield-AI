package com.cybershield.browser.ui

import com.cybershield.browser.data.ChatOutcome
import com.cybershield.browser.data.ChatReply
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
