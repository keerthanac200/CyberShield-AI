package com.cybershield.browser.ui.components

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.cybershield.browser.R
import com.cybershield.browser.security.PendingDownload
import com.cybershield.browser.ui.theme.CyberShieldTheme

/**
 * Explicit user confirmation dialog for APK/XAPK/APKS/APKM, risky executable, or warned downloads.
 *
 * Clearly displays file name, source website, sanitized URL, and security warning.
 * Uses semantic theme colors so Light, Dark, and System themes stay consistent.
 * Never triggers automatic installation.
 */
@Composable
fun ApkDownloadDialog(
    download: PendingDownload,
    onCancel: () -> Unit,
    onConfirmDownload: () -> Unit,
) {
    val semantic = CyberShieldTheme.colors
    val warningBg = semantic.warningContainer
    val warningFg = semantic.warning
    val warningTextColor = MaterialTheme.colorScheme.onSurface
    val titleRes = when {
        download.isApkOrXapk -> R.string.apk_dialog_title
        download.isRiskyExecutable -> R.string.executable_dialog_title
        else -> R.string.download_confirm_title
    }

    AlertDialog(
        onDismissRequest = onCancel,
        icon = {
            Icon(
                painter = painterResource(R.drawable.ic_shield),
                contentDescription = null,
                tint = warningFg,
                modifier = Modifier.size(28.dp),
            )
        },
        title = {
            Text(
                text = stringResource(titleRes),
                fontWeight = FontWeight.SemiBold,
            )
        },
        text = {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState()),
            ) {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Surface(
                        color = warningBg,
                        shape = RoundedCornerShape(12.dp),
                    ) {
                        Text(
                            text = if (download.scanResult.riskScore != null) {
                                "Risk: ${download.scanResult.riskScore}/100"
                            } else {
                                "Unverified"
                            },
                            style = MaterialTheme.typography.labelMedium,
                            color = warningFg,
                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                        )
                    }
                    Surface(
                        color = MaterialTheme.colorScheme.surfaceVariant,
                        shape = RoundedCornerShape(12.dp),
                    ) {
                        Text(
                            text = download.scanResult.riskLevel.uppercase(),
                            style = MaterialTheme.typography.labelMedium,
                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                        )
                    }
                }

                Spacer(modifier = Modifier.height(12.dp))

                DetailRow(
                    label = stringResource(R.string.label_file_name),
                    value = download.fileName,
                )
                Spacer(modifier = Modifier.height(8.dp))
                DetailRow(
                    label = stringResource(R.string.label_source_site),
                    value = download.sourceHost.ifBlank { "Unknown source" },
                )
                Spacer(modifier = Modifier.height(8.dp))
                DetailRow(
                    label = stringResource(R.string.label_mime_type),
                    value = download.mimeType.ifBlank { "Not specified" },
                )
                Spacer(modifier = Modifier.height(8.dp))
                DetailRow(
                    label = stringResource(R.string.label_download_url),
                    value = download.sanitizedUrl,
                )

                Spacer(modifier = Modifier.height(12.dp))

                Surface(
                    color = warningBg,
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(modifier = Modifier.padding(12.dp)) {
                        Text(
                            text = if (download.isApkOrXapk) {
                                stringResource(R.string.apk_security_warning)
                            } else if (download.isRiskyExecutable) {
                                stringResource(R.string.executable_security_warning)
                            } else {
                                stringResource(R.string.unverified_download_warning)
                            },
                            style = MaterialTheme.typography.bodySmall,
                            color = warningTextColor,
                            fontWeight = FontWeight.Medium,
                        )
                        if (download.scanResult.suspiciousIndicators.isNotEmpty()) {
                            Spacer(modifier = Modifier.height(6.dp))
                            download.scanResult.suspiciousIndicators.forEach { indicator ->
                                Text(
                                    text = "• $indicator",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = warningTextColor,
                                    modifier = Modifier.padding(vertical = 1.dp),
                                )
                            }
                        }
                    }
                }
            }
        },
        dismissButton = {
            TextButton(onClick = onCancel) {
                Text(text = stringResource(R.string.action_cancel))
            }
        },
        confirmButton = {
            Button(
                onClick = onConfirmDownload,
                colors = ButtonDefaults.buttonColors(
                    containerColor = warningFg,
                    contentColor = if (semantic.isDark) {
                        MaterialTheme.colorScheme.surface
                    } else {
                        MaterialTheme.colorScheme.onPrimary
                    },
                ),
            ) {
                Text(text = stringResource(R.string.action_confirm_download))
            }
        },
    )
}

@Composable
private fun DetailRow(label: String, value: String) {
    Column(modifier = Modifier.fillMaxWidth()) {
        Text(
            text = label,
            style = MaterialTheme.typography.labelSmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        Text(
            text = value,
            style = MaterialTheme.typography.bodySmall,
            fontWeight = FontWeight.Medium,
        )
    }
}
