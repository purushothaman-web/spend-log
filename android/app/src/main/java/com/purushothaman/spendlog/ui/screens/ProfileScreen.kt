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
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import com.purushothaman.spendlog.core.designsystem.SpendLogCard
import com.purushothaman.spendlog.core.designsystem.SpendLogColors
import com.purushothaman.spendlog.core.network.SessionDto
import com.purushothaman.spendlog.core.network.UserDto
import com.purushothaman.spendlog.data.auth.AuthRepository
import com.purushothaman.spendlog.data.auth.AuthResult
import kotlinx.coroutines.launch

@Composable
fun ProfileScreen(
    user: UserDto?,
    principalId: String,
    authRepository: AuthRepository,
    onOpenWelcome: () -> Unit,
    onBack: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var sessions by remember { mutableStateOf<List<SessionDto>>(emptyList()) }
    var confirmEmail by remember { mutableStateOf("") }
    var statusMsg by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(user?.id) {
        if (user != null) {
            sessions = (authRepository.listSessions() as? AuthResult.Success)?.data.orEmpty()
        }
    }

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
                Text("Profile & Identity", style = MaterialTheme.typography.headlineMedium, color = SpendLogColors.Ink)
            }
        }

        item {
            SpendLogCard {
                if (user == null) {
                    Text("Active Mode: $principalId", style = MaterialTheme.typography.titleMedium, color = SpendLogColors.Ink)
                    Spacer(modifier = Modifier.height(6.dp))
                    Text("Sign in to sync across devices and manage active sessions.", style = MaterialTheme.typography.bodyMedium, color = SpendLogColors.InkSecondary)
                    Spacer(modifier = Modifier.height(12.dp))
                    Button(
                        onClick = onOpenWelcome,
                        modifier = Modifier.fillMaxWidth(),
                        colors = ButtonDefaults.buttonColors(containerColor = SpendLogColors.EmeraldAction),
                    ) {
                        Text("Sign In / Switch Mode")
                    }
                } else {
                    Text(user.name.ifBlank { user.email }, style = MaterialTheme.typography.titleLarge, color = SpendLogColors.Ink)
                    Text(user.email, style = MaterialTheme.typography.bodyMedium, color = SpendLogColors.InkSecondary)
                    Spacer(modifier = Modifier.height(6.dp))
                    Text(
                        "2FA: ${if (user.totpEnabled) "Enabled" else "Off"} · Google: ${if (user.hasGoogleLinked) "Linked" else "Not linked"}",
                        style = MaterialTheme.typography.labelSmall,
                        color = SpendLogColors.InkSecondary,
                    )
                    Spacer(modifier = Modifier.height(12.dp))
                    OutlinedButton(
                        onClick = { scope.launch { authRepository.logout(context) } },
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Text("Sign Out Safely")
                    }
                }
            }
        }

        if (user != null) {
            item {
                SpendLogCard {
                    Text("Active Sessions (${sessions.size})", style = MaterialTheme.typography.titleMedium, color = SpendLogColors.Ink)
                    Spacer(modifier = Modifier.height(8.dp))
                    sessions.forEach { s ->
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(s.deviceLabel.ifBlank { "Device" }, style = MaterialTheme.typography.bodyLarge, color = SpendLogColors.Ink)
                                Text(s.ipMasked, style = MaterialTheme.typography.labelSmall, color = SpendLogColors.InkSecondary)
                            }
                            TextButton(
                                onClick = {
                                    scope.launch {
                                        authRepository.revokeSession(s.id)
                                        sessions = (authRepository.listSessions() as? AuthResult.Success)?.data.orEmpty()
                                    }
                                },
                            ) {
                                Text("Revoke", color = SpendLogColors.Rose)
                            }
                        }
                    }
                }
            }

            item {
                SpendLogCard(containerColor = SpendLogColors.RoseSoft) {
                    Text("Delete Account", style = MaterialTheme.typography.titleMedium, color = SpendLogColors.Ink)
                    Spacer(modifier = Modifier.height(6.dp))
                    OutlinedTextField(
                        value = confirmEmail,
                        onValueChange = { confirmEmail = it },
                        label = { Text("Type your email to confirm deletion") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    if (statusMsg != null) {
                        Spacer(modifier = Modifier.height(6.dp))
                        Text(statusMsg!!, style = MaterialTheme.typography.bodyMedium, color = SpendLogColors.Rose)
                    }
                    Spacer(modifier = Modifier.height(10.dp))
                    Button(
                        onClick = {
                            scope.launch {
                                statusMsg = when (val res = authRepository.deleteAccount(confirmEmail, context)) {
                                    is AuthResult.Success -> {
                                        confirmEmail = ""
                                        res.data
                                    }
                                    is AuthResult.Error -> res.message
                                    AuthResult.RequiresTwoFactor -> null
                                }
                            }
                        },
                        modifier = Modifier.fillMaxWidth(),
                        colors = ButtonDefaults.buttonColors(containerColor = SpendLogColors.Rose),
                    ) {
                        Text("Permanently Delete Account")
                    }
                }
            }
        }
    }
}
