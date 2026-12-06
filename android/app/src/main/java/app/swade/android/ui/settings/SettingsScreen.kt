package app.swade.android.ui.settings

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import app.swade.android.ui.design.Brand
import app.swade.android.ui.design.GlassButton
import app.swade.android.ui.design.GlassCard
import app.swade.android.ui.design.GradientButton
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Slider
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.testTag
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import app.swade.android.AppGraph
import app.swade.android.settings.VOICE_LANGUAGES
import app.swade.android.ui.consent.PRIVACY_POINTS
import app.swade.android.voice.AssistantViewModel
import app.swade.android.voice.Event
import app.swade.android.wake.WakeAvailability
import app.swade.android.wake.WakeStatus
import kotlinx.coroutines.launch

@Composable
fun SettingsScreen(graph: AppGraph, assistant: AssistantViewModel, name: String? = null) {
    val settings by graph.settings.settings.collectAsStateWithLifecycle()
    val wake by graph.wake.status.collectAsStateWithLifecycle()
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val availability = graph.wake.availability()

    var micOn by remember { mutableStateOf(context.checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) }
    var micAsked by remember { mutableStateOf(false) }
    val activity = context as? android.app.Activity
    val askMicOnly = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted -> micOn = granted }
    // Re-check when the user comes back from Android settings.
    val lifecycleOwner = androidx.lifecycle.compose.LocalLifecycleOwner.current
    androidx.compose.runtime.DisposableEffect(lifecycleOwner) {
        val observer = androidx.lifecycle.LifecycleEventObserver { _, event ->
            if (event == androidx.lifecycle.Lifecycle.Event.ON_RESUME) {
                micOn = context.checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }
    val askMic = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) graph.settings.update { it.copy(wakeWordEnabled = true) }
    }
    val askNotifications = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { _ ->
        // The listening notification is required; without permission Android still shows it in the task manager.
        if (context.checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) graph.settings.update { it.copy(wakeWordEnabled = true) }
        else askMic.launch(Manifest.permission.RECORD_AUDIO)
    }
    fun enableWake() {
        when {
            Build.VERSION.SDK_INT >= 33 && context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED ->
                askNotifications.launch(Manifest.permission.POST_NOTIFICATIONS)
            context.checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED -> askMic.launch(Manifest.permission.RECORD_AUDIO)
            else -> graph.settings.update { it.copy(wakeWordEnabled = true) }
        }
    }

    Column(
        Modifier.fillMaxSize().statusBarsPadding().verticalScroll(rememberScrollState()).padding(start = 20.dp, end = 20.dp, top = 8.dp, bottom = 120.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Text("Profile", style = MaterialTheme.typography.headlineMedium, color = MaterialTheme.colorScheme.onBackground)
        GlassCard(Modifier.fillMaxWidth(), strong = true) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.size(56.dp).clip(CircleShape).background(Brand.Signature), contentAlignment = Alignment.Center) {
                    Text((name?.trim()?.firstOrNull() ?: 'S').uppercase(), color = Color.White, style = MaterialTheme.typography.titleLarge)
                }
                Column(Modifier.padding(start = 14.dp)) {
                    Text(name?.takeIf { it.isNotBlank() } ?: "Your account", style = MaterialTheme.typography.titleLarge)
                    Text("Signed in to SwaDe", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
        }

        Section("Mobile number") { PhoneSection(graph) }

        Section("Wake word") {
            ToggleRow(
                title = "Listen for \"Hey SwaDe\"",
                detail = when (val w = wake) {
                    WakeStatus.Listening -> "On. Listening on this device; a notification shows while it's on."
                    WakeStatus.Paused -> "On (paused while SwaDe listens to you)."
                    WakeStatus.Starting -> "Starting…"
                    is WakeStatus.Unavailable -> w.reason
                    is WakeStatus.Failed -> w.reason
                    WakeStatus.Off -> if (availability is WakeAvailability.Unavailable) availability.reason else "Off. Use the mic button to talk."
                },
                checked = settings.wakeWordEnabled,
                enabled = availability == WakeAvailability.Ready,
                tag = "wake-toggle",
            ) { on -> if (on) enableWake() else graph.settings.update { it.copy(wakeWordEnabled = false) } }
            if (settings.wakeWordEnabled) {
                GlassButton("Stop listening now", onClick = { graph.settings.update { it.copy(wakeWordEnabled = false) } })
            }
        }

        Section("Microphone") {
            Text(
                if (micOn) "Allowed. SwaDe uses it only while you're talking to it." else "Not allowed yet. Allow it to talk to SwaDe instead of typing.",
                style = MaterialTheme.typography.bodyMedium,
            )
            if (!micOn) {
                GradientButton("Allow microphone", onClick = {
                    // Android shows its own permission prompt; if it was refused permanently, open settings instead.
                    if (activity != null && !activity.shouldShowRequestPermissionRationale(Manifest.permission.RECORD_AUDIO) && micAsked) {
                        context.startActivity(Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", context.packageName, null)))
                    } else {
                        micAsked = true
                        askMicOnly.launch(Manifest.permission.RECORD_AUDIO)
                    }
                }, modifier = Modifier.testTag("allow-mic"))
            }
            TextButton(onClick = {
                context.startActivity(Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", context.packageName, null)))
            }) { Text("Manage in Android settings") }
        }

        Section("Voice replies") {
            ToggleRow("Speak replies aloud", "Replies are always shown on screen too.", settings.voiceReplies, tag = "voice-replies") { on ->
                graph.settings.update { it.copy(voiceReplies = on) }
            }
            Text("Speaking speed: ${"%.1f".format(settings.speechRate)}×", style = MaterialTheme.typography.bodyMedium)
            Slider(
                value = settings.speechRate,
                onValueChange = { v -> graph.settings.update { it.copy(speechRate = (v * 10).toInt() / 10f) } },
                valueRange = 0.5f..2.0f,
                steps = 14,
                modifier = Modifier.testTag("speech-rate"),
            )
        }

        Section("Language") {
            VOICE_LANGUAGES.forEach { lang ->
                Row(
                    Modifier.fillMaxWidth().selectable(selected = settings.language == lang.tag, enabled = lang.supported, role = Role.RadioButton) {
                        graph.settings.update { it.copy(language = lang.tag) }
                    },
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    RadioButton(selected = settings.language == lang.tag, onClick = null, enabled = lang.supported)
                    Text(lang.label + if (lang.supported) "" else " · coming later", color = if (lang.supported) MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
        }

        Section("Privacy") {
            PRIVACY_POINTS.forEach { Text("•  $it", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant) }
            ToggleRow("Show the conversation on screen", "Kept in memory for this session only, never saved on the phone.", settings.showHistory) { on ->
                graph.settings.update { it.copy(showHistory = on) }
                if (!on) assistant.dispatch(Event.ClearHistory)
            }
            GlassButton("Clear this conversation", onClick = { assistant.dispatch(Event.ClearHistory) })
            GlassButton("Turn off voice and withdraw consent", onClick = {
                graph.wake.stop()
                assistant.dispatch(Event.Cancel)
                assistant.dispatch(Event.ClearHistory)
                graph.settings.resetVoice()
            }, modifier = Modifier.testTag("withdraw-consent"))
            Text(
                "Your tasks and what you asked are kept with your SwaDe account, as on the website. To delete them, use the website or contact SwaDe support.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }

        GradientButton("Sign out", onClick = {
            graph.wake.stop()
            graph.settings.update { it.copy(wakeWordEnabled = false) }
            assistant.dispatch(Event.Cancel)
            assistant.dispatch(Event.ClearHistory)
            scope.launch { graph.sessions.signOut() }
        }, brush = Brand.Sunrise, modifier = Modifier.fillMaxWidth().testTag("sign-out"))
    }
}

@Composable
private fun Section(title: String, content: @Composable () -> Unit) {
    GlassCard(Modifier.fillMaxWidth()) {
        Text(title, style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.primary)
        Column(Modifier.padding(top = 8.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) { content() }
    }
}

@Composable
private fun ToggleRow(title: String, detail: String, checked: Boolean, enabled: Boolean = true, tag: String? = null, onChange: (Boolean) -> Unit) {
    Row(
        Modifier.fillMaxWidth()
            .toggleable(value = checked, enabled = enabled, role = Role.Switch, onValueChange = onChange)
            .let { if (tag != null) it.testTag(tag) else it },
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f)) {
            Text(title, style = MaterialTheme.typography.bodyLarge)
            Text(detail, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        Switch(checked = checked, onCheckedChange = null, enabled = enabled)
    }
}
