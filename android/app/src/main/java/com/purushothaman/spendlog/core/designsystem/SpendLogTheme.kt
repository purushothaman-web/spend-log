package com.purushothaman.spendlog.core.designsystem

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

private val SpendLogLightColorScheme = lightColorScheme(
    primary = SpendLogColors.EmeraldAction,
    onPrimary = Color.White,
    primaryContainer = SpendLogColors.SoftMint,
    onPrimaryContainer = SpendLogColors.Ink,
    secondary = SpendLogColors.HeroLight,
    onSecondary = Color.White,
    secondaryContainer = SpendLogColors.SurfaceMuted,
    onSecondaryContainer = SpendLogColors.Ink,
    background = SpendLogColors.Canvas,
    onBackground = SpendLogColors.Ink,
    surface = SpendLogColors.Surface,
    onSurface = SpendLogColors.Ink,
    surfaceVariant = SpendLogColors.SurfaceMuted,
    onSurfaceVariant = SpendLogColors.InkSecondary,
    outline = SpendLogColors.Border,
    error = SpendLogColors.Rose,
    onError = Color.White,
)

@Composable
fun SpendLogTheme(content: @Composable () -> Unit) {
    // Light theme only; dynamic system color is intentionally disabled.
    MaterialTheme(
        colorScheme = SpendLogLightColorScheme,
        typography = SpendLogTypography,
        content = content,
    )
}
