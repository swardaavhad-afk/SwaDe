package app.swade.android.ui.assistant

import android.Manifest
import android.content.Intent
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.AssistChip
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilledIconButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.scale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import app.swade.android.AppGraph
import app.swade.android.R
import app.swade.android.voice.AssistantState
import app.swade.android.voice.AssistantViewModel
import app.swade.android.voice.Event
import app.swade.android.voice.Phase
import app.swade.android.wake.WakeStatus

fun phaseLabel(s: AssistantState): String = when (s.phase) {
    Phase.IDLE -> "Tap the mic and tell SwaDe what you need"
    Phase.WAKE -> "Yes? I'm listening…"
    Phase.LISTENING -> if (s.listeningForConfirmation) "Listening for yes or no…" else "Listening…"
    Phase.PROCESSING -> "Working on it…"
    Phase.SPEAKING -> "SwaDe"
    Phase.CONFIRMATION -> "Your confirmation is needed"
    Phase.EXECUTING -> "Doing it…"
    Phase.COMPLETED -> "SwaDe"
    Phase.ERROR -> "Something went wrong"
    Phase.OFFLINE -> "You're offline"
    Phase.PERMISSION -> "Microphone access needed"
}

@Composable
fun AssistantScreen(vm: AssistantViewModel, graph: AppGraph, onOpenTask: (String) -> Unit) {
    val s by vm.state.collectAsStateWithLifecycle()
    val level by vm.level.collectAsStateWithLifecycle()
    val wake by graph.wake.status.collectAsStateWithLifecycle()
    val settings by graph.settings.settings.collectAsStateWithLifecycle()
    val context = LocalContext.current
    var typed by rememberSaveable { mutableStateOf("") }

    val micPermission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) vm.dispatch(Event.MicPressed) else vm.dispatch(Event.MicPermissionMissing)
    }
    fun onMic() {
        if (s.phase != Phase.LISTENING && context.checkSelfPermission(Manifest.permission.RECORD_AUDIO) != android.content.pm.PackageManager.PERMISSION_GRANTED) {
            micPermission.launch(Manifest.permission.RECORD_AUDIO)
        } else vm.dispatch(Event.MicPressed)
    }
    fun send() {
        val t = typed.trim()
        if (t.isNotEmpty() && !s.busy) {
            vm.dispatch(Event.Typed(t))
            typed = ""
        }
    }

    Column(Modifier.fillMaxSize().statusBarsPadding().imePadding().padding(horizontal = 16.dp)) {
        Row(Modifier.fillMaxWidth().padding(vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
            Text("Hey SwaDe", style = MaterialTheme.typography.titleLarge, modifier = Modifier.weight(1f))
            WakeChip(wake, settings.wakeWordEnabled)
        }

        val listState = rememberLazyListState()
        LazyColumn(Modifier.weight(1f).fillMaxWidth(), state = listState, verticalArrangement = Arrangement.spacedBy(12.dp)) {
            item {
                Text(
                    phaseLabel(s),
                    style = MaterialTheme.typography.titleMedium,
                    color = MaterialTheme.colorScheme.primary,
                    modifier = Modifier.padding(top = 8.dp).testTag("phase").semantics { liveRegion = LiveRegionMode.Polite },
                )
            }
            s.taskTitle?.let { title ->
                item {
                    AssistChip(onClick = { s.taskId?.let(onOpenTask) }, label = { Text("$title · ${s.taskState ?: ""}") }, modifier = Modifier.testTag("task-chip"))
                }
            }
            if (s.partial.isNotBlank() && (s.phase == Phase.LISTENING || s.phase == Phase.WAKE || s.phase == Phase.PROCESSING)) {
                item {
                    Text("“${s.partial}”", style = MaterialTheme.typography.headlineSmall, modifier = Modifier.testTag("transcript"))
                }
            }
            if (s.phase == Phase.PROCESSING || s.phase == Phase.EXECUTING) {
                item { CircularProgressIndicator(Modifier.size(28.dp)) }
            }
            s.message?.let { msg ->
                if (s.phase != Phase.PROCESSING) {
                    item {
                        Card(
                            colors = CardDefaults.cardColors(
                                containerColor = if (s.phase == Phase.ERROR || s.phase == Phase.OFFLINE || s.phase == Phase.PERMISSION) MaterialTheme.colorScheme.errorContainer else MaterialTheme.colorScheme.surfaceContainerHigh,
                            ),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Text(msg, style = MaterialTheme.typography.bodyLarge, modifier = Modifier.padding(16.dp).testTag("reply").semantics { liveRegion = LiveRegionMode.Polite })
                        }
                    }
                }
            }
            s.pending?.let { p ->
                if (s.phase == Phase.CONFIRMATION || s.phase == Phase.EXECUTING || (s.phase == Phase.LISTENING && s.listeningForConfirmation)) {
                    item {
                        ConfirmationCard(
                            pending = p,
                            hint = s.hint,
                            busy = s.busy,
                            onConfirm = { ack -> vm.dispatch(Event.ConfirmTapped(ack)) },
                            onDecline = { vm.dispatch(Event.DeclineTapped) },
                        )
                    }
                }
            }
            s.handoff?.let { h ->
                item {
                    OutlinedButton(onClick = {
                        runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(graph.api.webUrl(h.path)))) }
                    }, modifier = Modifier.testTag("handoff")) { Text("${h.label} (opens the website)") }
                }
            }
            if (s.retryable) {
                item { TextButton(onClick = { vm.dispatch(Event.Retry) }, modifier = Modifier.testTag("retry")) { Text("Retry") } }
            }
            if (s.phase == Phase.PERMISSION) {
                item {
                    TextButton(onClick = {
                        context.startActivity(Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", context.packageName, null)))
                    }) { Text("Open app settings") }
                }
            }
            if (settings.showHistory && s.history.size > 1) {
                item { Text("This conversation", style = MaterialTheme.typography.labelLarge, modifier = Modifier.padding(top = 12.dp)) }
                items(s.history.dropLast(1).reversed()) { h ->
                    Text(
                        (if (h.fromUser) "You: " else "SwaDe: ") + h.text,
                        style = MaterialTheme.typography.bodyMedium,
                        color = if (h.fromUser) MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                item { TextButton(onClick = { vm.dispatch(Event.ClearHistory) }) { Text("Clear conversation") } }
            }
            if (s.phase == Phase.IDLE && s.message == null) {
                item {
                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text("Try saying:", style = MaterialTheme.typography.labelLarge)
                        listOf("I need a plumber to fix a leaking tap tomorrow", "What's happening with my booking?", "Show me my quotes", "Help").forEach {
                            Text("“$it”", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                }
            }
        }

        // Controls: stop / cancel, the mic, and the text fallback.
        Row(Modifier.fillMaxWidth().padding(vertical = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
            if (s.phase == Phase.LISTENING || s.phase == Phase.SPEAKING || s.phase == Phase.WAKE) {
                OutlinedButton(onClick = { vm.dispatch(Event.Stop) }, modifier = Modifier.testTag("stop")) { Text("Stop") }
            }
            if (s.phase != Phase.IDLE) {
                TextButton(onClick = { vm.dispatch(Event.Cancel) }, enabled = !s.busy, modifier = Modifier.testTag("cancel")) { Text("Start over") }
            }
            Spacer(Modifier.weight(1f))
            val listening = s.phase == Phase.LISTENING || s.phase == Phase.WAKE
            val pulse by animateFloatAsState(if (listening) 1f + level * 0.25f else 1f, label = "mic")
            Box(Modifier.scale(pulse)) {
                FilledIconButton(
                    onClick = ::onMic,
                    enabled = !s.busy && vm.speechAvailable,
                    modifier = Modifier.size(64.dp).testTag("mic").semantics { contentDescription = if (listening) "Stop listening" else "Talk to SwaDe" },
                    colors = IconButtonDefaults.filledIconButtonColors(
                        containerColor = if (listening) MaterialTheme.colorScheme.secondary else MaterialTheme.colorScheme.primary,
                    ),
                ) { Icon(painterResource(R.drawable.ic_mic), contentDescription = null, modifier = Modifier.size(30.dp)) }
            }
        }
        if (!vm.speechAvailable) {
            Text("Speech recognition isn't available on this device. You can type instead.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error)
        }
        OutlinedTextField(
            value = typed,
            onValueChange = { if (it.length <= 1000) typed = it },
            placeholder = { Text("Or type to SwaDe") },
            singleLine = true,
            enabled = !s.busy,
            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Send),
            keyboardActions = KeyboardActions(onSend = { send() }),
            trailingIcon = { TextButton(onClick = ::send, enabled = typed.isNotBlank() && !s.busy) { Text("Send") } },
            modifier = Modifier.fillMaxWidth().padding(bottom = 8.dp).testTag("type"),
        )
    }
}

@Composable
private fun WakeChip(status: WakeStatus, enabled: Boolean) {
    val (text, on) = when (status) {
        WakeStatus.Listening -> "Wake word on" to true
        WakeStatus.Paused -> "Wake word paused" to true
        WakeStatus.Starting -> "Starting…" to false
        is WakeStatus.Unavailable -> "Wake word unavailable" to false
        is WakeStatus.Failed -> "Wake word stopped" to false
        WakeStatus.Off -> (if (enabled) "Wake word off" else "Push to talk") to false
    }
    Row(verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.size(8.dp).clip(CircleShape).background(if (on) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outline))
        Text(" $text", style = MaterialTheme.typography.labelMedium, modifier = Modifier.testTag("wake-status"))
    }
}
