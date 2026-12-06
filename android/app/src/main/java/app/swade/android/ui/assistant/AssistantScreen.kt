package app.swade.android.ui.assistant

import android.Manifest
import android.content.Intent
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.wrapContentWidth
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.GraphicEq
import androidx.compose.material.icons.rounded.Mic
import androidx.compose.material.icons.automirrored.rounded.Send
import androidx.compose.material3.IconButton
import androidx.compose.ui.semantics.Role
import app.swade.android.ui.design.Brand
import app.swade.android.ui.design.GlassButton
import app.swade.android.ui.design.GlassCard
import app.swade.android.ui.design.LocalGlass
import app.swade.android.ui.design.StatusChip
import app.swade.android.ui.design.Tone
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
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
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.scale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import app.swade.android.AppGraph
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
fun AssistantScreen(
    vm: AssistantViewModel,
    graph: AppGraph,
    onOpenTask: (String) -> Unit,
    typed: String = "",
    onTypedChange: (String) -> Unit = {},
) {
    val s by vm.state.collectAsStateWithLifecycle()
    val level by vm.level.collectAsStateWithLifecycle()
    val wake by graph.wake.status.collectAsStateWithLifecycle()
    val settings by graph.settings.settings.collectAsStateWithLifecycle()
    val context = LocalContext.current
    val glass = LocalGlass.current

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
            onTypedChange("")
        }
    }
    val listening = s.phase == Phase.LISTENING || s.phase == Phase.WAKE

    Column(Modifier.fillMaxSize().statusBarsPadding().imePadding().padding(horizontal = 20.dp)) {
        Row(Modifier.fillMaxWidth().padding(vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
            Text("Assistant", style = MaterialTheme.typography.headlineMedium, color = MaterialTheme.colorScheme.onBackground, modifier = Modifier.weight(1f))
            WakeChip(wake, settings.wakeWordEnabled)
        }

        val listState = rememberLazyListState()
        LazyColumn(
            Modifier.weight(1f).fillMaxWidth(),
            state = listState,
            verticalArrangement = Arrangement.spacedBy(12.dp),
            contentPadding = androidx.compose.foundation.layout.PaddingValues(bottom = 12.dp),
        ) {
            if (settings.showHistory && s.history.size > 1) {
                items(s.history.dropLast(1)) { h -> Bubble(h.text, h.fromUser) }
                item {
                    TextButton(onClick = { vm.dispatch(Event.ClearHistory) }) { Text("Clear conversation") }
                }
            }
            item {
                Text(
                    phaseLabel(s),
                    style = MaterialTheme.typography.titleMedium,
                    color = MaterialTheme.colorScheme.primary,
                    modifier = Modifier.padding(top = 4.dp).testTag("phase").semantics { liveRegion = LiveRegionMode.Polite },
                )
            }
            s.taskTitle?.let { title ->
                item {
                    GlassCard(Modifier.fillMaxWidth().testTag("task-chip"), onClick = { s.taskId?.let(onOpenTask) }, contentPadding = 14.dp) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Column(Modifier.weight(1f)) {
                                Text(title, style = MaterialTheme.typography.titleSmall, maxLines = 1)
                                s.taskState?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant) }
                            }
                            Text("Open ›", style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.primary)
                        }
                    }
                }
            }
            if (s.partial.isNotBlank() && (s.phase == Phase.LISTENING || s.phase == Phase.WAKE || s.phase == Phase.PROCESSING)) {
                item {
                    Text("“${s.partial}”", style = MaterialTheme.typography.headlineSmall, color = MaterialTheme.colorScheme.onBackground, modifier = Modifier.testTag("transcript"))
                }
            }
            if (s.phase == Phase.PROCESSING || s.phase == Phase.EXECUTING) {
                item { ThinkingDots() }
            }
            s.message?.let { msg ->
                if (s.phase != Phase.PROCESSING) {
                    item {
                        val bad = s.phase == Phase.ERROR || s.phase == Phase.OFFLINE || s.phase == Phase.PERMISSION
                        GlassCard(Modifier.fillMaxWidth(), strong = true) {
                            Row(verticalAlignment = Alignment.Top) {
                                Box(
                                    Modifier.size(32.dp).clip(CircleShape).background(if (bad) androidx.compose.ui.graphics.SolidColor(MaterialTheme.colorScheme.error) else Brand.Signature),
                                    contentAlignment = Alignment.Center,
                                ) { Text("S", color = androidx.compose.ui.graphics.Color.White, style = MaterialTheme.typography.labelLarge) }
                                Text(
                                    msg,
                                    style = MaterialTheme.typography.bodyLarge,
                                    color = if (bad) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurface,
                                    modifier = Modifier.padding(start = 12.dp).testTag("reply").semantics { liveRegion = LiveRegionMode.Polite },
                                )
                            }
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
                    GlassButton("${h.label} (opens the website)", onClick = {
                        runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(graph.api.webUrl(h.path)))) }
                    }, modifier = Modifier.testTag("handoff"))
                }
            }
            if (s.retryable) {
                item { GlassButton("Retry", onClick = { vm.dispatch(Event.Retry) }, modifier = Modifier.testTag("retry")) }
            }
            if (s.phase == Phase.PERMISSION) {
                item {
                    GlassButton("Open app settings", onClick = {
                        context.startActivity(Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", context.packageName, null)))
                    })
                }
            }
            if (s.phase == Phase.IDLE && s.message == null) {
                item {
                    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text("Try saying", style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        listOf("I need a plumber to fix a leaking tap tomorrow", "What's happening with my booking?", "Show me my quotes", "What can you do?").forEach { q ->
                            GlassCard(Modifier.fillMaxWidth(), onClick = { onTypedChange(q) }, contentPadding = 14.dp) {
                                Text("“$q”", style = MaterialTheme.typography.bodyLarge)
                            }
                        }
                    }
                }
            }
        }

        // Controls: stop / start over, the big mic orb.
        Row(Modifier.fillMaxWidth().padding(vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.weight(1f)) {
                if (listening || s.phase == Phase.SPEAKING) {
                    GlassButton("Stop", onClick = { vm.dispatch(Event.Stop) }, modifier = Modifier.testTag("stop"))
                }
            }
            MicOrb(listening = listening, level = level, enabled = !s.busy && vm.speechAvailable, onClick = ::onMic)
            Box(Modifier.weight(1f), contentAlignment = Alignment.CenterEnd) {
                if (s.phase != Phase.IDLE) {
                    TextButton(onClick = { vm.dispatch(Event.Cancel) }, enabled = !s.busy, modifier = Modifier.testTag("cancel")) { Text("Start over") }
                }
            }
        }
        if (!vm.speechAvailable) {
            Text("Speech recognition isn't available on this device. You can type instead.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error)
        }
        Row(
            Modifier
                .fillMaxWidth()
                .padding(bottom = 104.dp, top = 6.dp)
                .clip(CircleShape)
                .background(glass.fillStrong)
                .border(1.dp, glass.stroke, CircleShape)
                .padding(start = 18.dp, end = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(Modifier.weight(1f).padding(vertical = 16.dp)) {
                if (typed.isEmpty()) Text("Or type to SwaDe", color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodyLarge)
                BasicTextField(
                    value = typed,
                    onValueChange = { if (it.length <= 1000) onTypedChange(it) },
                    enabled = !s.busy,
                    textStyle = MaterialTheme.typography.bodyLarge.copy(color = MaterialTheme.colorScheme.onSurface),
                    cursorBrush = androidx.compose.ui.graphics.SolidColor(MaterialTheme.colorScheme.primary),
                    keyboardOptions = KeyboardOptions(imeAction = ImeAction.Send),
                    keyboardActions = KeyboardActions(onSend = { send() }),
                    modifier = Modifier.fillMaxWidth().testTag("type").semantics { contentDescription = "Type to SwaDe" },
                )
            }
            IconButton(
                onClick = ::send,
                enabled = typed.isNotBlank() && !s.busy,
                modifier = Modifier.size(48.dp).clip(CircleShape).background(if (typed.isNotBlank()) Brand.Signature else androidx.compose.ui.graphics.SolidColor(glass.fill)),
            ) { Icon(Icons.AutoMirrored.Rounded.Send, contentDescription = "Send", tint = androidx.compose.ui.graphics.Color.White) }
        }
    }
}

