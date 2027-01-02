package com.purushothaman.spendlog.ui.screens

import androidx.compose.foundation.background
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
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.purushothaman.spendlog.core.designsystem.EmptyStateView
import com.purushothaman.spendlog.core.designsystem.SpendLogCard
import com.purushothaman.spendlog.core.designsystem.SpendLogColors
import com.purushothaman.spendlog.navigation.SpendLogRoute

@Composable
fun DestinationShellScreen(
    route: SpendLogRoute,
    showBack: Boolean,
    onBack: () -> Unit,
    onNavigate: (SpendLogRoute) -> Unit,
    modifier: Modifier = Modifier,
) {
    LazyColumn(
        modifier = modifier
            .fillMaxSize()
            .background(SpendLogColors.Canvas),
        contentPadding = PaddingValues(horizontal = 17.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        item {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                if (showBack) {
                    IconButton(onClick = onBack) {
                        Icon(
                            imageVector = Icons.AutoMirrored.Rounded.ArrowBack,
                            contentDescription = "Back",
                            tint = SpendLogColors.Ink,
                        )
                    }
                }
                Column {
                    Text(
                        text = route.title,
                        style = MaterialTheme.typography.headlineMedium,
                        color = SpendLogColors.Ink,
                    )
                    Text(
                        text = "Destination ID: ${route.id} · Scheduled Phase ${route.phaseTag}",
                        style = MaterialTheme.typography.labelSmall,
                        color = SpendLogColors.InkSecondary,
                    )
                }
            }
        }

        if (route == SpendLogRoute.Plan) {
            item {
                SpendLogCard {
                    Text("Planning Destinations", style = MaterialTheme.typography.titleMedium, color = SpendLogColors.Ink)
                    Spacer(modifier = Modifier.height(10.dp))
                    val planTargets = listOf(
                        SpendLogRoute.Budgets,
                        SpendLogRoute.Goals,
                        SpendLogRoute.Salary,
                        SpendLogRoute.Bills,
                        SpendLogRoute.Calendar,
                        SpendLogRoute.Cycle,
                        SpendLogRoute.Challenges,
                        SpendLogRoute.Forecast,
                    )
                    planTargets.forEach { target ->
                        Button(
                            onClick = { onNavigate(target) },
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(vertical = 3.dp),
                            colors = ButtonDefaults.buttonColors(
                                containerColor = SpendLogColors.SoftMint,
                                contentColor = SpendLogColors.Ink,
                            ),
                        ) {
                            Text(target.title)
                        }
                    }
                }
            }
        } else {
            item {
                EmptyStateView(
                    title = "${route.title} (Phase ${route.phaseTag})",
                    description = "Typed Compose navigation shell verified. Full Room persistence, financial calculations, and backend integration will be wired in Phase ${route.phaseTag}.",
                    actionLabel = if (showBack) "Return" else "Open Accounts",
                    onAction = { if (showBack) onBack() else onNavigate(SpendLogRoute.Accounts) },
                )
            }
        }
    }
}
