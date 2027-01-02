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
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import com.google.android.libraries.identity.googleid.GetGoogleIdOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import com.purushothaman.spendlog.BuildConfig
import com.purushothaman.spendlog.core.designsystem.SpendLogCard
import com.purushothaman.spendlog.core.designsystem.SpendLogColors
import com.purushothaman.spendlog.core.designsystem.SpendLogRibbonLogo
import com.purushothaman.spendlog.data.auth.AuthRepository
import com.purushothaman.spendlog.data.auth.AuthResult
import kotlinx.coroutines.launch

@Composable
fun WelcomeScreen(
    authRepository: AuthRepository,
    onAuthenticated: () -> Unit,
    onBack: () -> Unit,
    modifier: Modifier = Modifier,
    showBack: Boolean = true,
    sessionExpiredNotice: Boolean = false,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var mode by remember { mutableStateOf("login") }
    var email by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var name by remember { mutableStateOf("") }
    var totpCode by remember { mutableStateOf("") }
    var needs2fa by remember { mutableStateOf(false) }
    var statusMsg by remember { mutableStateOf<String?>(null) }
    var isBusy by remember { mutableStateOf(false) }

    LazyColumn(
        modifier = modifier
            .fillMaxSize()
            .background(SpendLogColors.Canvas),
        contentPadding = PaddingValues(horizontal = 17.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        item {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                if (showBack) {
                    IconButton(onClick = onBack) {
                        Icon(Icons.AutoMirrored.Rounded.ArrowBack, contentDescription = "Back", tint = SpendLogColors.Ink)
                    }
                }
                SpendLogRibbonLogo(size = 28.dp)
                Text("SpendLog Account", style = MaterialTheme.typography.titleLarge, color = SpendLogColors.Ink)
            }
        }

        if (sessionExpiredNotice) {
            item {
                SpendLogCard(containerColor = SpendLogColors.RoseSoft) {
                    Text("Session expired or revoked", style = MaterialTheme.typography.titleSmall, color = SpendLogColors.Ink)
                    Text(
                        "Your local encrypted records and pending sync queue are safely preserved. Sign in again to resume syncing.",
                        style = MaterialTheme.typography.bodySmall,
                        color = SpendLogColors.InkSecondary,
                    )
                }
            }
        }

        item {
            SpendLogCard {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    listOf("login" to "Sign In", "register" to "Register", "forgot" to "Reset").forEach { (id, label) ->
                        FilterChip(
                            selected = mode == id,
                            onClick = {
                                mode = id
                                needs2fa = false
                                statusMsg = null
                            },
                            label = { Text(label) },
                        )
                    }
                }
                Spacer(modifier = Modifier.height(10.dp))

                OutlinedTextField(
                    value = email,
                    onValueChange = { email = it },
                    label = { Text("Email") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )

                if (mode == "register") {
                    Spacer(modifier = Modifier.height(8.dp))
                    OutlinedTextField(
                        value = name,
                        onValueChange = { name = it },
                        label = { Text("Name") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                }

                if (mode != "forgot") {
                    Spacer(modifier = Modifier.height(8.dp))
                    OutlinedTextField(
                        value = password,
                        onValueChange = { password = it },
                        label = { Text("Password") },
                        visualTransformation = PasswordVisualTransformation(),
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                }

                if (needs2fa) {
                    Spacer(modifier = Modifier.height(8.dp))
                    OutlinedTextField(
                        value = totpCode,
                        onValueChange = { totpCode = it },
                        label = { Text("6-digit 2FA or Recovery Code") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                }

                if (statusMsg != null) {
                    Spacer(modifier = Modifier.height(8.dp))
                    Text(statusMsg!!, style = MaterialTheme.typography.bodyMedium, color = SpendLogColors.EmeraldAction)
                }

                Spacer(modifier = Modifier.height(12.dp))
                Button(
                    enabled = !isBusy,
                    onClick = {
                        scope.launch {
                            isBusy = true
                            statusMsg = null
                            when (mode) {
                                "login" -> {
                                    when (val res = authRepository.login(email, password, totpCode.ifBlank { null })) {
                                        is AuthResult.Success -> onAuthenticated()
                                        AuthResult.RequiresTwoFactor -> {
                                            needs2fa = true
                                            statusMsg = "Enter your 6-digit authenticator code."
                                        }
                                        is AuthResult.Error -> statusMsg = res.message
                                    }
                                }
                                "register" -> {
                                    when (val res = authRepository.register(email, password, name.ifBlank { null })) {
                                        is AuthResult.Success -> statusMsg = res.data
                                        is AuthResult.Error -> statusMsg = res.message
                                        AuthResult.RequiresTwoFactor -> Unit
                                    }
                                }
                                "forgot" -> {
                                    when (val res = authRepository.forgotPassword(email)) {
                                        is AuthResult.Success -> statusMsg = res.data
                                        is AuthResult.Error -> statusMsg = res.message
                                        AuthResult.RequiresTwoFactor -> Unit
                                    }
                                }
                            }
                            isBusy = false
                        }
                    },
                    modifier = Modifier.fillMaxWidth(),
                    colors = ButtonDefaults.buttonColors(containerColor = SpendLogColors.EmeraldAction),
                ) {
                    Text(
                        when (mode) {
                            "register" -> "Create Cloud Account"
                            "forgot" -> "Send Reset Link"
                            else -> if (needs2fa) "Verify & Sign In" else "Sign In"
                        }
                    )
                }

                if (mode == "login") {
                    TextButton(
                        onClick = {
                            scope.launch {
                                statusMsg = when (val r = authRepository.resendVerification(email)) {
                                    is AuthResult.Success -> r.data
                                    is AuthResult.Error -> r.message
                                    AuthResult.RequiresTwoFactor -> null
                                }
                            }
                        },
                    ) {
                        Text("Resend verification email", color = SpendLogColors.EmeraldAction)
                    }

                    Spacer(modifier = Modifier.height(6.dp))
                    OutlinedButton(
                        onClick = {
                            if (BuildConfig.GOOGLE_WEB_CLIENT_ID.isBlank()) {
                                statusMsg = "Google Sign-In requires GOOGLE_WEB_CLIENT_ID configured in build properties."
                                return@OutlinedButton
                            }
                            scope.launch {
                                isBusy = true
                                runCatching {
                                    val cm = CredentialManager.create(context)
                                    val option = GetGoogleIdOption.Builder()
                                        .setFilterByAuthorizedAccounts(false)
                                        .setServerClientId(BuildConfig.GOOGLE_WEB_CLIENT_ID)
                                        .build()
                                    val req = GetCredentialRequest.Builder().addCredentialOption(option).build()
                                    val res = cm.getCredential(context, req)
                                    val cred = res.credential
                                    if (cred is CustomCredential && cred.type == GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL) {
                                        val googleCred = GoogleIdTokenCredential.createFrom(cred.data)
                                        when (val authRes = authRepository.loginWithGoogle(googleCred.idToken, totpCode.ifBlank { null })) {
                                            is AuthResult.Success -> onAuthenticated()
                                            is AuthResult.RequiresTwoFactor -> {
                                                needs2fa = true
                                                statusMsg = "Enter your 2FA code to finish Google Sign-In"
                                            }
                                            is AuthResult.Error -> statusMsg = authRes.message
                                        }
                                    } else {
                                        statusMsg = "Unsupported Google credential type"
                                    }
                                }.onFailure { statusMsg = it.message ?: "Google Sign-In cancelled" }
                                isBusy = false
                            }
                        },
                        enabled = !isBusy,
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Text("Continue with Google")
                    }
                }
            }
        }

        if (BuildConfig.DEBUG) {
            item {
                SpendLogCard {
                    Text("Developer / Test Modes (Debug Only)", style = MaterialTheme.typography.titleMedium, color = SpendLogColors.Ink)
                    Spacer(modifier = Modifier.height(8.dp))
                    OutlinedButton(
                        onClick = {
                            scope.launch {
                                authRepository.setupLocalOnlyMode()
                                onAuthenticated()
                            }
                        },
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Text("Use Private Local-Only Mode")
                    }
                    Spacer(modifier = Modifier.height(8.dp))
                    OutlinedButton(
                        onClick = {
                            scope.launch {
                                authRepository.enterDemoMode()
                                onAuthenticated()
                            }
                        },
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Text("Explore Isolated Demo Mode")
                    }
                }
            }
        }
    }
}
