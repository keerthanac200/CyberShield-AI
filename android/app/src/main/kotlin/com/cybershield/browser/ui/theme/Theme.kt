package com.cybershield.browser.ui.theme

import android.app.Activity
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalView
import androidx.core.view.WindowCompat
import com.cybershield.browser.data.AppThemeMode

@Immutable
data class CyberShieldSemanticColors(
    val isDark: Boolean,
    val safe: Color,
    val safeContainer: Color,
    val warning: Color,
    val warningContainer: Color,
    val danger: Color,
    val dangerContainer: Color,
    val cardElevated: Color,
    val brandGlow: Color,
    val subtleBorder: Color,
    val heroStart: Color,
    val heroEnd: Color,
)

private val LightSemanticColors = CyberShieldSemanticColors(
    isDark = false,
    safe = SafeGreenLight,
    safeContainer = SafeGreenContainerLight,
    warning = WarnAmberLight,
    warningContainer = WarnAmberContainerLight,
    danger = BlockRedLight,
    dangerContainer = BlockRedContainerLight,
    cardElevated = Color(0xFFFFFFFF),
    brandGlow = Color(0x33227CD2),
    subtleBorder = Color(0xFFD8E2EE),
    heroStart = Color(0xFF0A2240),
    heroEnd = Color(0xFF1563B1),
)

private val DarkSemanticColors = CyberShieldSemanticColors(
    isDark = true,
    safe = SafeGreenDark,
    safeContainer = SafeGreenContainerDark,
    warning = WarnAmberDark,
    warningContainer = WarnAmberContainerDark,
    danger = BlockRedDark,
    dangerContainer = BlockRedContainerDark,
    cardElevated = BrandNavyCard,
    brandGlow = Color(0x475AA8EE),
    subtleBorder = Color(0xFF1E3A63),
    heroStart = Color(0xFF0D2B52),
    heroEnd = Color(0xFF1563B1),
)

val LocalCyberShieldColors = staticCompositionLocalOf { LightSemanticColors }

private val DarkColorScheme = darkColorScheme(
    primary = csDarkPrimary,
    onPrimary = csDarkOnPrimary,
    primaryContainer = csDarkPrimaryContainer,
    onPrimaryContainer = csDarkOnPrimaryContainer,
    secondary = csDarkSecondary,
    onSecondary = csDarkOnSecondary,
    secondaryContainer = csDarkSecondaryContainer,
    onSecondaryContainer = csDarkOnSecondaryContainer,
    tertiary = csDarkTertiary,
    onTertiary = csDarkOnTertiary,
    background = csDarkBackground,
    onBackground = csDarkOnBackground,
    surface = csDarkSurface,
    onSurface = csDarkOnSurface,
    surfaceVariant = csDarkSurfaceVariant,
    onSurfaceVariant = csDarkOnSurfaceVariant,
    outline = csDarkOutline,
    outlineVariant = csDarkOutlineVariant,
    error = csDarkError,
    onError = csDarkOnError,
    errorContainer = csDarkErrorContainer,
    onErrorContainer = csDarkOnErrorContainer,
)

private val LightColorScheme = lightColorScheme(
    primary = csLightPrimary,
    onPrimary = csLightOnPrimary,
    primaryContainer = csLightPrimaryContainer,
    onPrimaryContainer = csLightOnPrimaryContainer,
    secondary = csLightSecondary,
    onSecondary = csLightOnSecondary,
    secondaryContainer = csLightSecondaryContainer,
    onSecondaryContainer = csLightOnSecondaryContainer,
    tertiary = csLightTertiary,
    onTertiary = csLightOnTertiary,
    background = csLightBackground,
    onBackground = csLightOnBackground,
    surface = csLightSurface,
    onSurface = csLightOnSurface,
    surfaceVariant = csLightSurfaceVariant,
    onSurfaceVariant = csLightOnSurfaceVariant,
    outline = csLightOutline,
    outlineVariant = csLightOutlineVariant,
    error = csLightError,
    onError = csLightOnError,
    errorContainer = csLightErrorContainer,
    onErrorContainer = csLightOnErrorContainer,
)

object CyberShieldTheme {
    val colors: CyberShieldSemanticColors
        @Composable get() = LocalCyberShieldColors.current
}

@Composable
fun CyberShieldBrowserTheme(
    themeMode: AppThemeMode = AppThemeMode.SYSTEM,
    content: @Composable () -> Unit,
) {
    val darkTheme = when (themeMode) {
        AppThemeMode.LIGHT -> false
        AppThemeMode.DARK -> true
        AppThemeMode.SYSTEM -> isSystemInDarkTheme()
    }
    val colorScheme = if (darkTheme) DarkColorScheme else LightColorScheme
    val semanticColors = if (darkTheme) DarkSemanticColors else LightSemanticColors

    val view = LocalView.current
    if (!view.isInEditMode) {
        SideEffect {
            val window = (view.context as? Activity)?.window ?: return@SideEffect
            val controller = WindowCompat.getInsetsController(window, view)
            controller.isAppearanceLightStatusBars = !darkTheme
            controller.isAppearanceLightNavigationBars = !darkTheme
        }
    }

    CompositionLocalProvider(LocalCyberShieldColors provides semanticColors) {
        MaterialTheme(
            colorScheme = colorScheme,
            typography = Typography,
            content = content,
        )
    }
}
