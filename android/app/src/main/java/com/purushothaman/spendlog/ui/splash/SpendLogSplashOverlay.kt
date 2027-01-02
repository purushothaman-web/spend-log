package com.purushothaman.spendlog.ui.splash

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.scale
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.purushothaman.spendlog.core.designsystem.SpendLogColors
import com.purushothaman.spendlog.core.designsystem.SpendLogRibbonLogo
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

@Composable
fun SpendLogSplashOverlay(
    reducedMotion: Boolean,
    onFinished: () -> Unit,
) {
    val logoScale = remember { Animatable(if (reducedMotion) 1f else 0.78f) }
    val glowAlpha = remember { Animatable(if (reducedMotion) 0.45f else 0f) }
    val wordmarkAlpha = remember { Animatable(if (reducedMotion) 1f else 0f) }
    val overlayAlpha = remember { Animatable(1f) }

    LaunchedEffect(reducedMotion) {
        if (reducedMotion) {
            delay(350)
            onFinished()
            return@LaunchedEffect
        }
        launch {
            logoScale.animateTo(1f, tween(550, easing = FastOutSlowInEasing))
        }
        launch {
            glowAlpha.animateTo(0.55f, tween(650))
        }
        delay(670)
        wordmarkAlpha.animateTo(1f, tween(420, easing = FastOutSlowInEasing))
        delay(650)
        overlayAlpha.animateTo(0f, tween(360, easing = FastOutSlowInEasing))
        onFinished()
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .alpha(overlayAlpha.value)
            .background(SpendLogColors.Canvas)
            .clickable(
                interactionSource = remember { MutableInteractionSource() },
                indication = null,
                onClick = onFinished,
            )
            .semantics { contentDescription = "SpendLog splash screen, tap to skip" },
        contentAlignment = Alignment.Center,
    ) {
        Box(
            modifier = Modifier
                .size(190.dp)
                .alpha(glowAlpha.value)
                .background(
                    Brush.radialGradient(
                        colors = listOf(SpendLogColors.Highlight.copy(alpha = 0.55f), Color.Transparent),
                    ),
                    shape = CircleShape,
                ),
        )
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center,
        ) {
            SpendLogRibbonLogo(
                size = 76.dp,
                modifier = Modifier.scale(logoScale.value),
            )
            Spacer(modifier = Modifier.height(16.dp))
            Text(
                text = "SpendLog",
                style = MaterialTheme.typography.headlineMedium.copy(fontWeight = FontWeight.Bold),
                color = SpendLogColors.Ink,
                modifier = Modifier.alpha(wordmarkAlpha.value),
            )
            Spacer(modifier = Modifier.height(6.dp))
            Text(
                text = "Your money, day by day.",
                style = MaterialTheme.typography.bodyMedium,
                color = SpendLogColors.InkSecondary,
                modifier = Modifier.alpha(wordmarkAlpha.value),
            )
        }
    }
}
