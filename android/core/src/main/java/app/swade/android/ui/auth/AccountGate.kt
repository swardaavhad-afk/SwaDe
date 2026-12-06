package app.swade.android.ui.auth

import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.LocationCity
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material.icons.rounded.Phone
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.material.icons.rounded.VerifiedUser
import androidx.compose.material3.Icon
import app.swade.android.CoreGraph
import app.swade.android.auth.PhoneNumber
import app.swade.android.net.ApiFailure
import app.swade.android.net.Me
import app.swade.android.net.OnboardingBody
import app.swade.android.ui.design.AuroraBackground
import app.swade.android.ui.design.GlassCard
import app.swade.android.ui.design.GlassTextField
import app.swade.android.ui.design.GradientButton
import app.swade.android.ui.design.Wordmark
import kotlinx.coroutines.launch

private sealed interface AccountState {
    data object Checking : AccountState
    data class Ready(val me: Me?) : AccountState
    data class NeedsSetup(val me: Me) : AccountState
}

/**
 * Checks once per sign-in that the account is set up. New accounts finish setup
 * here in the app (name, city, optional phone, terms): the same validation and
 * storage as the website. Offline or server trouble doesn't block: the assistant
 * reports those itself.
 */
@Composable
fun AccountGate(graph: CoreGraph, sessionKey: String, content: @Composable (Me?) -> Unit) {
    var state by remember(sessionKey) { mutableStateOf<AccountState>(AccountState.Checking) }
    var attempt by remember(sessionKey) { mutableIntStateOf(0) }
    LaunchedEffect(sessionKey, attempt) {
        state = AccountState.Checking
        state = try {
            val me = graph.api.me()
            if (me.onboarded) AccountState.Ready(me) else AccountState.NeedsSetup(me)
        } catch (f: ApiFailure) {
            if (f is ApiFailure.Unauthenticated) graph.sessions.drop()
            AccountState.Ready(null)
        }
    }
    when (val s = state) {
        is AccountState.Ready -> content(s.me)
        AccountState.Checking -> AuroraBackground { Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { CircularProgressIndicator() } }
        is AccountState.NeedsSetup -> SetupScreen(graph, s.me, onDone = { attempt++ })
    }
}

@Composable
private fun SetupScreen(graph: CoreGraph, me: Me, onDone: () -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var name by rememberSaveable { mutableStateOf(me.fullName.orEmpty()) }
    var city by rememberSaveable { mutableStateOf("") }
    var phone by rememberSaveable { mutableStateOf("") }
    var terms by rememberSaveable { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    fun submit() {
        if (busy) return
        error = when {
            name.isBlank() -> "Tell us your name."
            city.isBlank() -> "Tell us your city, so SwaDe can find providers near you."
            !terms -> "Please agree to the Terms and Privacy Policy to continue."
            else -> null
        }
        if (error != null) return
        busy = true
        scope.launch {
            try {
                graph.api.onboarding(OnboardingBody(fullName = name.trim(), city = city.trim(), phone = phone.trim().ifEmpty { null }, acceptTerms = true))
                onDone()
            } catch (f: ApiFailure) {
                error = if (f is ApiFailure.Network) "No internet connection. Check it and try again." else f.message ?: "Couldn't save. Please try again."
            } finally { busy = false }
        }
    }

    AuroraBackground {
        Column(
            Modifier.fillMaxSize().safeDrawingPadding().imePadding().verticalScroll(rememberScrollState()).padding(20.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            Wordmark(partner = LocalAuthBranding.current.partner)
            Text("Almost there", style = MaterialTheme.typography.headlineMedium, color = MaterialTheme.colorScheme.onBackground)
            Text("A few details so SwaDe can help you well.", style = MaterialTheme.typography.bodyLarge, color = MaterialTheme.colorScheme.onSurfaceVariant)
            GlassCard(Modifier.fillMaxWidth(), strong = true) {
                Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
                    GlassTextField(name, { if (it.length <= 80) name = it }, "Your name", leading = Icons.Rounded.Person, keyboardOptions = KeyboardOptions(imeAction = ImeAction.Next), modifier = Modifier.testTag("setup-name"))
                    GlassTextField(city, { if (it.length <= 80) city = it }, "Your city", leading = Icons.Rounded.LocationCity, supporting = "Used to find providers near you", keyboardOptions = KeyboardOptions(imeAction = ImeAction.Next), modifier = Modifier.testTag("setup-city"))
                    if (me.phone != null) {
                        // Verified by SMS code: shown, not editable here (change it later in Profile).
                        Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.testTag("setup-verified-phone")) {
                            Icon(Icons.Rounded.VerifiedUser, contentDescription = null, tint = MaterialTheme.colorScheme.tertiary)
                            Text("  ${PhoneNumber.pretty(me.phone)} · verified", style = MaterialTheme.typography.bodyLarge)
                        }
                    } else {
                        GlassTextField(
                            phone, { if (it.length <= 16) phone = it }, "Mobile number (optional)", leading = Icons.Rounded.Phone,
                            supporting = "Shared with a provider only after you confirm a booking",
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone, imeAction = ImeAction.Done),
                            modifier = Modifier.testTag("setup-phone"),
                        )
                    }
                    Row(
                        Modifier.fillMaxWidth().toggleable(value = terms, role = Role.Checkbox, onValueChange = { terms = it }).testTag("setup-terms"),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Checkbox(checked = terms, onCheckedChange = null)
                        Text("I agree to SwaDe's Terms and Privacy Policy", style = MaterialTheme.typography.bodyMedium, modifier = Modifier.padding(start = 8.dp))
                    }
                    Row {
                        TextButton(onClick = { runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(graph.api.webUrl("/terms")))) } }) { Text("Read Terms") }
                        TextButton(onClick = { runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(graph.api.webUrl("/privacy")))) } }) { Text("Read Privacy") }
                    }
                    if (error != null) Text(error!!, color = MaterialTheme.colorScheme.error, modifier = Modifier.testTag("setup-error"))
                    GradientButton("Continue", ::submit, Modifier.fillMaxWidth().testTag("setup-continue"), loading = busy)
                }
            }
            TextButton(onClick = { scope.launch { graph.sessions.signOut() } }) { Text("Sign out") }
        }
    }
}
