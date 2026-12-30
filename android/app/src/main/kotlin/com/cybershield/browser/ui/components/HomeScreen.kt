package com.cybershield.browser.ui.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.cybershield.browser.R
import com.cybershield.browser.data.ReportSummaryItem
import com.cybershield.browser.data.ScanAction
import com.cybershield.browser.ui.ReportsUiState
import com.cybershield.browser.ui.theme.BrandBlueGlow
import com.cybershield.browser.ui.theme.CyberShieldTheme

@Composable
fun HomeScreen(
    reportsState: ReportsUiState,
    isDefaultBrowser: Boolean,
    onRequestDefaultBrowser: () -> Unit,
    onRefreshDashboard: () -> Unit,
    onOpenBrowser: () -> Unit,
    onOpenHistory: () -> Unit,
    onOpenAssistant: () -> Unit,
    onOpenSettings: () -> Unit,
    onOpenActivityDetail: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val semantic = CyberShieldTheme.colors

    Surface(
        color = MaterialTheme.colorScheme.background,
        modifier = modifier.fillMaxSize(),
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp, vertical = 14.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            // A. Header with exact approved logo + wordmark + settings button
            Row(
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier.fillMaxWidth(),
            ) {
                CyberShieldLogoMark(height = 38.dp, contentDescription = null)
                Spacer(modifier = Modifier.width(10.dp))
                Column(modifier = Modifier.weight(1f)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(
                            text = "CyberShield ",
                            style = MaterialTheme.typography.titleMedium,
                            fontWeight = FontWeight.Bold,
                            color = MaterialTheme.colorScheme.onBackground,
                        )
                        Text(
                            text = "AI",
                            style = MaterialTheme.typography.titleMedium,
                            fontWeight = FontWeight.Bold,
                            color = MaterialTheme.colorScheme.primary,
                        )
                    }
                    Text(
                        text = stringResource(R.string.app_tagline),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                IconButton(onClick = onRefreshDashboard, enabled = !reportsState.isDashboardLoading) {
                    Icon(
                        painter = painterResource(R.drawable.ic_refresh),
                        contentDescription = stringResource(R.string.cd_refresh),
                        tint = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                IconButton(onClick = onOpenSettings) {
                    Icon(
                        painter = painterResource(R.drawable.ic_settings),
                        contentDescription = stringResource(R.string.cd_settings),
                        tint = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }

            // B. Hero welcome / security card
            Surface(
                shape = RoundedCornerShape(22.dp),
                color = Color.Transparent,
                border = BorderStroke(1.dp, BrandBlueGlow.copy(alpha = 0.28f)),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(
                            brush = Brush.linearGradient(
                                colors = listOf(semantic.heroStart, semantic.heroEnd),
                            ),
                        )
                        .padding(20.dp),
                ) {
                    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            CyberShieldLogoMark(height = 56.dp, contentDescription = null)
                            Spacer(modifier = Modifier.width(14.dp))
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = stringResource(R.string.home_welcome_title),
                                    style = MaterialTheme.typography.titleLarge,
                                    color = Color.White,
                                )
                                Spacer(modifier = Modifier.height(3.dp))
                                Text(
                                    text = stringResource(R.string.home_welcome_subtitle),
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = Color.White.copy(alpha = 0.86f),
                                )
                            }
                        }
                        Button(
                            onClick = onOpenBrowser,
                            colors = ButtonDefaults.buttonColors(
                                containerColor = Color.White,
                                contentColor = semantic.heroStart,
                            ),
                            shape = RoundedCornerShape(14.dp),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Icon(
                                painter = painterResource(R.drawable.ic_globe),
                                contentDescription = null,
                                modifier = Modifier.size(18.dp),
                            )
                            Spacer(modifier = Modifier.width(8.dp))
                            Text(
                                text = stringResource(R.string.home_welcome_cta),
                                fontWeight = FontWeight.SemiBold,
                            )
                        }
                    }
                }
            }

            // C. Live Security Statistics (real backend data ONLY)
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    text = stringResource(R.string.home_stats_title),
                    style = MaterialTheme.typography.titleSmall,
                    color = MaterialTheme.colorScheme.onBackground,
                )

                when {
                    reportsState.isDashboardLoading && reportsState.dashboardStats == null -> {
                        Card(
                            shape = RoundedCornerShape(18.dp),
                            colors = CardDefaults.cardColors(containerColor = semantic.cardElevated),
                            border = BorderStroke(0.8.dp, semantic.subtleBorder),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            BrandedLoadingIndicator(
                                message = stringResource(R.string.home_stats_loading),
                                logoHeight = 42.dp,
                            )
                        }
                    }

                    reportsState.dashboardError != null && reportsState.dashboardStats == null -> {
                        Card(
                            shape = RoundedCornerShape(18.dp),
                            colors = CardDefaults.cardColors(containerColor = semantic.cardElevated),
                            border = BorderStroke(0.8.dp, semantic.warning.copy(alpha = 0.45f)),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Column(
                                horizontalAlignment = Alignment.CenterHorizontally,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(18.dp),
                            ) {
                                Text(
                                    text = if (reportsState.dashboardOffline) {
                                        stringResource(R.string.home_stats_offline)
                                    } else {
                                        stringResource(R.string.home_stats_error)
                                    },
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    textAlign = TextAlign.Center,
                                )
                                Spacer(modifier = Modifier.height(10.dp))
                                OutlinedButton(onClick = onRefreshDashboard) {
                                    Text(text = stringResource(R.string.action_retry))
                                }
                            }
                        }
                    }

                    else -> {
                        val stats = reportsState.dashboardStats
                        Row(
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            DashboardStatCard(
                                label = stringResource(R.string.stat_websites_scanned),
                                value = stats?.websitesScanned?.toString() ?: "—",
                                accent = MaterialTheme.colorScheme.primary,
                                container = MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.45f),
                                iconRes = R.drawable.ic_shield,
                                modifier = Modifier.weight(1f),
                            )
                            DashboardStatCard(
                                label = stringResource(R.string.stat_safe_websites),
                                value = stats?.lowRiskCount?.toString() ?: "—",
                                accent = semantic.safe,
                                container = semantic.safeContainer,
                                iconRes = R.drawable.ic_check_circle,
                                modifier = Modifier.weight(1f),
                            )
                        }
                        Row(
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            DashboardStatCard(
                                label = stringResource(R.string.stat_suspicious_websites),
                                value = stats?.mediumRiskCount?.toString() ?: "—",
                                accent = semantic.warning,
                                container = semantic.warningContainer,
                                iconRes = R.drawable.ic_warning,
                                modifier = Modifier.weight(1f),
                            )
                            DashboardStatCard(
                                label = stringResource(R.string.stat_blocked_threats),
                                value = stats?.highCriticalRiskCount?.toString() ?: "—",
                                accent = semantic.danger,
                                container = semantic.dangerContainer,
                                iconRes = R.drawable.ic_block,
                                modifier = Modifier.weight(1f),
                            )
                        }
                        if (stats != null) {
                            val avgText = stats.averageRiskScore?.let {
                                String.format(java.util.Locale.US, "%.1f/100", it)
                            } ?: "—"
                            Text(
                                text = "${stringResource(R.string.stat_average_risk_score)}: $avgText",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                    }
                }
            }

            // D. Quick Actions
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    text = stringResource(R.string.home_quick_actions_title),
                    style = MaterialTheme.typography.titleSmall,
                    color = MaterialTheme.colorScheme.onBackground,
                )
                Row(
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    QuickActionCard(
                        title = stringResource(R.string.qa_browse_title),
                        subtitle = stringResource(R.string.qa_browse_desc),
                        iconRes = R.drawable.ic_globe,
                        accent = MaterialTheme.colorScheme.primary,
                        onClick = onOpenBrowser,
                        modifier = Modifier.weight(1f),
                    )
                    QuickActionCard(
                        title = stringResource(R.string.qa_history_title),
                        subtitle = stringResource(R.string.qa_history_desc),
                        iconRes = R.drawable.ic_history,
                        accent = semantic.safe,
                        onClick = onOpenHistory,
                        modifier = Modifier.weight(1f),
                    )
                }
                Row(
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    QuickActionCard(
                        title = stringResource(R.string.qa_assistant_title),
                        subtitle = stringResource(R.string.qa_assistant_desc),
                        iconRes = R.drawable.ic_chat,
                        accent = MaterialTheme.colorScheme.tertiary,
                        onClick = onOpenAssistant,
                        modifier = Modifier.weight(1f),
                    )
                    QuickActionCard(
                        title = stringResource(R.string.qa_settings_title),
                        subtitle = stringResource(R.string.qa_settings_desc),
                        iconRes = R.drawable.ic_settings,
                        accent = MaterialTheme.colorScheme.secondary,
                        onClick = onOpenSettings,
                        modifier = Modifier.weight(1f),
                    )
                }
            }

            // E. Recent Security Activity (real URL records ONLY)
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text(
                        text = stringResource(R.string.home_recent_title),
                        style = MaterialTheme.typography.titleSmall,
                        color = MaterialTheme.colorScheme.onBackground,
                        modifier = Modifier.weight(1f),
                    )
                    if (reportsState.recentActivity.isNotEmpty()) {
                        TextButton(onClick = onOpenHistory) {
                            Text(text = stringResource(R.string.action_see_all_history))
                        }
                    }
                }

                when {
                    reportsState.isDashboardLoading && reportsState.recentActivity.isEmpty() -> {
                        Card(
                            shape = RoundedCornerShape(16.dp),
                            colors = CardDefaults.cardColors(containerColor = semantic.cardElevated),
                            border = BorderStroke(0.8.dp, semantic.subtleBorder),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Text(
                                text = stringResource(R.string.reports_loading),
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier.padding(16.dp),
                            )
                        }
                    }

                    reportsState.dashboardError != null && reportsState.recentActivity.isEmpty() -> {
                        Card(
                            shape = RoundedCornerShape(16.dp),
                            colors = CardDefaults.cardColors(containerColor = semantic.cardElevated),
                            border = BorderStroke(0.8.dp, semantic.subtleBorder),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Text(
                                text = reportsState.dashboardError,
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier.padding(16.dp),
                            )
                        }
                    }

                    reportsState.recentActivity.isEmpty() -> {
                        Card(
                            shape = RoundedCornerShape(16.dp),
                            colors = CardDefaults.cardColors(containerColor = semantic.cardElevated),
                            border = BorderStroke(0.8.dp, semantic.subtleBorder),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Column(
                                horizontalAlignment = Alignment.CenterHorizontally,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(20.dp),
                            ) {
                                Text(
                                    text = stringResource(R.string.home_recent_empty_title),
                                    style = MaterialTheme.typography.titleSmall,
                                    textAlign = TextAlign.Center,
                                )
                                Spacer(modifier = Modifier.height(4.dp))
                                Text(
                                    text = stringResource(R.string.home_recent_empty_body),
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    textAlign = TextAlign.Center,
                                )
                            }
                        }
                    }

                    else -> {
                        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            reportsState.recentActivity.forEach { item ->
                                RecentActivityRow(
                                    item = item,
                                    onClick = { onOpenActivityDetail(item.id) },
                                )
                            }
                        }
                    }
                }
            }

            // Default browser status card
            Card(
                shape = RoundedCornerShape(18.dp),
                colors = CardDefaults.cardColors(
                    containerColor = if (isDefaultBrowser) {
                        semantic.safeContainer
                    } else {
                        semantic.cardElevated
                    },
                ),
                border = BorderStroke(
                    0.8.dp,
                    if (isDefaultBrowser) semantic.safe.copy(alpha = 0.4f) else semantic.subtleBorder,
                ),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(modifier = Modifier.padding(16.dp)) {
                    Text(
                        text = stringResource(
                            if (isDefaultBrowser) {
                                R.string.default_browser_active_badge
                            } else {
                                R.string.default_browser_title
                            },
                        ),
                        style = MaterialTheme.typography.titleSmall,
                        color = if (isDefaultBrowser) semantic.safe else MaterialTheme.colorScheme.onSurface,
                    )
                    Spacer(modifier = Modifier.height(4.dp))
                    Text(
                        text = stringResource(
                            if (isDefaultBrowser) {
                                R.string.default_browser_active
                            } else {
                                R.string.default_browser_inactive
                            },
                        ),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    if (!isDefaultBrowser) {
                        Spacer(modifier = Modifier.height(10.dp))
                        OutlinedButton(
                            onClick = onRequestDefaultBrowser,
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Text(text = stringResource(R.string.action_set_default_browser))
                        }
                    }
                }
            }

            Spacer(modifier = Modifier.height(4.dp))
        }
    }
}

