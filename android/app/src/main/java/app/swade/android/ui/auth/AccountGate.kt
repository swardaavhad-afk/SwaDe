package app.swade.android.ui.auth

import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.dp
import app.swade.android.AppGraph
import app.swade.android.net.ApiFailure
import kotlinx.coroutines.launch

private enum class AccountState { CHECKING, READY, NOT_ONBOARDED }

/**
 * Checks once per sign-in that the account can use the app. Accounts that haven't
 * finished setup (name, city, terms) on the website get a clear screen with a
 * button to do it, instead of an error on every request. Other failures (offline,
 * server busy) don't block: the assistant reports those itself.
 */
@Composable
fun AccountGate(graph: AppGraph, sessionKey: String, content: @Composable () -> Unit) {
    var state by remember(sessionKey) { mutableStateOf(AccountState.CHECKING) }
    var attempt by remember(sessionKey) { mutableIntStateOf(0) }
    LaunchedEffect(sessionKey, attempt) {
        state = AccountState.CHECKING
        state = try {
            graph.api.me()
            AccountState.READY
        } catch (f: ApiFailure) {
            if (f is ApiFailure.Server && f.code == "NOT_ONBOARDED") AccountState.NOT_ONBOARDED else AccountState.READY
        }
    }
    when (state) {
        AccountState.READY -> content()
        AccountState.CHECKING -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
        AccountState.NOT_ONBOARDED -> FinishSetupScreen(graph, onCheckAgain = { attempt++ })
    }
}

@Composable
private fun FinishSetupScreen(graph: AppGraph, onCheckAgain: () -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    Surface(Modifier.fillMaxSize()) {
        Column(
            Modifier.safeDrawingPadding().padding(24.dp).fillMaxWidth(),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            Text("Finish setting up your account", style = MaterialTheme.typography.headlineSmall)
            Text(
                "SwaDe needs your name, your city and your agreement to the terms before it can work on requests. " +
                    "This takes a minute on the SwaDe website. Sign in there with the same email and password.",
                style = MaterialTheme.typography.bodyLarge,
            )
            Button(
                onClick = {
                    runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(graph.api.webUrl("/onboarding")))) }
                },
                modifier = Modifier.fillMaxWidth().testTag("finish-setup"),
            ) { Text("Open the SwaDe website") }
            OutlinedButton(onClick = onCheckAgain, modifier = Modifier.fillMaxWidth().testTag("check-again")) { Text("I've finished: check again") }
            TextButton(onClick = { scope.launch { graph.sessions.signOut() } }) { Text("Sign out") }
        }
    }
}
