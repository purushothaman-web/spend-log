package com.purushothaman.spendlog.core.designsystem

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowForward
import androidx.compose.material.icons.rounded.CalendarMonth
import androidx.compose.material.icons.rounded.Visibility
import androidx.compose.material.icons.rounded.VisibilityOff
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.purushothaman.spendlog.R

@Composable
fun SpendLogRibbonLogo(
    modifier: Modifier = Modifier,
    size: Dp = 28.dp,
) {
    Image(
        painter = painterResource(id = R.drawable.ic_spendlog_ribbon),
        contentDescription = "SpendLog 04A Ribbon",
        modifier = modifier.size(size),
    )
}

@Composable
fun SpendLogCard(
    modifier: Modifier = Modifier,
    containerColor: Color = SpendLogColors.Surface,
    onClick: (() -> Unit)? = null,
    content: @Composable ColumnScope.() -> Unit,
) {
    val shape = RoundedCornerShape(22.dp)
    Surface(
        modifier = modifier
            .fillMaxWidth()
            .then(if (onClick != null) Modifier.clickable(onClick = onClick) else Modifier),
        shape = shape,
        color = containerColor,
        border = BorderStroke(1.dp, SpendLogColors.Border),
        shadowElevation = 0.dp,
    ) {
        Column(modifier = Modifier.padding(18.dp), content = content)
    }
}

@Composable
fun HeroBalanceCard(
    workspaceDateLabel: String,
    balanceDisplay: String,
    paydayLabel: String,
    dailyAllowanceDisplay: String,
    spentThisMonthDisplay: String,
    masked: Boolean,
    onToggleMask: () -> Unit,
    onOpenAccounts: () -> Unit,
    onOpenMonthlySpend: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val shape = RoundedCornerShape(26.dp)
    Box(
        modifier = modifier
            .fillMaxWidth()
            .clip(shape)
            .background(
                Brush.linearGradient(
                    colors = listOf(SpendLogColors.HeroDark, SpendLogColors.HeroLight),
                    start = Offset.Zero,
                    end = Offset(900f, 600f),
                )
            )
            .clickable(onClick = onOpenAccounts)
    ) {
        Canvas(modifier = Modifier.matchParentSize()) {
            val w = size.width
            val h = size.height
            for (i in 0..4) {
                val offset = i * 26f
                val path = Path().apply {
                    moveTo(w * 0.25f, h * 0.95f)
                    cubicTo(
                        w * 0.50f, h * 0.15f + offset,
                        w * 0.72f, h * 0.85f - offset,
                        w * 1.05f, h * 0.25f + offset,
                    )
                }
                drawPath(
                    path = path,
                    color = SpendLogColors.Highlight.copy(alpha = 0.13f - i * 0.02f),
                    style = Stroke(width = 2.5f),
                )
            }
        }

        Column(modifier = Modifier.padding(20.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = workspaceDateLabel,
                    style = MaterialTheme.typography.bodyMedium,
                    color = Color.White.copy(alpha = 0.82f),
                )
                IconButton(
                    onClick = onToggleMask,
                    modifier = Modifier.size(40.dp),
                ) {
                    Icon(
                        imageVector = if (masked) Icons.Rounded.VisibilityOff else Icons.Rounded.Visibility,
                        contentDescription = if (masked) "Show amounts" else "Mask amounts",
                        tint = Color.White.copy(alpha = 0.9f),
                    )
                }
            }

            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text(
                    text = if (masked) "₹•••••" else balanceDisplay,
                    style = MaterialTheme.typography.displaySmall,
                    color = Color.White,
                    modifier = Modifier.semantics {
                        contentDescription = if (masked) "Balance hidden" else "Available balance $balanceDisplay"
                    },
                )
                Icon(
                    imageVector = Icons.AutoMirrored.Rounded.ArrowForward,
                    contentDescription = "Open accounts",
                    tint = Color.White.copy(alpha = 0.8f),
                    modifier = Modifier.size(18.dp),
                )
            }

            Spacer(modifier = Modifier.height(10.dp))

            Surface(
                color = Color.White.copy(alpha = 0.14f),
                shape = RoundedCornerShape(999.dp),
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.CalendarMonth,
                        contentDescription = null,
                        tint = SpendLogColors.Highlight,
                        modifier = Modifier.size(15.dp),
                    )
                    Text(
                        text = paydayLabel,
                        style = MaterialTheme.typography.labelSmall,
                        color = Color.White,
                    )
                }
            }

            Spacer(modifier = Modifier.height(18.dp))

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.Bottom,
            ) {
                Column {
                    Text(
                        text = "Daily allowance",
                        style = MaterialTheme.typography.labelSmall,
                        color = Color.White.copy(alpha = 0.78f),
                    )
                    Text(
                        text = if (masked) "₹•••" else dailyAllowanceDisplay,
                        style = MaterialTheme.typography.titleLarge.copy(fontWeight = FontWeight.Bold),
                        color = Color.White,
                    )
                }
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                    modifier = Modifier.clickable(onClick = onOpenMonthlySpend),
                ) {
                    Column {
                        Text(
                            text = "Spent this month",
                            style = MaterialTheme.typography.labelSmall,
                            color = Color.White.copy(alpha = 0.78f),
                        )
                        Text(
                            text = if (masked) "₹•••••" else spentThisMonthDisplay,
                            style = MaterialTheme.typography.titleLarge.copy(fontWeight = FontWeight.Bold),
                            color = Color.White,
                        )
                    }
                    Box(
                        modifier = Modifier
                            .size(34.dp)
                            .clip(CircleShape)
                            .background(Color.White.copy(alpha = 0.16f)),
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(
                            imageVector = Icons.AutoMirrored.Rounded.ArrowForward,
                            contentDescription = "Open monthly spending",
                            tint = Color.White,
                            modifier = Modifier.size(18.dp),
                        )
                    }
                }
            }
        }
    }
}

@Composable
fun EmptyStateView(
    title: String,
    description: String,
    modifier: Modifier = Modifier,
    actionLabel: String? = null,
    onAction: (() -> Unit)? = null,
) {
    SpendLogCard(modifier = modifier) {
        Text(text = title, style = MaterialTheme.typography.titleMedium, color = SpendLogColors.Ink)
        Spacer(modifier = Modifier.height(6.dp))
        Text(text = description, style = MaterialTheme.typography.bodyMedium, color = SpendLogColors.InkSecondary)
        if (actionLabel != null && onAction != null) {
            Spacer(modifier = Modifier.height(14.dp))
            Button(
                onClick = onAction,
                colors = ButtonDefaults.buttonColors(containerColor = SpendLogColors.EmeraldAction),
            ) {
                Text(text = actionLabel)
            }
        }
    }
}

@Composable
fun ErrorRetryCard(
    message: String,
    onRetry: () -> Unit,
    modifier: Modifier = Modifier,
) {
    SpendLogCard(modifier = modifier, containerColor = SpendLogColors.RoseSoft) {
        Text(text = "Something went wrong", style = MaterialTheme.typography.titleMedium, color = SpendLogColors.Ink)
        Spacer(modifier = Modifier.height(4.dp))
        Text(text = message, style = MaterialTheme.typography.bodyMedium, color = SpendLogColors.InkSecondary)
        Spacer(modifier = Modifier.height(12.dp))
        Button(
            onClick = onRetry,
            colors = ButtonDefaults.buttonColors(containerColor = SpendLogColors.EmeraldAction),
        ) {
            Text(text = "Retry")
        }
    }
}
