package com.cybershield.browser.ui.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.cybershield.browser.R
import com.cybershield.browser.ui.ReportsUiState
import com.cybershield.browser.ui.theme.CyberShieldTheme

@Composable
fun PrivacyCentreScreen(
    reportsState: ReportsUiState,
    onBack: () -> Unit,
    onClearWebViewData: () -> Unit,
    onRequestDeleteAllHistory: () -> Unit,
    onCancelDeleteAllHistory: () -> Unit,
    onConfirmDeleteAllHistory: () -> Unit,
    onDismissPrivacyStatus: () -> Unit,
    isClearingLocalData: Boolean = false,
    onLogoutSession: () -> Unit = {},
    isLoggingOutSession: Boolean = false,
    modifier: Modifier = Modifier,
) {
    val semantic = CyberShieldTheme.colors
    var showClearWebViewDialog by remember { mutableStateOf(false) }
    var showLogoutSessionDialog by remember { mutableStateOf(false) }

    Surface(
        color = MaterialTheme.colorScheme.background,
        modifier = modifier.fillMaxSize(),
    ) {
        Column(modifier = Modifier.fillMaxSize()) {
            // Top bar
            Surface(
                color = MaterialTheme.colorScheme.surface,
                tonalElevation = 1.dp,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 4.dp, vertical = 10.dp),
                ) {
                    IconButton(onClick = onBack) {
                        Icon(
                            painter = painterResource(R.drawable.ic_arrow_back),
                            contentDescription = stringResource(R.string.cd_back),
                        )
                    }
                    CyberShieldLogoMark(height = 28.dp, contentDescription = null)
                    Spacer(modifier = Modifier.width(10.dp))
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = stringResource(R.string.privacy_centre_title),
                            style = MaterialTheme.typography.titleMedium,
                            fontWeight = FontWeight.Bold,
                        )
                        Text(
                            text = stringResource(R.string.privacy_centre_subtitle),
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
            }
            HorizontalDivider(thickness = 0.6.dp, color = semantic.subtleBorder)

            reportsState.privacyStatusMessage?.let { message ->
                Surface(
                    color = if (reportsState.isPrivacyStatusError) {
                        semantic.dangerContainer
                    } else {
                        semantic.safeContainer
                    },
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(start = 16.dp, end = 4.dp, top = 8.dp, bottom = 8.dp),
                    ) {
                        Text(
                            text = message,
                            style = MaterialTheme.typography.bodySmall,
                            color = if (reportsState.isPrivacyStatusError) {
                                semantic.danger
                            } else {
                                semantic.safe
                            },
                            modifier = Modifier.weight(1f),
                        )
                        IconButton(onClick = onDismissPrivacyStatus) {
                            Icon(
                                painter = painterResource(R.drawable.ic_close),
                                contentDescription = stringResource(R.string.cd_dismiss_notice),
                                modifier = Modifier.size(18.dp),
                            )
                        }
                    }
                }
            }

            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 16.dp, vertical = 16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                PrivacySectionCard(
                    title = "1. Privacy Overview",
                    body = "CyberShield AI helps students check suspicious links and scams without requiring an account or login. The Android browser submits URL scans and Assistant chat questions; message and screenshot analysis are available through the CyberShield AI web app. Analysis is automated and cannot guarantee that any website or message is safe or fraudulent.",
                )

                PrivacySectionCard(
                    title = "2. URL Scanning Privacy",
                    body = "Web addresses are sent over HTTPS to CyberShield's backend only when you open them in this browser or explicitly choose CyberShield for an external link. Inspection is static—the backend never fetches or visits target sites. Known sensitive patterns (query parameters, fragments, matrix parameters, embedded credentials, emails in paths, and long opaque path tokens) are redacted before caching or saving history.",
                )

                PrivacySectionCard(
                    title = "3. Message Analysis Privacy (Web Application)",
                    body = "Available in the CyberShield AI web app (not submitted directly by the Android browser). Messages are analysed only when explicitly submitted. CyberShield never reads your clipboard and never monitors WhatsApp, SMS, or other apps. Known sensitive patterns (such as OTPs, passwords, PINs, CVVs, Aadhaar/PAN, phones, emails, UPI IDs, and tokens) are redacted before Google Gemini processing, though pattern-based redaction cannot guarantee catching every personal detail. Never submit real credentials.",
                )

                PrivacySectionCard(
                    title = "4. Screenshot Analysis Privacy (Web Application)",
                    body = "Available in the CyberShield AI web app (not uploaded from the Android browser). Screenshots are processed only when explicitly uploaded (JPG/JPEG/PNG, max 5 MB). Images are decoded strictly in memory, never written to disk, and never stored in the database. Original filenames are replaced with random anonymous names (e.g., screenshot_a1b2c3d4e5f6.png). Crop or blur personal details before uploading.",
                )

                PrivacySectionCard(
                    title = "5. AI Chatbot Privacy",
                    body = "Questions and up to 10 recent turns in the Assistant tab may be sent to Google Gemini after pattern-based redaction. Chat conversations stay in memory only—they are not saved to the backend database and clear when the app exits or when you start a new chat. If Gemini is unavailable, local rule-based safety guidance is shown.",
                )

                PrivacySectionCard(
                    title = "6. Third-Party AI Disclosure (Google Gemini)",
                    body = "Gemini is an external AI service operated by Google. When enabled on the backend, redacted text and optional redacted URL metadata may be transmitted to Google Gemini. Pattern-based redaction may not catch every personal detail (such as names or postal addresses). CyberShield AI does not control Google's data retention or processing policies.",
                )

                PrivacySectionCard(
                    title = "7. Report Storage & Retention",
                    body = "Saved browsing history is stored in PostgreSQL scoped to a server-issued anonymous installation session. Access tokens stay in memory only, and refresh tokens are encrypted on-device with Android Keystore (AES-256-GCM) and excluded from backups. Automatic expiry cleanup is controlled server-side by REPORT_RETENTION_DAYS (0 disables automatic expiry by default). You can delete single records in History, delete all records below, or reset your installation session.",
                )

                PrivacySectionCard(
                    title = "8. Browser Permissions & Security",
                    body = "CyberShield Browser requests only the INTERNET permission—no SMS, Contacts, Call Log, Camera, Microphone, Location, Accessibility, or Storage permissions. Third-party cookies, file/content access, mixed content, and @JavascriptInterface bridges are disabled. TLS certificate errors are blocked, Safe Browsing is enabled, downloads validate HTTPS redirects, package files (APK/XAPK/APKS/APKM) require confirmation, and packages are never auto-installed. Backups and device transfers exclude app preferences and WebView storage (app_webview/).",
                )

                // Data deletion controls
                Surface(
                    shape = RoundedCornerShape(18.dp),
                    color = semantic.cardElevated,
                    border = BorderStroke(0.8.dp, semantic.subtleBorder),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(
                        modifier = Modifier.padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        Text(
                            text = "9. Your Data Controls",
                            style = MaterialTheme.typography.titleSmall,
                            fontWeight = FontWeight.SemiBold,
                        )

                        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            Text(
                                text = stringResource(R.string.privacy_clear_webview_title),
                                style = MaterialTheme.typography.bodyMedium,
                                fontWeight = FontWeight.Medium,
                            )
                            Text(
                                text = stringResource(R.string.privacy_clear_webview_desc),
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                            Spacer(modifier = Modifier.height(4.dp))
                            OutlinedButton(
                                onClick = { showClearWebViewDialog = true },
                                enabled = !isClearingLocalData,
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                if (isClearingLocalData) {
                                    CircularProgressIndicator(
                                        strokeWidth = 2.dp,
                                        modifier = Modifier.size(16.dp),
                                    )
                                    Spacer(modifier = Modifier.width(8.dp))
                                }
                                Text(text = stringResource(R.string.action_clear_webview_data))
                            }
                        }

                        HorizontalDivider(thickness = 0.6.dp, color = semantic.subtleBorder)

                        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            Text(
                                text = stringResource(R.string.privacy_logout_session_title),
                                style = MaterialTheme.typography.bodyMedium,
                                fontWeight = FontWeight.Medium,
                            )
                            Text(
                                text = stringResource(R.string.privacy_logout_session_desc),
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                            Spacer(modifier = Modifier.height(4.dp))
                            OutlinedButton(
                                onClick = { showLogoutSessionDialog = true },
                                enabled = !isLoggingOutSession,
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                if (isLoggingOutSession) {
                                    CircularProgressIndicator(
                                        strokeWidth = 2.dp,
                                        modifier = Modifier.size(16.dp),
                                    )
                                    Spacer(modifier = Modifier.width(8.dp))
                                }
                                Text(text = stringResource(R.string.action_logout_session))
                            }
                        }

                        HorizontalDivider(thickness = 0.6.dp, color = semantic.subtleBorder)

                        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            Text(
                                text = stringResource(R.string.privacy_delete_all_title),
                                style = MaterialTheme.typography.bodyMedium,
                                fontWeight = FontWeight.Medium,
                                color = semantic.danger,
                            )
                            Text(
                                text = stringResource(R.string.privacy_delete_all_desc),
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                            Spacer(modifier = Modifier.height(4.dp))
                            Button(
                                onClick = onRequestDeleteAllHistory,
                                enabled = !reportsState.isBulkDeleting,
                                colors = ButtonDefaults.buttonColors(
                                    containerColor = semantic.danger,
                                    contentColor = MaterialTheme.colorScheme.onError,
                                ),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                if (reportsState.isBulkDeleting) {
                                    CircularProgressIndicator(
                                        strokeWidth = 2.dp,
                                        color = MaterialTheme.colorScheme.onError,
                                        modifier = Modifier.size(16.dp),
                                    )
                                    Spacer(modifier = Modifier.width(8.dp))
                                }
                                Text(text = stringResource(R.string.action_delete_all_history))
                            }
                        }

                        Text(
                            text = "You can also erase all app-private data via Android Settings → Apps → CyberShield Browser → Storage → Clear Data.",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
            }
        }
    }

    if (showClearWebViewDialog) {
        AlertDialog(
            onDismissRequest = { if (!isClearingLocalData) showClearWebViewDialog = false },
            title = { Text(text = stringResource(R.string.privacy_clear_webview_confirm_title)) },
            text = { Text(text = stringResource(R.string.privacy_clear_webview_confirm_body)) },
            confirmButton = {
                TextButton(
                    enabled = !isClearingLocalData,
                    onClick = {
                        showClearWebViewDialog = false
                        onClearWebViewData()
                    },
                ) {
                    Text(text = stringResource(R.string.action_clear))
                }
            },
            dismissButton = {
                TextButton(
                    enabled = !isClearingLocalData,
                    onClick = { showClearWebViewDialog = false },
                ) {
                    Text(text = stringResource(R.string.action_cancel))
                }
            },
        )
    }

    if (showLogoutSessionDialog) {
        AlertDialog(
            onDismissRequest = { if (!isLoggingOutSession) showLogoutSessionDialog = false },
            title = { Text(text = stringResource(R.string.privacy_logout_session_confirm_title)) },
            text = { Text(text = stringResource(R.string.privacy_logout_session_confirm_body)) },
            confirmButton = {
                TextButton(
                    enabled = !isLoggingOutSession,
                    onClick = {
                        showLogoutSessionDialog = false
                        onLogoutSession()
                    },
                ) {
                    Text(text = stringResource(R.string.action_logout_session))
                }
            },
            dismissButton = {
                TextButton(
                    enabled = !isLoggingOutSession,
                    onClick = { showLogoutSessionDialog = false },
                ) {
                    Text(text = stringResource(R.string.action_cancel))
                }
            },
        )
    }

    if (reportsState.pendingBulkDelete) {
        AlertDialog(
            onDismissRequest = onCancelDeleteAllHistory,
            title = { Text(text = stringResource(R.string.privacy_delete_all_confirm_title)) },
            text = { Text(text = stringResource(R.string.privacy_delete_all_confirm_body)) },
            confirmButton = {
                TextButton(
                    onClick = onConfirmDeleteAllHistory,
                    enabled = !reportsState.isBulkDeleting,
                ) {
                    Text(
                        text = stringResource(R.string.action_delete_all),
                        color = semantic.danger,
                    )
                }
            },
            dismissButton = {
                TextButton(
                    onClick = onCancelDeleteAllHistory,
                    enabled = !reportsState.isBulkDeleting,
                ) {
                    Text(text = stringResource(R.string.action_cancel))
                }
            },
        )
    }
}

@Composable
private fun PrivacySectionCard(
    title: String,
    body: String,
) {
    val semantic = CyberShieldTheme.colors
    Surface(
        shape = RoundedCornerShape(18.dp),
        color = semantic.cardElevated,
        border = BorderStroke(0.8.dp, semantic.subtleBorder),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Text(
                text = title,
                style = MaterialTheme.typography.titleSmall,
                fontWeight = FontWeight.SemiBold,
            )
            Text(
                text = body,
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}
