package com.cybershield.browser.ui.components

import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.cybershield.browser.R

/** Exact 120:104 aspect ratio of the approved frontend `cybershield-logo.svg`. */
private const val LOGO_ASPECT_RATIO = 120f / 104f

/**
 * Renders the approved CyberShield AI shield-and-swoosh logo losslessly from
 * `res/drawable/cybershield_logo.xml` with exact original proportions.
 */
@Composable
fun CyberShieldLogoMark(
    height: Dp = 36.dp,
    contentDescription: String? = "CyberShield AI",
    modifier: Modifier = Modifier,
) {
    Image(
        painter = painterResource(R.drawable.cybershield_logo),
        contentDescription = contentDescription,
        contentScale = ContentScale.Fit,
        modifier = modifier.size(width = height * LOGO_ASPECT_RATIO, height = height),
    )
}
