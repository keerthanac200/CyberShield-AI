package com.cybershield.browser.ui.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.cybershield.browser.R
import com.cybershield.browser.data.ReportDetail
import com.cybershield.browser.data.ScanAction
import com.cybershield.browser.ui.ReportsUiState
import com.cybershield.browser.ui.theme.CyberShieldTheme
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

private val LOCAL_TIMESTAMP_FORMATTER: DateTimeFormatter =
    DateTimeFormatter.ofPattern("dd MMM yyyy, hh:mm a", Locale.getDefault())

internal fun formatReportTimestamp(isoTimestamp: String): String {
    return try {
        val instant = Instant.parse(isoTimestamp)
        LOCAL_TIMESTAMP_FORMATTER.format(instant.atZone(ZoneId.systemDefault()))
    } catch (_: Exception) {
        try {
            val odt = java.time.OffsetDateTime.parse(isoTimestamp)
            LOCAL_TIMESTAMP_FORMATTER.format(odt.atZoneSameInstant(ZoneId.systemDefault()))
        } catch (_: Exception) {
            isoTimestamp
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ReportDetailView(
    state: ReportsUiState,
    onBack: () -> Unit,
    onRetry: () -> Unit,
    onRequestDelete: (String) -> Unit,
    onCancelDelete: () -> Unit,
    onConfirmDelete: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val semantic = CyberShieldTheme.colors

    Surface(
        color = MaterialTheme.colorScheme.background,
        modifier = modifier.fillMaxSize(),
    ) {
        Column(modifier = Modifier.fillMaxSize()) {
            Surface(
                color = MaterialTheme.colorScheme.surface,
                tonalElevation = 1.dp,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 4.dp, vertical = 6.dp),
                ) {
                    IconButton(onClick = onBack) {
                        Icon(
                            painter = painterResource(R.drawable.ic_arrow_back),
                            contentDescription = stringResource(R.string.cd_back),
                        )
                    }
                    Text(
                        text = stringResource(R.string.report_detail_title),
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold,
                        modifier = Modifier.weight(1f),
                    )
                }
            }
            HorizontalDivider(thickness = 0.6.dp, color = semantic.subtleBorder)

            when {
                state.isLoadingDetail -> {
                    Column(
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.Center,
                        modifier = Modifier.fillMaxSize(),
                    ) {
                        BrandedLoadingIndicator(
                            message = stringResource(R.string.report_detail_loading),
                            logoHeight = 46.dp,
                        )
                    }
                }

                state.detailError != null -> {
                    Column(
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.Center,
                        modifier = Modifier
                            .fillMaxSize()
                            .padding(24.dp),
                    ) {
                        Text(
                            text = if (state.detailOffline) {
                                stringResource(R.string.reports_offline_title)
                            } else {
                                stringResource(R.string.reports_error_title)
                            },
                            style = MaterialTheme.typography.titleMedium,
                            fontWeight = FontWeight.SemiBold,
                            textAlign = TextAlign.Center,
                        )
                        Spacer(modifier = Modifier.height(8.dp))
                        Text(
                            text = state.detailError,
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            textAlign = TextAlign.Center,
                        )
                        Spacer(modifier = Modifier.height(16.dp))
                        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            OutlinedButton(onClick = onBack) {
                                Text(text = stringResource(R.string.cd_back))
                            }
                            Button(onClick = onRetry) {
                                Text(text = stringResource(R.string.action_retry))
                            }
                        }
                    }
                }

                state.selectedDetail != null -> {
                    val detail = state.selectedDetail
                    val scrollState = rememberScrollState()
                    LaunchedEffect(detail.id) { scrollState.scrollTo(0) }

                    Column(
                        modifier = Modifier
                            .fillMaxSize()
                            .verticalScroll(scrollState)
                            .padding(horizontal = 16.dp, vertical = 16.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        ReportDetailHeaderCard(detail = detail)

                        Surface(
                            shape = RoundedCornerShape(16.dp),
                            color = semantic.cardElevated,
                            border = BorderStroke(0.8.dp, semantic.subtleBorder),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Column(modifier = Modifier.padding(14.dp)) {
                                Text(
                                    text = stringResource(R.string.label_report_summary),
                                    style = MaterialTheme.typography.titleSmall,
                                )
                                Spacer(modifier = Modifier.height(6.dp))
                                Text(
                                    text = detail.targetSummary,
                                    style = MaterialTheme.typography.bodyMedium,
                                    fontWeight = FontWeight.Medium,
                                )
                                Spacer(modifier = Modifier.height(8.dp))
                                Text(
                                    text = detail.explanation,
                                    style = MaterialTheme.typography.bodyMedium,
                                )
                            }
                        }

                        ReportMetadataCard(detail = detail)

                        val hasStructuredEvidence = detail.confirmedThreats.isNotEmpty() ||
                            detail.suspiciousCharacteristics.isNotEmpty() ||
                            detail.informationalObservations.isNotEmpty()

                        if (hasStructuredEvidence) {
                            if (detail.confirmedThreats.isNotEmpty()) {
                                EvidenceListCard(
                                    title = stringResource(R.string.label_confirmed_threats),
                                    items = detail.confirmedThreats,
                                    containerColor = semantic.dangerContainer,
                                    contentColor = semantic.danger,
                                )
                            }
                            if (detail.suspiciousCharacteristics.isNotEmpty()) {
                                EvidenceListCard(
                                    title = stringResource(R.string.label_suspicious_characteristics),
                                    items = detail.suspiciousCharacteristics,
                                    containerColor = semantic.warningContainer,
                                    contentColor = semantic.warning,
                                )
                            }
                            if (detail.informationalObservations.isNotEmpty()) {
                                EvidenceListCard(
                                    title = stringResource(R.string.label_informational_observations),
                                    items = detail.informationalObservations,
                                    containerColor = semantic.cardElevated,
                                    contentColor = MaterialTheme.colorScheme.onSurface,
                                )
                            }
                        } else if (detail.suspiciousIndicators.isNotEmpty()) {
                            EvidenceListCard(
                                title = stringResource(R.string.label_indicators),
                                items = detail.suspiciousIndicators,
                                containerColor = semantic.warningContainer,
                                contentColor = semantic.warning,
                            )
                        }

                        if (detail.recommendedActions.isNotEmpty()) {
                            EvidenceListCard(
                                title = stringResource(R.string.label_recommended_actions),
                                items = detail.recommendedActions,
                                containerColor = semantic.cardElevated,
                                contentColor = MaterialTheme.colorScheme.onSurface,
                            )
                        }

                        Spacer(modifier = Modifier.height(4.dp))

                        Button(
                            onClick = { onRequestDelete(detail.id) },
                            enabled = !state.isDeleting,
                            colors = ButtonDefaults.buttonColors(
                                containerColor = semantic.danger,
                                contentColor = MaterialTheme.colorScheme.onError,
                            ),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Text(
                                text = if (state.isDeleting) {
                                    "Deleting…"
                                } else {
                                    stringResource(R.string.action_delete_report)
                                },
                            )
                        }

                        Text(
                            text = detail.disclaimer,
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            textAlign = TextAlign.Center,
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(vertical = 8.dp),
                        )
                    }
                }
            }
        }
    }

    if (state.pendingDeleteReportId != null) {
        AlertDialog(
            onDismissRequest = onCancelDelete,
            title = { Text(text = stringResource(R.string.delete_report_dialog_title)) },
            text = { Text(text = stringResource(R.string.delete_report_dialog_body)) },
            confirmButton = {
                TextButton(
                    onClick = onConfirmDelete,
                    enabled = !state.isDeleting,
                ) {
                    Text(
                        text = if (state.isDeleting) "Deleting…" else stringResource(R.string.action_delete),
                        color = semantic.danger,
                    )
                }
            },
            dismissButton = {
                TextButton(
                    onClick = onCancelDelete,
                    enabled = !state.isDeleting,
                ) {
                    Text(text = stringResource(R.string.action_cancel))
                }
            },
        )
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun ReportDetailHeaderCard(detail: ReportDetail) {
    val semantic = CyberShieldTheme.colors
    val riskLabel = (detail.riskLevel ?: "unknown").uppercase()
    val riskColors = riskChipColors(detail.riskLevel)

    Surface(
        shape = RoundedCornerShape(16.dp),
        color = semantic.cardElevated,
        border = BorderStroke(0.8.dp, semantic.subtleBorder),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(modifier = Modifier.padding(14.dp)) {
            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Surface(color = riskColors.first, shape = RoundedCornerShape(12.dp)) {
                    Text(
                        text = if (detail.riskScore != null) "$riskLabel • ${detail.riskScore}/100" else riskLabel,
                        style = MaterialTheme.typography.labelMedium,
                        color = riskColors.second,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                    )
                }
                Surface(
                    color = MaterialTheme.colorScheme.secondaryContainer,
                    shape = RoundedCornerShape(12.dp),
                ) {
                    Text(
                        text = detail.analysisType.label,
                        style = MaterialTheme.typography.labelMedium,
                        color = MaterialTheme.colorScheme.onSecondaryContainer,
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                    )
                }
                detail.urlAction?.let { action ->
                    val label = when (action) {
                        ScanAction.ALLOW -> "Allowed"
                        ScanAction.WARN -> "Warning"
                        ScanAction.BLOCK -> "Blocked — not visited"
                    }
                    val container = when (action) {
                        ScanAction.ALLOW -> semantic.safeContainer
                        ScanAction.WARN -> semantic.warningContainer
                        ScanAction.BLOCK -> semantic.dangerContainer
                    }
                    val tint = when (action) {
                        ScanAction.ALLOW -> semantic.safe
                        ScanAction.WARN -> semantic.warning
                        ScanAction.BLOCK -> semantic.danger
                    }
                    Surface(color = container, shape = RoundedCornerShape(12.dp)) {
                        Text(
                            text = label,
                            style = MaterialTheme.typography.labelMedium,
                            color = tint,
                            fontWeight = FontWeight.SemiBold,
                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                        )
                    }
                }
            }
            Spacer(modifier = Modifier.height(8.dp))
            Text(
                text = formatReportTimestamp(detail.createdAt),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}

@Composable
private fun ReportMetadataCard(detail: ReportDetail) {
    val lines = buildList {
        detail.normalizedHost?.let { add("Host: $it") }
        detail.scheme?.let { add("Scheme: $it") }
        if (detail.hasQueryParams) add("Query parameters: Present (redacted before storage)")
        detail.filename?.let { add("File: $it") }
        detail.contentType?.let { add("Content type: $it") }
        detail.fileSizeBytes?.let { add("File size: $it bytes") }
        detail.detectedLanguage?.let { lang ->
            val label = if (detail.isRomanized) "$lang (Romanised)" else lang
            add("Detected language: $label")
        }
        if (detail.detectedLanguages.size > 1) {
            add("Languages: ${detail.detectedLanguages.joinToString(", ")}")
        }
        detail.analysisProvider?.let { provider ->
            val suffix = if (detail.isFallback) " (fallback)" else ""
            add("Analyzer: $provider$suffix")
        }
    }
    if (lines.isEmpty()) return

    val semantic = CyberShieldTheme.colors
    Surface(
        shape = RoundedCornerShape(16.dp),
        color = semantic.cardElevated,
        border = BorderStroke(0.8.dp, semantic.subtleBorder),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(modifier = Modifier.padding(14.dp)) {
            Text(
                text = stringResource(R.string.label_report_metadata),
                style = MaterialTheme.typography.titleSmall,
            )
            Spacer(modifier = Modifier.height(6.dp))
            lines.forEach { line ->
                Text(
                    text = line,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(vertical = 2.dp),
                )
            }
        }
    }
}

@Composable
private fun EvidenceListCard(
    title: String,
    items: List<String>,
    containerColor: androidx.compose.ui.graphics.Color,
    contentColor: androidx.compose.ui.graphics.Color,
) {
    Card(
        shape = RoundedCornerShape(16.dp),
        colors = CardDefaults.cardColors(containerColor = containerColor),
        border = BorderStroke(0.6.dp, CyberShieldTheme.colors.subtleBorder),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(modifier = Modifier.padding(14.dp)) {
            Text(
                text = title,
                style = MaterialTheme.typography.titleSmall,
                color = contentColor,
            )
            Spacer(modifier = Modifier.height(6.dp))
            items.forEach { item ->
                Text(
                    text = "• $item",
                    style = MaterialTheme.typography.bodySmall,
                    color = contentColor,
                    modifier = Modifier.padding(vertical = 2.dp),
                )
            }
        }
    }
}
