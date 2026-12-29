package com.cybershield.browser.ui.components

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.ripple
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.scale
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.cybershield.browser.ui.theme.BrandBlueGlow
import com.cybershield.browser.ui.theme.CyberShieldTheme

/**
 * Interactive card surface with smooth Material ripple, subtle press scale,
 * elevation response, and brief blue cybersecurity glow border on touch.
 */
@Composable
fun InteractiveGlowCard(
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    shape: Shape = RoundedCornerShape(18.dp),
    containerColor: Color = CyberShieldTheme.colors.cardElevated,
    borderColor: Color = CyberShieldTheme.colors.subtleBorder,
    glowOnPress: Boolean = true,
    tonalElevation: Dp = 1.dp,
    content: @Composable BoxScope.() -> Unit,
) {
    val interactionSource = remember { MutableInteractionSource() }
    val isPressed by interactionSource.collectIsPressedAsState()
    val animationsEnabled = rememberAnimationsEnabled()

    val scale by animateFloatAsState(
        targetValue = if (isPressed && animationsEnabled) 0.975f else 1f,
        animationSpec = spring(stiffness = 600f),
        label = "card_press_scale",
    )
    val animatedBorder by animateColorAsState(
        targetValue = if (isPressed && glowOnPress) {
            BrandBlueGlow
        } else {
            borderColor
        },
        animationSpec = tween(durationMillis = 120),
        label = "card_press_border",
    )
    val animatedContainer by animateColorAsState(
        targetValue = if (isPressed) {
            MaterialTheme.colorScheme.primaryContainer.copy(
                alpha = if (CyberShieldTheme.colors.isDark) 0.35f else 0.4f,
            ).compositeOverSafe(containerColor)
        } else {
            containerColor
        },
        animationSpec = tween(durationMillis = 120),
        label = "card_press_container",
    )

    Surface(
        shape = shape,
        color = animatedContainer,
        tonalElevation = if (isPressed) 0.dp else tonalElevation,
        shadowElevation = if (isPressed) 0.dp else if (CyberShieldTheme.colors.isDark) 0.dp else 1.dp,
        border = BorderStroke(if (isPressed && glowOnPress) 1.5.dp else 0.8.dp, animatedBorder),
        modifier = modifier
            .scale(scale)
            .clickable(
                interactionSource = interactionSource,
                indication = ripple(bounded = true, color = BrandBlueGlow),
                enabled = enabled,
                role = Role.Button,
                onClick = onClick,
            ),
    ) {
        Box(content = content)
    }
}

private fun Color.compositeOverSafe(background: Color): Color {
    val alpha = this.alpha
    return Color(
        red = this.red * alpha + background.red * (1f - alpha),
        green = this.green * alpha + background.green * (1f - alpha),
        blue = this.blue * alpha + background.blue * (1f - alpha),
        alpha = 1f,
    )
}
