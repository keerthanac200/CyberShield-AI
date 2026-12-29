package com.cybershield.browser.ui.components

import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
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
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.cybershield.browser.R
import com.cybershield.browser.data.AnalysisType
import com.cybershield.browser.data.ReportSummary
import com.cybershield.browser.data.ReportSummaryItem
import com.cybershield.browser.ui.ReportsUiState

private val RISK_LEVEL_FILTERS = listOf(
    null to "All",
    "low" to "Low",
    "medium" to "Medium",
    "high" to "High",
    "critical" to "Critical",
)

@Composable
internal fun riskChipColors(riskLevel: String?): Pair<Color, Color> {
    return when (riskLevel?.lowercase()) {
        "critical", "high" -> MaterialTheme.colorScheme.errorContainer to MaterialTheme.colorScheme.onErrorContainer
        "medium" -> Color(0xFFFFE0B2) to Color(0xFF7A3300)
        "low" -> Color(0xFFDCEFD8) to Color(0xFF1B5E20)
        else -> MaterialTheme.colorScheme.surfaceVariant to MaterialTheme.colorScheme.onSurfaceVariant
    }
}

@Composable
fun ReportsScreen(
    state: ReportsUiState,
    onClose: () -> Unit,
    onRefresh: () -> Unit,
    onSelectTypeFilter: (AnalysisType?) -> Unit,
    onSelectRiskFilter: (String?) -> Unit,
    onClearFilters: () -> Unit,
    onLoadMore: () -> Unit,
    onOpenReport: (String) -> Unit,
    onCloseDetail: () -> Unit,
    onRetryDetail: () -> Unit,
    onRequestDelete: (String) -> Unit,
    onCancelDelete: () -> Unit,
    onConfirmDelete: () -> Unit,
    onDismissStatus: () -> Unit,
    modifier: Modifier = Modifier,
) {
    if (state.selectedReportId != null) {
        ReportDetailView(
            state = state,
            onBack = onCloseDetail,
            onRetry = onRetryDetail,
            onRequestDelete = onRequestDelete,
            onCancelDelete = onCancelDelete,
            onConfirmDelete = onConfirmDelete,
            modifier = modifier,
        )
        return
    }

    Surface(
        color = MaterialTheme.colorScheme.background,
        modifier = modifier.fillMaxSize(),
    ) {
        Column(modifier = Modifier.fillMaxSize()) {
            Surface(
                color = MaterialTheme.colorScheme.surface,
                tonalElevation = 2.dp,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 4.dp, vertical = 6.dp),
                ) {
                    IconButton(onClick = onClose) {
                        Icon(
                            painter = painterResource(R.drawable.ic_arrow_back),
                            contentDescription = stringResource(R.string.cd_back),
                        )
                    }
                    Text(
                        text = stringResource(R.string.reports_title),
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier.weight(1f),
                    )
                    IconButton(
                        onClick = onRefresh,
                        enabled = !state.isLoading && !state.isRefreshing,
                    ) {
                        Icon(
                            painter = painterResource(R.drawable.ic_refresh),
                            contentDescription = stringResource(R.string.cd_refresh),
                        )
                    }
                }
            }

            if (state.isRefreshing) {
                LinearProgressIndicator(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(3.dp),
                )
            } else {
                HorizontalDivider(thickness = 0.5.dp, color = MaterialTheme.colorScheme.outlineVariant)
            }

            state.statusMessage?.let { msg ->
                Surface(
                    color = if (state.isStatusError) {
                        MaterialTheme.colorScheme.errorContainer
                    } else {
                        MaterialTheme.colorScheme.secondaryContainer
                    },
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(start = 16.dp, end = 4.dp, top = 6.dp, bottom = 6.dp),
                    ) {
                        Text(
                            text = msg,
                            style = MaterialTheme.typography.bodySmall,
                            color = if (state.isStatusError) {
                                MaterialTheme.colorScheme.onErrorContainer
                            } else {
                                MaterialTheme.colorScheme.onSecondaryContainer
                            },
                            modifier = Modifier.weight(1f),
                        )
                        IconButton(onClick = onDismissStatus) {
                            Icon(
                                painter = painterResource(R.drawable.ic_close),
                                contentDescription = stringResource(R.string.cd_dismiss_notice),
                                modifier = Modifier.size(18.dp),
                            )
                        }
                    }
                }
            }

            LazyColumn(
                contentPadding = PaddingValues(horizontal = 16.dp, vertical = 14.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
                modifier = Modifier.fillMaxSize(),
            ) {
                state.summary?.let { summary ->
                    item(key = "summary_header") {
                        ReportsSummaryCard(summary = summary)
                    }
                }

                item(key = "filters") {
                    ReportsFiltersSection(
                        selectedType = state.selectedTypeFilter,
                        selectedRisk = state.selectedRiskFilter,
                        onSelectType = onSelectTypeFilter,
                        onSelectRisk = onSelectRiskFilter,
                    )
                }

                when {
                    state.isLoading -> {
                        item(key = "loading") {
                            Column(
                                horizontalAlignment = Alignment.CenterHorizontally,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(vertical = 48.dp),
                            ) {
                                CircularProgressIndicator()
                                Spacer(modifier = Modifier.height(12.dp))
                                Text(
                                    text = stringResource(R.string.reports_loading),
                                    style = MaterialTheme.typography.bodyMedium,
                                )
                            }
                        }
                    }

                    state.errorMessage != null && state.items.isEmpty() -> {
                        item(key = "error_state") {
                            ReportsStateCard(
                                title = if (state.isOffline) {
                                    stringResource(R.string.reports_offline_title)
                                } else {
                                    stringResource(R.string.reports_error_title)
                                },
                                body = state.errorMessage,
                                actionLabel = stringResource(R.string.action_retry),
                                onAction = onRefresh,
                            )
                        }
                    }

                    state.items.isEmpty() -> {
                        item(key = "empty_state") {
                            if (state.hasActiveFilters) {
                                ReportsStateCard(
                                    title = stringResource(R.string.reports_filtered_empty_title),
                                    body = stringResource(R.string.reports_filtered_empty_body),
                                    actionLabel = stringResource(R.string.action_clear_filters),
                                    onAction = onClearFilters,
                                )
                            } else {
                                ReportsStateCard(
                                    title = stringResource(R.string.reports_empty_title),
                                    body = stringResource(R.string.reports_empty_body),
                                    actionLabel = stringResource(R.string.action_retry),
                                    onAction = onRefresh,
                                )
                            }
                        }
                    }

                    else -> {
                        if (state.errorMessage != null) {
                            item(key = "inline_error") {
                                Card(
                                    colors = CardDefaults.cardColors(
                                        containerColor = MaterialTheme.colorScheme.errorContainer,
                                    ),
                                    modifier = Modifier.fillMaxWidth(),
                                ) {
                                    Row(
                                        verticalAlignment = Alignment.CenterVertically,
                                        modifier = Modifier.padding(12.dp),
                                    ) {
                                        Text(
                                            text = state.errorMessage,
                                            style = MaterialTheme.typography.bodySmall,
                                            color = MaterialTheme.colorScheme.onErrorContainer,
                                            modifier = Modifier.weight(1f),
                                        )
                                        OutlinedButton(onClick = onRefresh) {
                                            Text(text = stringResource(R.string.action_retry))
                                        }
                                    }
                                }
                            }
                        }

                        item(key = "results_count") {
                            Text(
                                text = "Showing ${state.items.size} of ${state.totalCount} saved reports",
                                style = MaterialTheme.typography.labelMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }

                        items(items = state.items, key = { it.id }) { item ->
                            ReportRowCard(
                                item = item,
                                onClick = { onOpenReport(item.id) },
                            )
                        }

                        if (state.isLoadingMore) {
                            item(key = "loading_more") {
                                Row(
                                    horizontalArrangement = Arrangement.Center,
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(vertical = 12.dp),
                                ) {
                                    CircularProgressIndicator(modifier = Modifier.size(24.dp))
                                }
                            }
                        } else if (state.canLoadMore) {
                            item(key = "load_more") {
                                OutlinedButton(
                                    onClick = onLoadMore,
                                    modifier = Modifier.fillMaxWidth(),
                                ) {
                                    Text(text = stringResource(R.string.action_load_more))
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun ReportsSummaryCard(summary: ReportSummary) {
    val urlCount = summary.byType["url"] ?: 0
    val msgCount = summary.byType["message"] ?: 0
    val shotCount = summary.byType["screenshot"] ?: 0

    Card(
        colors = CardDefaults.cardColors(
            containerColor = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.55f),
        ),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(modifier = Modifier.padding(14.dp)) {
            Row(
                horizontalArrangement = Arrangement.SpaceBetween,
                modifier = Modifier.fillMaxWidth(),
            ) {
                SummaryStat("Total", summary.totalReports)
                SummaryStat("URLs", urlCount)
                SummaryStat("Messages", msgCount)
                SummaryStat("Screenshots", shotCount)
            }
            if (summary.byRiskLevel.isNotEmpty()) {
                Spacer(modifier = Modifier.height(10.dp))
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    listOf("critical", "high", "medium", "low").forEach { level ->
                        val count = summary.byRiskLevel[level] ?: 0
                        if (count > 0) {
                            val colors = riskChipColors(level)
                            Surface(
                                color = colors.first,
                                shape = RoundedCornerShape(12.dp),
                            ) {
                                Text(
                                    text = "${level.uppercase()}: $count",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = colors.second,
                                    fontWeight = FontWeight.Medium,
                                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp),
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun SummaryStat(label: String, value: Int) {
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        Text(
            text = value.toString(),
            style = MaterialTheme.typography.titleLarge,
            fontWeight = FontWeight.SemiBold,
        )
        Text(
            text = label,
            style = MaterialTheme.typography.labelSmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}

@Composable
private fun ReportsFiltersSection(
    selectedType: AnalysisType?,
    selectedRisk: String?,
    onSelectType: (AnalysisType?) -> Unit,
    onSelectRisk: (String?) -> Unit,
) {
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Text(
            text = stringResource(R.string.label_filter_type),
            style = MaterialTheme.typography.labelMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        Row(
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            modifier = Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState()),
        ) {
            FilterChip(
                selected = selectedType == null,
                onClick = { onSelectType(null) },
                label = { Text(text = "All") },
            )
            AnalysisType.entries.forEach { type ->
                FilterChip(
                    selected = selectedType == type,
                    onClick = { onSelectType(type) },
                    label = { Text(text = type.label) },
                )
            }
        }

        Text(
            text = stringResource(R.string.label_filter_risk),
            style = MaterialTheme.typography.labelMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        Row(
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            modifier = Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState()),
        ) {
            RISK_LEVEL_FILTERS.forEach { (value, label) ->
                FilterChip(
                    selected = selectedRisk == value,
                    onClick = { onSelectRisk(value) },
                    label = { Text(text = label) },
                )
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun ReportRowCard(
    item: ReportSummaryItem,
    onClick: () -> Unit,
) {
    val riskColors = riskChipColors(item.riskLevel)
    val riskLabel = (item.riskLevel ?: "unknown").uppercase()

    Card(
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        elevation = CardDefaults.cardElevation(defaultElevation = 1.dp),
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick),
    ) {
        Column(modifier = Modifier.padding(14.dp)) {
            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Surface(
                    color = riskColors.first,
                    shape = RoundedCornerShape(12.dp),
                ) {
                    Text(
                        text = if (item.riskScore != null) "$riskLabel ${item.riskScore}/100" else riskLabel,
                        style = MaterialTheme.typography.labelSmall,
                        color = riskColors.second,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp),
                    )
                }
                Surface(
                    color = MaterialTheme.colorScheme.secondaryContainer,
                    shape = RoundedCornerShape(12.dp),
                ) {
                    Text(
                        text = item.analysisType.label,
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSecondaryContainer,
                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp),
                    )
                }
                item.urlAction?.let { action ->
                    Surface(
                        color = MaterialTheme.colorScheme.surfaceVariant,
                        shape = RoundedCornerShape(12.dp),
                    ) {
                        Text(
                            text = action.name,
                            style = MaterialTheme.typography.labelSmall,
                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp),
                        )
                    }
                }
                item.detectedLanguage?.let { lang ->
                    Surface(
                        color = MaterialTheme.colorScheme.surfaceVariant,
                        shape = RoundedCornerShape(12.dp),
                    ) {
                        Text(
                            text = lang.uppercase(),
                            style = MaterialTheme.typography.labelSmall,
                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp),
                        )
                    }
                }
            }

            Spacer(modifier = Modifier.height(8.dp))

            Text(
                text = item.targetSummary,
                style = MaterialTheme.typography.bodyMedium,
                fontWeight = FontWeight.Medium,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )

            Spacer(modifier = Modifier.height(6.dp))

            Row(
                horizontalArrangement = Arrangement.SpaceBetween,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text(
                    text = formatReportTimestamp(item.createdAt),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                item.analysisProvider?.let { provider ->
                    Text(
                        text = if (item.isFallback) "$provider (fallback)" else provider,
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
        }
    }
}

@Composable
private fun ReportsStateCard(
    title: String,
    body: String,
    actionLabel: String,
    onAction: () -> Unit,
) {
    Card(
        colors = CardDefaults.cardColors(
            containerColor = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.45f),
        ),
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 12.dp),
    ) {
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            modifier = Modifier
                .fillMaxWidth()
                .padding(24.dp),
        ) {
            Text(
                text = title,
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.SemiBold,
                textAlign = TextAlign.Center,
            )
            Spacer(modifier = Modifier.height(6.dp))
            Text(
                text = body,
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                textAlign = TextAlign.Center,
            )
            Spacer(modifier = Modifier.height(14.dp))
            Button(onClick = onAction) {
                Text(text = actionLabel)
            }
        }
    }
}
