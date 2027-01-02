package com.purushothaman.spendlog.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowForward
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.purushothaman.spendlog.core.designsystem.SpendLogCard
import com.purushothaman.spendlog.core.designsystem.SpendLogColors
import com.purushothaman.spendlog.navigation.SpendLogRoute

@Composable
fun MoreScreen(
    onNavigate: (SpendLogRoute) -> Unit,
    onReplaySplash: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val groups = listOf(
        "Accounts & Wealth" to listOf(
            SpendLogRoute.Accounts,
            SpendLogRoute.People,
            SpendLogRoute.Loans,
            SpendLogRoute.Worth,
        ),
        "Insights & Assistant" to listOf(
            SpendLogRoute.Forecast,
            SpendLogRoute.Insights,
            SpendLogRoute.Health,
            SpendLogRoute.Replay,
            SpendLogRoute.Assistant,
        ),
        "Capture & Tools" to listOf(
            SpendLogRoute.Detection,
            SpendLogRoute.Evening,
            SpendLogRoute.Rules,
            SpendLogRoute.Imports,
            SpendLogRoute.History,
            SpendLogRoute.Widgets,
            SpendLogRoute.Reminders,
        ),
        "Identity, Sync & Data" to listOf(
            SpendLogRoute.Profile,
            SpendLogRoute.Setup,
            SpendLogRoute.Security,
            SpendLogRoute.Sync,
            SpendLogRoute.Backup,
            SpendLogRoute.Updates,
            SpendLogRoute.Welcome,
        ),
    )

    LazyColumn(
        modifier = modifier
            .fillMaxSize()
            .background(SpendLogColors.Canvas),
        contentPadding = PaddingValues(horizontal = 17.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        item {
            Text(
                text = "More",
                style = MaterialTheme.typography.headlineMedium,
                color = SpendLogColors.Ink,
            )
        }

        groups.forEach { (groupTitle, routes) ->
            item {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        text = groupTitle,
                        style = MaterialTheme.typography.labelLarge,
                        color = SpendLogColors.InkSecondary,
                    )
                    SpendLogCard {
                        routes.forEachIndexed { idx, route ->
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clickable { onNavigate(route) }
                                    .padding(vertical = 10.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Column {
                                    Text(
                                        text = route.title,
                                        style = MaterialTheme.typography.titleMedium,
                                        color = SpendLogColors.Ink,
                                    )
                                    Text(
                                        text = "Route: ${route.id} · Phase ${route.phaseTag}",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = SpendLogColors.InkSecondary,
                                    )
                                }
                                Icon(
                                    imageVector = Icons.AutoMirrored.Rounded.ArrowForward,
                                    contentDescription = "Open ${route.title}",
                                    tint = SpendLogColors.InkSecondary,
                                )
                            }
                            if (idx < routes.lastIndex) {
                                HorizontalDivider(color = SpendLogColors.Border)
                            }
                        }
                    }
                }
            }
        }

        item {
            SpendLogCard(onClick = onReplaySplash) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column {
                        Text(
                            text = "Replay Splash Animation",
                            style = MaterialTheme.typography.titleMedium,
                            color = SpendLogColors.EmeraldAction,
                        )
                        Text(
                            text = "Preview the SpendLog 04A ribbon launch sequence",
                            style = MaterialTheme.typography.bodyMedium,
                            color = SpendLogColors.InkSecondary,
                        )
                    }
                    Icon(
                        imageVector = Icons.AutoMirrored.Rounded.ArrowForward,
                        contentDescription = "Replay splash",
                        tint = SpendLogColors.EmeraldAction,
                    )
                }
            }
            Spacer(modifier = Modifier.height(12.dp))
        }
    }
}
