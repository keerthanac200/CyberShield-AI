package com.cybershield.browser

import android.app.role.RoleManager
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.launch
import com.cybershield.browser.data.AppThemeMode
import com.cybershield.browser.data.HttpChatClient
import com.cybershield.browser.data.HttpReportsClient
import com.cybershield.browser.data.HttpUrlScannerClient
import com.cybershield.browser.data.InstallationAuthManager
import com.cybershield.browser.data.ReportsRepository
import com.cybershield.browser.data.SharedPreferencesThemeStore
import com.cybershield.browser.data.ThemePreferenceStore
import com.cybershield.browser.data.UrlScanRepository
import com.cybershield.browser.ui.BrowserScreen
import com.cybershield.browser.ui.BrowserViewModel
import com.cybershield.browser.ui.ChatViewModel
import com.cybershield.browser.ui.ReportsViewModel
import com.cybershield.browser.ui.theme.CyberShieldBrowserTheme

class MainActivity : ComponentActivity() {

    private val authManager: InstallationAuthManager by lazy {
        InstallationAuthManager.create(applicationContext, BuildConfig.API_BASE_URL)
    }

    private val themeStore: ThemePreferenceStore by lazy {
        SharedPreferencesThemeStore(applicationContext)
    }

    private val browserViewModel: BrowserViewModel by viewModels {
        object : ViewModelProvider.Factory {
            @Suppress("UNCHECKED_CAST")
            override fun <T : ViewModel> create(modelClass: Class<T>): T {
                return BrowserViewModel(
                    scanRepository = UrlScanRepository(
                        api = HttpUrlScannerClient(
                            endpointUrl = BuildConfig.URL_SCAN_ENDPOINT,
                            accessTokenResultProvider = authManager::getAccessTokenResult,
                        ),
                    ),
                ) as T
            }
        }
    }

    private val reportsViewModel: ReportsViewModel by viewModels {
        object : ViewModelProvider.Factory {
            @Suppress("UNCHECKED_CAST")
            override fun <T : ViewModel> create(modelClass: Class<T>): T {
                return ReportsViewModel(
                    repository = ReportsRepository(
                        api = HttpReportsClient(
                            baseUrl = BuildConfig.API_BASE_URL,
                            accessTokenResultProvider = authManager::getAccessTokenResult,
                        ),
                    ),
                ) as T
            }
        }
    }

    private val chatViewModel: ChatViewModel by viewModels {
        object : ViewModelProvider.Factory {
            @Suppress("UNCHECKED_CAST")
            override fun <T : ViewModel> create(modelClass: Class<T>): T {
                return ChatViewModel(
                    api = HttpChatClient(
                        baseUrl = BuildConfig.API_BASE_URL,
                    ),
                ) as T
            }
        }
    }

    private val defaultBrowserRoleLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult(),
    ) {
        refreshDefaultBrowserStatus()
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        refreshDefaultBrowserStatus()

        if (savedInstanceState == null) {
            handleIncomingIntent(intent)
        }

        var selectedTheme by mutableStateOf(themeStore.getThemeMode())
        var isLoggingOutSession by mutableStateOf(false)

        setContent {
            CyberShieldBrowserTheme(themeMode = selectedTheme) {
                Surface(
                    modifier = Modifier.fillMaxSize(),
                    color = MaterialTheme.colorScheme.background,
                ) {
                    BrowserScreen(
                        viewModel = browserViewModel,
                        reportsViewModel = reportsViewModel,
                        chatViewModel = chatViewModel,
                        themeMode = selectedTheme,
                        onSelectTheme = { mode ->
                            themeStore.setThemeMode(mode)
                            selectedTheme = mode
                        },
                        onRequestDefaultBrowser = ::requestDefaultBrowserRole,
                        isLoggingOutSession = isLoggingOutSession,
                        onLogoutSession = {
                            if (!isLoggingOutSession) {
                                isLoggingOutSession = true
                                lifecycleScope.launch {
                                    try {
                                        val remoteRevoked = authManager.logout()
                                        reportsViewModel.notifySessionLoggedOut(remoteRevoked)
                                    } catch (_: Exception) {
                                        reportsViewModel.notifySessionLogoutFailed(
                                            "Unable to reset installation session.",
                                        )
                                    } finally {
                                        isLoggingOutSession = false
                                    }
                                }
                            }
                        },
                    )
                }
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleIncomingIntent(intent)
    }

    override fun onResume() {
        super.onResume()
        refreshDefaultBrowserStatus()
    }

    /**
     * Strictly accepts ACTION_VIEW intents and reads ONLY `intent.dataString`.
     * Untrusted extras, headers (e.g. EXTRA_HEADERS), ClipData, and EXTRA_TEXT are ignored.
     */
    private fun handleIncomingIntent(intent: Intent?) {
        if (intent == null || intent.action != Intent.ACTION_VIEW) {
            return
        }
        browserViewModel.handleExternalUrl(intent.dataString)
    }

    private fun refreshDefaultBrowserStatus() {
        browserViewModel.setDefaultBrowserStatus(isDefaultBrowser())
    }

    @Suppress("DEPRECATION")
    private fun isDefaultBrowser(): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            val roleManager = getSystemService(RoleManager::class.java)
            roleManager != null &&
                roleManager.isRoleAvailable(RoleManager.ROLE_BROWSER) &&
                roleManager.isRoleHeld(RoleManager.ROLE_BROWSER)
        } else {
            val probe = Intent(Intent.ACTION_VIEW, Uri.parse("https://www.example.com"))
                .addCategory(Intent.CATEGORY_BROWSABLE)
            val resolved = packageManager.resolveActivity(probe, PackageManager.MATCH_DEFAULT_ONLY)
            resolved?.activityInfo?.packageName == packageName
        }
    }

    private fun requestDefaultBrowserRole() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            val roleManager = getSystemService(RoleManager::class.java)
            if (roleManager != null && roleManager.isRoleAvailable(RoleManager.ROLE_BROWSER)) {
                if (roleManager.isRoleHeld(RoleManager.ROLE_BROWSER)) {
                    refreshDefaultBrowserStatus()
                    return
                }
                defaultBrowserRoleLauncher.launch(
                    roleManager.createRequestRoleIntent(RoleManager.ROLE_BROWSER),
                )
                return
            }
        }
        openDefaultAppsSettings()
    }

    private fun openDefaultAppsSettings() {
        val defaultAppsIntent = Intent(Settings.ACTION_MANAGE_DEFAULT_APPS_SETTINGS)
        try {
            startActivity(defaultAppsIntent)
        } catch (_: Exception) {
            val appDetailsIntent = Intent(
                Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                Uri.fromParts("package", packageName, null),
            )
            startActivity(appDetailsIntent)
        }
    }
}
