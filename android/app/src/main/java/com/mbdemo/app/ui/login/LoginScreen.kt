package com.mbdemo.app.ui.login

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AssistChip
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.mbdemo.app.ui.TestTags

/** Seeded customers (backend/functions/src/service/seed.ts). Shown in Dev builds only. */
private val TEST_ACCOUNTS = listOf(
    Triple("alex", "alex@mbdemo.test", "Eligible"),
    Triple("sam", "sam@mbdemo.test", "Not eligible"),
    Triple("jo", "jo@mbdemo.test", "£100 allowance"),
)
private const val TEST_PASSWORD = "Passw0rd!"

@Composable
fun LoginScreen(vm: LoginViewModel, envName: String, showTestAccounts: Boolean, onSignedIn: () -> Unit) {
    val state by vm.state.collectAsStateWithLifecycle()
    LaunchedEffect(state.signedIn) { if (state.signedIn) onSignedIn() }

    Column(
        Modifier
            .fillMaxSize()
            .imePadding()
            .verticalScroll(rememberScrollState())
            .padding(24.dp)
            .testTag(TestTags.LOGIN_SCREEN),
        verticalArrangement = Arrangement.Center,
    ) {
        Text(
            "MB-Demo",
            style = MaterialTheme.typography.displaySmall,
            color = MaterialTheme.colorScheme.primary,
            modifier = Modifier.testTag(TestTags.LOGIN_TITLE),
        )
        Text(
            "Sign in to add money · $envName",
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.testTag(TestTags.LOGIN_SUBTITLE),
        )
        Spacer(Modifier.height(32.dp))
        OutlinedTextField(
            value = state.email,
            onValueChange = vm::onEmail,
            label = { Text("Email") },
            singleLine = true,
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email, imeAction = ImeAction.Next),
            modifier = Modifier.fillMaxWidth().testTag(TestTags.LOGIN_EMAIL),
        )
        Spacer(Modifier.height(12.dp))
        OutlinedTextField(
            value = state.password,
            onValueChange = vm::onPassword,
            label = { Text("Password") },
            singleLine = true,
            visualTransformation = PasswordVisualTransformation(),
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password, imeAction = ImeAction.Done),
            keyboardActions = KeyboardActions(onDone = { vm.submit() }),
            modifier = Modifier.fillMaxWidth().testTag(TestTags.LOGIN_PASSWORD),
        )
        state.error?.let {
            Spacer(Modifier.height(12.dp))
            Text(it, color = MaterialTheme.colorScheme.error, modifier = Modifier.testTag(TestTags.LOGIN_ERROR))
        }
        Spacer(Modifier.height(24.dp))
        Button(
            onClick = vm::submit,
            enabled = state.canSubmit,
            modifier = Modifier.fillMaxWidth().height(52.dp).testTag(TestTags.LOGIN_SUBMIT),
        ) {
            if (state.loading) CircularProgressIndicator(Modifier.size(22.dp), strokeWidth = 2.dp) else Text("Sign in")
        }
        if (showTestAccounts) {
            Spacer(Modifier.height(32.dp))
            Text(
                "Test accounts (Dev only)",
                style = MaterialTheme.typography.labelLarge,
                modifier = Modifier.testTag(TestTags.LOGIN_TEST_ACCOUNTS_LABEL),
            )
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                TEST_ACCOUNTS.forEach { (name, email, note) ->
                    AssistChip(
                        onClick = { vm.fill(email, TEST_PASSWORD) },
                        label = { Text("$name · $note") },
                        modifier = Modifier.testTag(TestTags.loginTestAccount(name)),
                    )
                }
            }
        }
    }
}