@Composable
private fun DashboardStatCard(
    label: String,
    value: String,
    accent: Color,
    container: Color,
    iconRes: Int,
    modifier: Modifier = Modifier,
) {
    Surface(
        shape = RoundedCornerShape(16.dp),
        color = CyberShieldTheme.colors.cardElevated,
        border = BorderStroke(0.8.dp, CyberShieldTheme.colors.subtleBorder),
        modifier = modifier,
    ) {
        Column(modifier = Modifier.padding(14.dp)) {
            Box(
                contentAlignment = Alignment.Center,
                modifier = Modifier
                    .size(34.dp)
                    .background(container, CircleShape),
            ) {
                Icon(
                    painter = painterResource(iconRes),
                    contentDescription = null,
                    tint = accent,
                    modifier = Modifier.size(18.dp),
                )
            }
            Spacer(modifier = Modifier.height(10.dp))
            Text(
                text = value,
                style = MaterialTheme.typography.headlineSmall,
                color = MaterialTheme.colorScheme.onSurface,
            )
            Spacer(modifier = Modifier.height(2.dp))
            Text(
                text = label,
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

@Composable
private fun QuickActionCard(
    title: String,
    subtitle: String,
    iconRes: Int,
    accent: Color,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    InteractiveGlowCard(
        onClick = onClick,
        modifier = modifier,
    ) {
        Column(modifier = Modifier.padding(14.dp)) {
            Box(
                contentAlignment = Alignment.Center,
                modifier = Modifier
                    .size(38.dp)
                    .background(accent.copy(alpha = 0.14f), RoundedCornerShape(12.dp)),
            ) {
                Icon(
                    painter = painterResource(iconRes),
                    contentDescription = null,
                    tint = accent,
                    modifier = Modifier.size(20.dp),
                )
            }
            Spacer(modifier = Modifier.height(10.dp))
            Text(
                text = title,
                style = MaterialTheme.typography.titleSmall,
                color = MaterialTheme.colorScheme.onSurface,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Spacer(modifier = Modifier.height(2.dp))
            Text(
                text = subtitle,
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

@Composable
private fun RecentActivityRow(
    item: ReportSummaryItem,
    onClick: () -> Unit,
) {
    val semantic = CyberShieldTheme.colors
    val (accent, container, iconRes, actionLabel) = when (item.urlAction) {
        ScanAction.BLOCK -> Quad(semantic.danger, semantic.dangerContainer, R.drawable.ic_block, "Blocked — not visited")
        ScanAction.WARN -> Quad(semantic.warning, semantic.warningContainer, R.drawable.ic_warning, "Warning")
        else -> Quad(semantic.safe, semantic.safeContainer, R.drawable.ic_check_circle, "Allowed")
    }

    InteractiveGlowCard(
        onClick = onClick,
        shape = RoundedCornerShape(14.dp),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            modifier = Modifier
                .fillMaxWidth()
                .padding(12.dp),
        ) {
            Box(
                contentAlignment = Alignment.Center,
                modifier = Modifier
                    .size(38.dp)
                    .background(container, CircleShape),
            ) {
                Icon(
                    painter = painterResource(iconRes),
                    contentDescription = null,
                    tint = accent,
                    modifier = Modifier.size(20.dp),
                )
            }
            Spacer(modifier = Modifier.width(12.dp))
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = item.targetSummary,
                    style = MaterialTheme.typography.bodyMedium,
                    fontWeight = FontWeight.Medium,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Spacer(modifier = Modifier.height(2.dp))
                Text(
                    text = "$actionLabel • ${formatReportTimestamp(item.createdAt)}",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            Spacer(modifier = Modifier.width(8.dp))
            Surface(
                color = container,
                shape = RoundedCornerShape(10.dp),
            ) {
                Text(
                    text = (item.riskLevel ?: "unknown").uppercase(),
                    style = MaterialTheme.typography.labelSmall,
                    color = accent,
                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp),
                )
            }
        }
    }
}

private data class Quad<A, B, C, D>(val first: A, val second: B, val third: C, val fourth: D)
