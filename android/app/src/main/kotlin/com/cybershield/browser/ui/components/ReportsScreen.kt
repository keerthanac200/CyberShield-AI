package com.cybershield.browser.ui.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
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
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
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
import com.cybershield.browser.data.ScanAction
import com.cybershield.browser.ui.ReportsUiState
import com.cybershield.browser.ui.theme.CyberShieldTheme

private val RISK_LEVEL_FILTERS = listOf(
    null to "All",
    "low" to "Low",
    "medium" to "Medium",
    "high" to "High",
    "critical" to "Critical",
)

@Composable
internal fun riskChipColors(riskLevel: String?): Pair<Color, Color> {
    val semantic = CyberShieldTheme.colors
    return when (riskLevel?.lowercase()) {
        "critical", "high" -> semantic.dangerContainer to semantic.danger
        "medium" -> semantic.warningContainer to semantic.warning
        "low" -> semantic.safeContainer to semantic.safe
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
    showBackButton: Boolean = false,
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
                        .padding(horizontal = if (showBackButton) 4.dp else 16.dp, vertical = 10.dp),
                ) {
                    if (showBackButton) {
                        IconButton(onClick = onClose) {
                            Icon(
                                painter = painterResource(R.drawable.ic_arrow_back),
                                contentDescription = stringResource(R.string.cd_back),
                            )
                        }
                    } else {
                        CyberShieldLogoMark(height = 28.dp, contentDescription = null)
                        Spacer(modifier = Modifier.width(10.dp))
                    }
                    Text(
                        text = stringResource(R.string.reports_title),
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold,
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
                HorizontalDivider(thickness = 0.6.dp, color = semantic.subtleBorder)
            }

            state.statusMessage?.let { msg ->
                Surface(
                    color = if (state.isStatusError) semantic.dangerContainer else MaterialTheme.colorScheme.secondaryContainer,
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
                            color = if (state.isStatusError) semantic.danger else MaterialTheme.colorScheme.onSecondaryContainer,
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
                            BrandedLoadingIndicator(
                                message = stringResource(R.string.reports_loading),
                                logoHeight = 46.dp,
                                modifier = Modifier.padding(vertical = 24.dp),
                            )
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
                                    colors = CardDefaults.cardColors(containerColor = semantic.dangerContainer),
                                    modifier = Modifier.fillMaxWidth(),
                                ) {
                                    Row(
                                        verticalAlignment = Alignment.CenterVertically,
                                        modifier = Modifier.padding(12.dp),
                                    ) {
                                        Text(
                                            text = state.errorMessage,
                                            style = MaterialTheme.typography.bodySmall,
                                            color = semantic.danger,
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
                                text = "Showing ${state.items.size} of ${state.totalCount} saved records",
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
    val semantic = CyberShieldTheme.colors
    val urlCount = summary.byType["url"] ?: 0
    val msgCount = summary.byType["message"] ?: 0
    val shotCount = summary.byType["screenshot"] ?: 0

    Surface(
        shape = RoundedCornerShape(18.dp),
        color = semantic.cardElevated,
        border = BorderStroke(0.8.dp, semantic.subtleBorder),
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
            Spacer(modifier = Modifier.height(10.dp))
            val averageRiskText = summary.averageRiskScore?.let {
                String.format(java.util.Locale.US, "%.1f/100", it)
            } ?: "—"
            Text(
                text = "${stringResource(R.string.stat_average_risk_score)}: $averageRiskText",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            if (summary.byRiskLevel.isNotEmpty()) {
                Spacer(modifier = Modifier.height(10.dp))
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    listOf("critical", "high", "medium", "low", "unclassified").forEach { level ->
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
            fontWeight = FontWeight.Bold,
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
    val semantic = CyberShieldTheme.colors
    val riskColors = riskChipColors(item.riskLevel)
    val riskLabel = (item.riskLevel ?: "unknown").uppercase()

    val actionStatusLabel = when (item.urlAction) {
        ScanAction.ALLOW -> "Allowed"
        ScanAction.WARN -> "Warning"
        ScanAction.BLOCK -> "Blocked — not visited"
        null -> item.analysisType.label
    }
    val actionIcon = when (item.urlAction) {
        ScanAction.ALLOW -> R.drawable.ic_check_circle
        ScanAction.WARN -> R.drawable.ic_warning
        ScanAction.BLOCK -> R.drawable.ic_block
        null -> R.drawable.ic_shield
    }
    val actionTint = when (item.urlAction) {
        ScanAction.ALLOW -> semantic.safe
        ScanAction.WARN -> semantic.warning
        ScanAction.BLOCK -> semantic.danger
        null -> MaterialTheme.colorScheme.primary
    }
    val actionContainer = when (item.urlAction) {
        ScanAction.ALLOW -> semantic.safeContainer
        ScanAction.WARN -> semantic.warningContainer
        ScanAction.BLOCK -> semantic.dangerContainer
        null -> MaterialTheme.colorScheme.primaryContainer
    }

    InteractiveGlowCard(
        onClick = onClick,
        shape = RoundedCornerShape(16.dp),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Row(
            verticalAlignment = Alignment.Top,
            modifier = Modifier.padding(14.dp),
        ) {
            Box(
                contentAlignment = Alignment.Center,
                modifier = Modifier
                    .size(38.dp)
                    .background(actionContainer, CircleShape),
            ) {
                Icon(
                    painter = painterResource(actionIcon),
                    contentDescription = actionStatusLabel,
                    tint = actionTint,
                    modifier = Modifier.size(20.dp),
                )
            }
            Spacer(modifier = Modifier.width(12.dp))
            Column(modifier = Modifier.weight(1f)) {
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    verticalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    Surface(color = riskColors.first, shape = RoundedCornerShape(10.dp)) {
                        Text(
                            text = if (item.riskScore != null) "$riskLabel ${item.riskScore}/100" else riskLabel,
                            style = MaterialTheme.typography.labelSmall,
                            color = riskColors.second,
                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp),
                        )
                    }
                    Surface(color = actionContainer, shape = RoundedCornerShape(10.dp)) {
                        Text(
                            text = actionStatusLabel,
                            style = MaterialTheme.typography.labelSmall,
                            color = actionTint,
                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp),
                        )
                    }
                    item.detectedLanguage?.let { lang ->
                        Surface(
                            color = MaterialTheme.colorScheme.surfaceVariant,
                            shape = RoundedCornerShape(10.dp),
                        ) {
                            Text(
                                text = lang.uppercase(),
                                style = MaterialTheme.typography.labelSmall,
                                modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp),
                            )
                        }
                    }
                }

                Spacer(modifier = Modifier.height(6.dp))

                Text(
                    text = item.targetSummary,
                    style = MaterialTheme.typography.bodyMedium,
                    fontWeight = FontWeight.Medium,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )

                Spacer(modifier = Modifier.height(4.dp))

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
}

@Composable
private fun ReportsStateCard(
    title: String,
    body: String,
    actionLabel: String,
    onAction: () -> Unit,
) {
    Surface(
        shape = RoundedCornerShape(18.dp),
        color = CyberShieldTheme.colors.cardElevated,
        border = BorderStroke(0.8.dp, CyberShieldTheme.colors.subtleBorder),
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 8.dp),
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