/** Chat bubble for the on-screen conversation (kept in memory only). */
@Composable
private fun Bubble(text: String, fromUser: Boolean) {
    val glass = LocalGlass.current
    Row(Modifier.fillMaxWidth(), horizontalArrangement = if (fromUser) Arrangement.End else Arrangement.Start) {
        Text(
            text,
            style = MaterialTheme.typography.bodyMedium,
            color = if (fromUser) androidx.compose.ui.graphics.Color.White else MaterialTheme.colorScheme.onSurface,
            modifier = Modifier
                .fillMaxWidth(0.82f)
                .wrapContentWidth(if (fromUser) Alignment.End else Alignment.Start)
                .clip(RoundedCornerShape(20.dp, 20.dp, if (fromUser) 6.dp else 20.dp, if (fromUser) 20.dp else 6.dp))
                .background(if (fromUser) Brand.Signature else androidx.compose.ui.graphics.SolidColor(glass.fillStrong))
                .padding(horizontal = 14.dp, vertical = 10.dp),
        )
    }
}

/** The big voice button: a gradient orb that pulses with your voice while listening. */
@Composable
private fun MicOrb(listening: Boolean, level: Float, enabled: Boolean, onClick: () -> Unit) {
    val pulse by animateFloatAsState(if (listening) 1f + level * 0.3f else 1f, label = "mic")
    val transition = rememberInfiniteTransition(label = "halo")
    val halo by transition.animateFloat(1f, 1.35f, infiniteRepeatable(tween(1400), RepeatMode.Reverse), label = "h")
    Box(contentAlignment = Alignment.Center, modifier = Modifier.size(112.dp)) {
        if (listening) {
            Box(Modifier.size(84.dp).scale(halo).clip(CircleShape).background(Brand.Accent.copy(alpha = 0.25f)))
        }
        Box(
            Modifier
                .size(84.dp)
                .scale(pulse)
                .clip(CircleShape)
                .background(if (listening) Brand.Sunrise else Brand.Signature)
                .border(3.dp, androidx.compose.ui.graphics.Color.White.copy(alpha = 0.45f), CircleShape)
                .clickable(enabled = enabled, role = Role.Button, onClick = onClick)
                .testTag("mic")
                .semantics { contentDescription = if (listening) "Stop listening" else "Talk to SwaDe" },
            contentAlignment = Alignment.Center,
        ) {
            Icon(if (listening) Icons.Rounded.GraphicEq else Icons.Rounded.Mic, contentDescription = null, tint = androidx.compose.ui.graphics.Color.White, modifier = Modifier.size(38.dp))
        }
    }
}

@Composable
private fun ThinkingDots() {
    val transition = rememberInfiniteTransition(label = "dots")
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(vertical = 6.dp)) {
        repeat(3) { i ->
            val a by transition.animateFloat(0.25f, 1f, infiniteRepeatable(tween(600, delayMillis = i * 180), RepeatMode.Reverse), label = "d$i")
            Box(Modifier.size(12.dp).clip(CircleShape).background(MaterialTheme.colorScheme.primary.copy(alpha = a)))
        }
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
    StatusChip(text, if (on) Tone.Success else Tone.Neutral, Modifier.testTag("wake-status"))
}
