package com.cybershield.browser.ui.components

import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.FilledIconButton
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.SuggestionChip
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.cybershield.browser.R
import com.cybershield.browser.ui.ChatMessageItem
import com.cybershield.browser.ui.ChatUiState
import com.cybershield.browser.ui.theme.CyberShieldTheme

private val STARTER_PROMPTS = listOf(
    "Someone is asking for my OTP. What should I do?",
    "An internship offer asked for a registration fee. Is it a scam?",
    "I received a suspicious link. How do I check it safely?",
    "I transferred money to a scammer. What should I do now?",
)

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun AssistantScreen(
    state: ChatUiState,
    onInputChanged: (String) -> Unit,
    onSend: () -> Unit,
    onPromptClick: (String) -> Unit,
    onRetry: () -> Unit,
    onClear: () -> Unit,
    onDismissError: () -> Unit,
    onOpenSafeUrl: (String) -> Unit = {},
    modifier: Modifier = Modifier,
) {
    val listState = rememberLazyListState()
    LaunchedEffect(state.messages.size, state.isSending) {
        val lastIndex = state.messages.size + if (state.isSending) 0 else -1
        if (lastIndex >= 0) {
            listState.animateScrollToItem(lastIndex)
        }
    }

    Surface(
        color = MaterialTheme.colorScheme.background,
        modifier = modifier.fillMaxSize(),
    ) {
        Column(modifier = Modifier.fillMaxSize()) {
            // Header
            Surface(
                color = MaterialTheme.colorScheme.surface,
                tonalElevation = 1.dp,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp, vertical = 12.dp),
                ) {
                    CyberShieldLogoMark(height = 30.dp, contentDescription = null)
                    Spacer(modifier = Modifier.size(10.dp))
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = stringResource(R.string.assistant_title),
                            style = MaterialTheme.typography.titleMedium,
                            fontWeight = FontWeight.Bold,
                        )
                        Text(
                            text = stringResource(R.string.assistant_subtitle),
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                    if (state.messages.isNotEmpty()) {
                        IconButton(onClick = onClear, enabled = !state.isSending) {
                            Icon(
                                painter = painterResource(R.drawable.ic_refresh),
                                contentDescription = stringResource(R.string.cd_new_chat),
                            )
                        }
                    }
                }
            }
            HorizontalDivider(thickness = 0.6.dp, color = CyberShieldTheme.colors.subtleBorder)

            // Safety reminder banner (never share OTPs/passwords/PINs/CVVs)
            Surface(
                color = CyberShieldTheme.colors.warningContainer,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text(
                    text = stringResource(R.string.assistant_privacy_banner),
                    style = MaterialTheme.typography.bodySmall,
                    color = CyberShieldTheme.colors.warning,
                    modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
                )
            }

            // Conversation list or empty state
            LazyColumn(
                state = listState,
                contentPadding = PaddingValues(horizontal = 16.dp, vertical = 16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth(),
            ) {
                if (state.messages.isEmpty() && !state.isSending) {
                    item(key = "assistant_empty") {
                        Column(
                            horizontalAlignment = Alignment.CenterHorizontally,
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(vertical = 20.dp),
                        ) {
                            CyberShieldLogoMark(height = 56.dp, contentDescription = null)
                            Spacer(modifier = Modifier.height(14.dp))
                            Text(
                                text = stringResource(R.string.assistant_empty_title),
                                style = MaterialTheme.typography.titleMedium,
                                fontWeight = FontWeight.SemiBold,
                                textAlign = TextAlign.Center,
                            )
                            Spacer(modifier = Modifier.height(6.dp))
                            Text(
                                text = stringResource(R.string.assistant_empty_body),
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                textAlign = TextAlign.Center,
                            )
                            Spacer(modifier = Modifier.height(20.dp))
                            Text(
                                text = stringResource(R.string.assistant_try_asking),
                                style = MaterialTheme.typography.labelMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                            Spacer(modifier = Modifier.height(8.dp))
                            Column(
                                verticalArrangement = Arrangement.spacedBy(8.dp),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                STARTER_PROMPTS.forEach { prompt ->
                                    InteractiveGlowCard(
                                        onClick = { onPromptClick(prompt) },
                                        shape = RoundedCornerShape(14.dp),
                                        modifier = Modifier.fillMaxWidth(),
                                    ) {
                                        Text(
                                            text = prompt,
                                            style = MaterialTheme.typography.bodySmall,
                                            color = MaterialTheme.colorScheme.onSurface,
                                            modifier = Modifier.padding(horizontal = 14.dp, vertical = 12.dp),
                                        )
                                    }
                                }
                            }
                        }
                    }
                } else {
                    items(items = state.messages, key = { it.id }) { item ->
                        ChatBubble(
                            item = item,
                            onSuggestedQuestionClick = onPromptClick,
                            onOpenSafeUrl = onOpenSafeUrl,
                        )
                    }
                }

                if (state.isSending) {
                    item(key = "assistant_loading") {
                        BrandedLoadingIndicator(
                            message = stringResource(R.string.assistant_loading),
                            logoHeight = 40.dp,
                        )
                    }
                }
            }

            // Error / offline banner with retry
            state.errorMessage?.let { err ->
                Surface(
                    color = CyberShieldTheme.colors.dangerContainer,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 14.dp, vertical = 10.dp),
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = if (state.isOffline) {
                                    stringResource(R.string.reports_offline_title)
                                } else {
                                    stringResource(R.string.assistant_error_title)
                                },
                                style = MaterialTheme.typography.labelMedium,
                                color = CyberShieldTheme.colors.danger,
                                fontWeight = FontWeight.SemiBold,
                            )
                            Text(
                                text = err,
                                style = MaterialTheme.typography.bodySmall,
                                color = CyberShieldTheme.colors.danger,
                            )
                        }
                        Spacer(modifier = Modifier.size(8.dp))
                        if (state.lastFailedPrompt != null) {
                            OutlinedButton(
                                onClick = onRetry,
                                contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp),
                            ) {
                                Text(text = stringResource(R.string.action_retry))
                            }
                        } else {
                            IconButton(onClick = onDismissError) {
                                Icon(
                                    painter = painterResource(R.drawable.ic_close),
                                    contentDescription = stringResource(R.string.cd_dismiss_notice),
                                )
                            }
                        }
                    }
                }
            }

            // Input bar
            Surface(
                color = MaterialTheme.colorScheme.surface,
                tonalElevation = 2.dp,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 12.dp, vertical = 10.dp),
                ) {
                    OutlinedTextField(
                        value = state.input,
                        onValueChange = onInputChanged,
                        placeholder = {
                            Text(
                                text = stringResource(R.string.assistant_input_placeholder),
                                style = MaterialTheme.typography.bodyMedium,
                            )
                        },
                        maxLines = 3,
                        enabled = !state.isSending,
                        keyboardOptions = KeyboardOptions(imeAction = ImeAction.Send),
                        keyboardActions = KeyboardActions(onSend = { onSend() }),
                        shape = RoundedCornerShape(24.dp),
                        colors = OutlinedTextFieldDefaults.colors(
                            focusedBorderColor = MaterialTheme.colorScheme.primary,
                            unfocusedBorderColor = CyberShieldTheme.colors.subtleBorder,
                        ),
                        modifier = Modifier.weight(1f),
                    )
                    FilledIconButton(
                        onClick = onSend,
                        enabled = !state.isSending && state.input.isNotBlank(),
                        modifier = Modifier.size(48.dp),
                    ) {
                        Icon(
                            painter = painterResource(R.drawable.ic_send),
                            contentDescription = stringResource(R.string.cd_send_message),
                        )
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun ChatBubble(
    item: ChatMessageItem,
    onSuggestedQuestionClick: (String) -> Unit,
    onOpenSafeUrl: (String) -> Unit,
) {
    val context = LocalContext.current
    Column(
        horizontalAlignment = if (item.isUser) Alignment.End else Alignment.Start,
        modifier = Modifier.fillMaxWidth(),
    ) {
        Surface(
            color = if (item.isUser) {
                MaterialTheme.colorScheme.primary
            } else {
                CyberShieldTheme.colors.cardElevated
            },
            shape = RoundedCornerShape(
                topStart = 18.dp,
                topEnd = 18.dp,
                bottomStart = if (item.isUser) 18.dp else 4.dp,
                bottomEnd = if (item.isUser) 4.dp else 18.dp,
            ),
            border = if (item.isUser) {
                null
            } else {
                BorderStroke(0.8.dp, CyberShieldTheme.colors.subtleBorder)
            },
            modifier = Modifier.widthIn(max = 310.dp),
        ) {
            Column(modifier = Modifier.padding(14.dp)) {
                Text(
                    text = item.text,
                    style = MaterialTheme.typography.bodyMedium,
                    color = if (item.isUser) {
                        MaterialTheme.colorScheme.onPrimary
                    } else {
                        MaterialTheme.colorScheme.onSurface
                    },
                )

                val meta = item.replyMeta
                if (meta != null) {
                    if (meta.nextSteps.isNotEmpty()) {
                        Spacer(modifier = Modifier.height(10.dp))
                        Text(
                            text = stringResource(R.string.label_recommended_actions),
                            style = MaterialTheme.typography.labelMedium,
                            fontWeight = FontWeight.SemiBold,
                            color = MaterialTheme.colorScheme.primary,
                        )
                        Spacer(modifier = Modifier.height(4.dp))
                        meta.nextSteps.forEach { step ->
                            Text(
                                text = "• $step",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurface,
                                modifier = Modifier.padding(vertical = 1.dp),
                            )
                        }
                    }

                    if (meta.officialContacts.isNotEmpty()) {
                        Spacer(modifier = Modifier.height(10.dp))
                        Card(
                            colors = CardDefaults.cardColors(
                                containerColor = CyberShieldTheme.colors.dangerContainer,
                            ),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Column(modifier = Modifier.padding(10.dp)) {
                                Text(
                                    text = stringResource(R.string.emergency_help_title),
                                    style = MaterialTheme.typography.labelMedium,
                                    fontWeight = FontWeight.SemiBold,
                                    color = CyberShieldTheme.colors.danger,
                                )
                                Spacer(modifier = Modifier.height(4.dp))
                                meta.officialContacts.forEach { res ->
                                    val safeUrl = res.url?.takeIf { it.startsWith("https://", ignoreCase = true) }
                                    val dialNumber = res.contact.filter(Char::isDigit).takeIf {
                                        it.length in 3..15 && res.contact.all { ch -> ch.isDigit() || ch == '-' || ch == ' ' || ch == '+' }
                                    }
                                    val clickAction: (() -> Unit)? = when {
                                        safeUrl != null -> { { onOpenSafeUrl(safeUrl) } }
                                        dialNumber != null -> {
                                            {
                                                try {
                                                    context.startActivity(
                                                        Intent(Intent.ACTION_DIAL, Uri.parse("tel:$dialNumber")),
                                                    )
                                                } catch (_: Exception) {
                                                }
                                            }
                                        }
                                        else -> null
                                    }
                                    Text(
                                        text = "${res.name}: ${res.contact}",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = CyberShieldTheme.colors.danger,
                                        fontWeight = FontWeight.Medium,
                                        modifier = if (clickAction != null) {
                                            Modifier
                                                .fillMaxWidth()
                                                .clickable(onClick = clickAction)
                                                .padding(vertical = 4.dp)
                                        } else {
                                            Modifier.padding(vertical = 2.dp)
                                        },
                                    )
                                }
                            }
                        }
                    }

                    Spacer(modifier = Modifier.height(8.dp))
                    Text(
                        text = buildString {
                            append(meta.topic.replace('_', ' ').replaceFirstChar(Char::uppercase))
                            append(" • ")
                            append(meta.analysisProvider)
                            if (meta.isFallback) append(" (fallback)")
                        },
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
        }

        val suggestions = item.replyMeta?.suggestedQuestions.orEmpty()
        if (suggestions.isNotEmpty()) {
            Spacer(modifier = Modifier.height(6.dp))
            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                suggestions.take(3).forEach { q ->
                    SuggestionChip(
                        onClick = { onSuggestedQuestionClick(q) },
                        label = {
                            Text(
                                text = q,
                                style = MaterialTheme.typography.labelSmall,
                            )
                        },
                    )
                }
            }
        }
    }
}
