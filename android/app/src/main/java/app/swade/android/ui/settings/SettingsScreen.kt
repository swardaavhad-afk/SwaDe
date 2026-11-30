package app.swade.android.ui.settings

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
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
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Slider
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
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
fun SettingsScreen(graph: AppGraph, assistant: AssistantViewModel) {
    val settings by graph.settings.settings.collectAsStateWithLifecycle()
    val wake by graph.wake.status.collectAsStateWithLifecycle()
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val availability = graph.wake.availability()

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
        Modifier.fillMaxSize().statusBarsPadding().verticalScroll(rememberScrollState()).padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Text("Settings", style = MaterialTheme.typography.titleLarge)

        Heading("Wake word")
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
            OutlinedButton(onClick = { graph.settings.update { it.copy(wakeWordEnabled = false) } }) { Text("Stop listening now") }
        }

        Heading("Microphone")
        val micOn = context.checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
        Text(if (micOn) "Allowed. SwaDe uses it only while listening." else "Not allowed. SwaDe will ask when you tap the mic.", style = MaterialTheme.typography.bodyMedium)
        TextButton(onClick = {
            context.startActivity(Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", context.packageName, null)))
        }) { Text("Manage in Android settings") }

        Heading("Voice replies")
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

        Heading("Language")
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

        Heading("Privacy")
        PRIVACY_POINTS.forEach { Text("•  $it", style = MaterialTheme.typography.bodySmall) }
        ToggleRow("Show the conversation on screen", "Kept in memory for this session only, never saved on the phone.", settings.showHistory) { on ->
            graph.settings.update { it.copy(showHistory = on) }
            if (!on) assistant.dispatch(Event.ClearHistory)
        }
        OutlinedButton(onClick = { assistant.dispatch(Event.ClearHistory) }) { Text("Clear this conversation") }
        OutlinedButton(onClick = {
            graph.wake.stop()
            assistant.dispatch(Event.Cancel)
            assistant.dispatch(Event.ClearHistory)
            graph.settings.resetVoice()
        }, modifier = Modifier.testTag("withdraw-consent")) { Text("Turn off voice and withdraw consent") }
        Text(
            "Your tasks and what you asked are kept with your SwaDe account, as on the website. To delete them, use the website or contact SwaDe support.",
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )

        HorizontalDivider()
        OutlinedButton(onClick = {
            graph.wake.stop()
            graph.settings.update { it.copy(wakeWordEnabled = false) }
            assistant.dispatch(Event.Cancel)
            assistant.dispatch(Event.ClearHistory)
            scope.launch { graph.sessions.signOut() }
        }, modifier = Modifier.fillMaxWidth().testTag("sign-out")) { Text("Sign out") }
    }
}

@Composable
private fun Heading(text: String) {
    Text(text, style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.primary, modifier = Modifier.padding(top = 8.dp))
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
