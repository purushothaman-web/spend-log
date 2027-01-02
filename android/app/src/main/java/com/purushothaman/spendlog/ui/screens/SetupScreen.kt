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
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.purushothaman.spendlog.core.designsystem.SpendLogCard
import com.purushothaman.spendlog.core.designsystem.SpendLogColors
import com.purushothaman.spendlog.data.auth.AuthRepository
import kotlinx.coroutines.launch

@Composable
fun SetupScreen(
    authRepository: AuthRepository,
    onSaved: () -> Unit,
    onBack: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val scope = rememberCoroutineScope()
    var persona by remember { mutableStateOf("salaried") }
    var workspaceName by remember { mutableStateOf("Personal") }
    var currency by remember { mutableStateOf("INR") }
    var timezone by remember { mutableStateOf("Asia/Kolkata") }

    LazyColumn(
        modifier = modifier
            .fillMaxSize()
            .background(SpendLogColors.Canvas),
        contentPadding = PaddingValues(horizontal = 17.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        item {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                IconButton(onClick = onBack) {
                    Icon(Icons.AutoMirrored.Rounded.ArrowBack, contentDescription = "Back", tint = SpendLogColors.Ink)
                }
                Text("Preferences & Setup", style = MaterialTheme.typography.headlineMedium, color = SpendLogColors.Ink)
            }
        }

        item {
            SpendLogCard {
                Text("Profile Persona", style = MaterialTheme.typography.titleMedium, color = SpendLogColors.Ink)
                Spacer(modifier = Modifier.height(8.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    listOf("salaried", "student", "freelance").forEach { p ->
                        FilterChip(
                            selected = persona == p,
                            onClick = { persona = p },
                            label = { Text(p.replaceFirstChar { it.uppercase() }) },
                        )
                    }
                }
                Spacer(modifier = Modifier.height(10.dp))
                OutlinedTextField(
                    value = workspaceName,
                    onValueChange = { workspaceName = it },
                    label = { Text("Workspace Name") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
                Spacer(modifier = Modifier.height(8.dp))
                OutlinedTextField(
                    value = currency,
                    onValueChange = { currency = it.uppercase() },
                    label = { Text("Currency (default INR)") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
                Spacer(modifier = Modifier.height(8.dp))
                OutlinedTextField(
                    value = timezone,
                    onValueChange = { timezone = it },
                    label = { Text("Timezone") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
                Spacer(modifier = Modifier.height(14.dp))
                Button(
                    onClick = {
                        scope.launch {
                            authRepository.setupLocalOnlyMode(
                                name = workspaceName.ifBlank { "Personal" },
                                currency = currency.ifBlank { "INR" },
                                timezone = timezone.ifBlank { "Asia/Kolkata" },
                                persona = persona,
                            )
                            onSaved()
                        }
                    },
                    modifier = Modifier.fillMaxWidth(),
                    colors = ButtonDefaults.buttonColors(containerColor = SpendLogColors.EmeraldAction),
                ) {
                    Text("Save Setup")
                }
            }
        }
    }
}
