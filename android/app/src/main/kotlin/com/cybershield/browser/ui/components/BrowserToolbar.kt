package com.cybershield.browser.ui.components

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.cybershield.browser.R
import com.cybershield.browser.data.ScanAction
import com.cybershield.browser.security.UrlPolicy
import com.cybershield.browser.ui.state.BrowserUiState

private val SafeGreen = Color(0xFF2E7D32)
private val WarningAmber = Color(0xFFE65100)

@Composable
fun BrowserToolbar(
    state: BrowserUiState,
    onAddressChanged: (String) -> Unit,
    onSubmitAddress: () -> Unit,
    onBack: () -> Unit,
    onForward: () -> Unit,
    onRefreshOrStop: () -> Unit,
    onHome: () -> Unit,
    onOpenReports: () -> Unit = {},
    modifier: Modifier = Modifier,
) {
    val focusManager = LocalFocusManager.current
    val keyboardController = LocalSoftwareKeyboardController.current
    val showLock = !state.isHome &&
        state.blockedResult == null &&
        state.pendingWarning == null &&
        UrlPolicy.isHttps(state.currentUrl)

    val shieldTint = when {
        state.isScanning -> MaterialTheme.colorScheme.primary
        state.blockedResult != null || state.lastScanAction == ScanAction.BLOCK -> MaterialTheme.colorScheme.error
        state.pendingWarning != null || state.lastScanAction == ScanAction.WARN -> WarningAmber
        showLock && state.lastScanAction == ScanAction.ALLOW -> SafeGreen
        showLock -> MaterialTheme.colorScheme.primary
        else -> MaterialTheme.colorScheme.onSurfaceVariant
    }

    Surface(
        color = MaterialTheme.colorScheme.surface,
        tonalElevation = 2.dp,
        modifier = modifier.fillMaxWidth(),
    ) {
        Column(modifier = Modifier.fillMaxWidth()) {
            OutlinedTextField(
                value = state.addressInput,
                onValueChange = onAddressChanged,
                singleLine = true,
                placeholder = {
                    Text(
                        text = stringResource(R.string.address_placeholder),
                        style = MaterialTheme.typography.bodyMedium,
                    )
                },
                leadingIcon = {
                    Icon(
                        painter = painterResource(
                            if (showLock && state.lastScanAction != ScanAction.WARN) {
                                R.drawable.ic_lock
                            } else {
                                R.drawable.ic_shield
                            },
                        ),
                        contentDescription = stringResource(
                            if (showLock) R.string.cd_secure_connection else R.string.cd_shield_status,
                        ),
                        tint = shieldTint,
                        modifier = Modifier.size(20.dp),
                    )
                },
                trailingIcon = {
                    if (state.addressInput.isNotEmpty()) {
                        IconButton(onClick = { onAddressChanged("") }) {
                            Icon(
                                painter = painterResource(R.drawable.ic_close),
                                contentDescription = stringResource(R.string.cd_clear_address),
                                modifier = Modifier.size(18.dp),
                            )
                        }
                    }
                },
                keyboardOptions = KeyboardOptions(
                    capitalization = KeyboardCapitalization.None,
                    autoCorrectEnabled = false,
                    keyboardType = KeyboardType.Uri,
                    imeAction = ImeAction.Go,
                ),
                keyboardActions = KeyboardActions(
                    onGo = {
                        focusManager.clearFocus(force = true)
                        keyboardController?.hide()
                        onSubmitAddress()
                    },
                ),
                shape = RoundedCornerShape(28.dp),
                colors = OutlinedTextFieldDefaults.colors(
                    focusedContainerColor = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.45f),
                    unfocusedContainerColor = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.35f),
                    focusedBorderColor = MaterialTheme.colorScheme.primary,
                    unfocusedBorderColor = MaterialTheme.colorScheme.outlineVariant,
                ),
                textStyle = MaterialTheme.typography.bodyMedium,
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 12.dp, vertical = 8.dp),
            )

            Row(
                horizontalArrangement = Arrangement.SpaceEvenly,
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 8.dp, vertical = 2.dp),
            ) {
                IconButton(
                    onClick = {
                        focusManager.clearFocus()
                        onBack()
                    },
                    enabled = !state.isHome || state.pendingWarning != null || state.blockedResult != null || state.isScanning,
                ) {
                    Icon(
                        painter = painterResource(R.drawable.ic_arrow_back),
                        contentDescription = stringResource(R.string.cd_back),
                    )
                }

                IconButton(
                    onClick = {
                        focusManager.clearFocus()
                        onForward()
                    },
                    enabled = !state.isHome &&
                        state.pendingWarning == null &&
                        state.blockedResult == null &&
                        state.canGoForward,
                ) {
                    Icon(
                        painter = painterResource(R.drawable.ic_arrow_forward),
                        contentDescription = stringResource(R.string.cd_forward),
                    )
                }

                IconButton(
                    onClick = {
                        focusManager.clearFocus()
                        onRefreshOrStop()
                    },
                    enabled = !state.isHome && state.blockedResult == null,
                ) {
                    Icon(
                        painter = painterResource(
                            if (state.isLoading || state.isScanning) R.drawable.ic_close else R.drawable.ic_refresh,
                        ),
                        contentDescription = stringResource(
                            if (state.isLoading || state.isScanning) R.string.cd_stop else R.string.cd_refresh,
                        ),
                    )
                }

                IconButton(
                    onClick = {
                        focusManager.clearFocus()
                        onHome()
                    },
                ) {
                    Icon(
                        painter = painterResource(R.drawable.ic_home),
                        contentDescription = stringResource(R.string.cd_home),
                    )
                }

                IconButton(
                    onClick = {
                        focusManager.clearFocus()
                        onOpenReports()
                    },
                ) {
                    Icon(
                        painter = painterResource(R.drawable.ic_reports),
                        contentDescription = stringResource(R.string.cd_reports),
                    )
                }
            }

            when {
                state.isScanning -> {
                    LinearProgressIndicator(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(3.dp),
                    )
                }
                state.isLoading && state.progress in 1..99 -> {
                    LinearProgressIndicator(
                        progress = { state.progress / 100f },
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(3.dp),
                    )
                }
                else -> {
                    HorizontalDivider(thickness = 0.5.dp, color = MaterialTheme.colorScheme.outlineVariant)
                }
            }
        }
    }
}
