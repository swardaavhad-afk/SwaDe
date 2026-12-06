package app.swade.android.ui.settings

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.PhoneAndroid
import androidx.compose.material.icons.rounded.VerifiedUser
import androidx.compose.material3.Icon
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
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import app.swade.android.CoreGraph
import app.swade.android.auth.PhoneNumber
import app.swade.android.net.ApiFailure
import app.swade.android.ui.design.GlassButton
import app.swade.android.ui.design.GlassTextField
import app.swade.android.ui.design.GradientButton
import kotlinx.coroutines.launch

private enum class PhoneStep { VIEW, ENTER, CODE }

/**
 * Verified mobile number: add or change it with an SMS code sent to the new
 * number (Supabase Auth phone change). The profile copy is updated by the server
 * from what Supabase verified, never from what the app sends.
 */
@Composable
fun PhoneSection(graph: CoreGraph) {
    val scope = rememberCoroutineScope()
    var current by remember { mutableStateOf<String?>(null) }
    var contact by remember { mutableStateOf<String?>(null) }
    var smsOn by remember { mutableStateOf(false) }
    var reload by remember { mutableIntStateOf(0) }
    var step by remember { mutableStateOf(PhoneStep.VIEW) }
    var raw by remember { mutableStateOf("") }
    var pending by remember { mutableStateOf("") }
    var code by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var info by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(reload) {
        runCatching { graph.api.me() }.getOrNull()?.let { current = it.phone; contact = it.contactPhone }
        smsOn = runCatching { graph.sessions.methods().phone }.getOrDefault(false)
    }
    fun message(e: Throwable) = when (e) {
        is ApiFailure.Network -> "No internet connection. Check it and try again."
        is ApiFailure -> e.message ?: "That didn't work. Please try again."
        else -> "That didn't work. Please try again."
    }

    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Icon(if (current != null) Icons.Rounded.VerifiedUser else Icons.Rounded.PhoneAndroid, contentDescription = null, tint = MaterialTheme.colorScheme.tertiary)
            Text(
                "  " + (current?.let { "${PhoneNumber.pretty(it)} · verified" }
                    ?: contact?.let { "${PhoneNumber.pretty(it)} · not verified yet" }
                    ?: "No mobile number added"),
                style = MaterialTheme.typography.bodyLarge,
                modifier = Modifier.testTag("profile-phone"),
            )
        }
        info?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.tertiary) }
        when (step) {
            PhoneStep.VIEW ->
                if (smsOn) {
                    GlassButton(if (current == null) "Add mobile number" else "Change number", onClick = { step = PhoneStep.ENTER; error = null; info = null }, modifier = Modifier.testTag("change-phone"))
                } else {
                    // SMS verification isn't available yet: the number can still be saved (marked not verified).
                    Text(
                        "You can verify it by SMS code once SwaDe switches that on. Until then it's used only for your bookings.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    GlassButton(if (contact == null) "Add mobile number" else "Change number", onClick = { step = PhoneStep.ENTER; error = null; info = null }, modifier = Modifier.testTag("change-phone"))
                }
            PhoneStep.ENTER -> {
                GlassTextField(
                    raw, { v -> raw = v.filter { it.isDigit() || it == ' ' || it == '+' }.take(16) }, "New mobile number (+91)",
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone, imeAction = ImeAction.Done),
                    modifier = Modifier.testTag("new-phone"),
                )
                error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
                GradientButton(if (smsOn) "Send code" else "Save number", onClick = {
                    val e164 = PhoneNumber.normalize(raw)
                    when {
                        e164 == null -> error = "Enter a valid 10-digit Indian mobile number."
                        e164 == current || (!smsOn && e164 == contact) -> error = "That's already your number."
                        !smsOn -> {
                            busy = true; error = null
                            scope.launch {
                                try {
                                    graph.api.saveContactPhone(e164)
                                    info = "Number saved. It isn't verified yet."
                                    step = PhoneStep.VIEW
                                    reload++
                                } catch (e: Throwable) { error = message(e) } finally { busy = false }
                            }
                        }
                        else -> {
                            busy = true; error = null
                            scope.launch {
                                try { graph.sessions.changePhone(e164); pending = e164; code = ""; step = PhoneStep.CODE } catch (e: Throwable) { error = message(e) } finally { busy = false }
                            }
                        }
                    }
                }, loading = busy, modifier = Modifier.fillMaxWidth())
                TextButton(onClick = { step = PhoneStep.VIEW }) { Text("Cancel") }
            }
            PhoneStep.CODE -> {
                Text("Enter the 6-digit code sent to ${PhoneNumber.pretty(pending)}.", style = MaterialTheme.typography.bodyMedium)
                GlassTextField(
                    code, { v -> code = v.filter(Char::isDigit).take(6) }, "Code",
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword, imeAction = ImeAction.Done),
                    modifier = Modifier.testTag("phone-change-code"),
                )
                error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
                GradientButton("Verify", onClick = {
                    busy = true; error = null
                    scope.launch {
                        try {
                            graph.sessions.verifyPhoneChange(pending, code)
                            runCatching { graph.api.syncPhone() }
                            info = "Number updated."
                            step = PhoneStep.VIEW
                            reload++
                        } catch (e: Throwable) { error = message(e) } finally { busy = false }
                    }
                }, enabled = code.length == 6, loading = busy, modifier = Modifier.fillMaxWidth())
                TextButton(onClick = { step = PhoneStep.ENTER }) { Text("Change the number") }
            }
        }
    }
}

