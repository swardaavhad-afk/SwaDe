package app.swade.android.ui.tasks

import app.swade.android.net.tasks
import app.swade.android.net.task
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material.icons.rounded.Inbox
import androidx.compose.material.icons.rounded.Mic
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import app.swade.android.AppGraph
import app.swade.android.net.ApiFailure
import app.swade.android.net.TaskDetail
import app.swade.android.net.TaskListItem
import app.swade.android.ui.design.GlassButton
import app.swade.android.ui.design.GlassCard
import app.swade.android.ui.design.GradientButton
import app.swade.android.ui.design.IconBadge
import app.swade.android.ui.design.StatusChip
import app.swade.android.ui.design.Tone

/** Loading / loaded / failed, for simple read screens. */
sealed interface Load<out T> {
    data object Loading : Load<Nothing>
    data class Ready<T>(val value: T) : Load<T>
    data class Failed(val message: String, val signedOut: Boolean = false) : Load<Nothing>
}

/** Colour for a task state: waiting on you (brand), in progress (warning), done (success), stopped (neutral/danger). */
fun toneFor(state: String): Tone = when (state) {
    "AWAITING_APPROVAL", "NEEDS_INFORMATION", "OPTIONS_READY", "REQUIRES_HUMAN" -> Tone.Brand
    "COMPLETED", "CONFIRMED" -> Tone.Success
    "CANCELLED", "UNSUPPORTED" -> Tone.Neutral
    "FAILED" -> Tone.Danger
    else -> Tone.Warning
}

@Composable
private fun <T> rememberLoad(key: Any, graph: AppGraph, fetch: suspend () -> T): Pair<Load<T>, () -> Unit> {
    var attempt by remember { mutableIntStateOf(0) }
    var state by remember(key) { mutableStateOf<Load<T>>(Load.Loading) }
    LaunchedEffect(key, attempt) {
        state = Load.Loading
        state = try {
            Load.Ready(fetch())
        } catch (f: ApiFailure) {
            if (f is ApiFailure.Unauthenticated) graph.sessions.drop()
            Load.Failed(if (f is ApiFailure.Network) "No internet connection." else f.message ?: "Something went wrong.")
        }
    }
    return state to { attempt++ }
}

@Composable
private fun Failed(message: String, retry: () -> Unit) {
    GlassCard(Modifier.fillMaxWidth()) {
        Text(message, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodyLarge)
        Spacer(Modifier.height(12.dp))
        GlassButton("Try again", retry, icon = Icons.Rounded.Refresh)
    }
}

@Composable
private fun Header(title: String, onBack: (() -> Unit)? = null, onRefresh: (() -> Unit)? = null) {
    Row(Modifier.fillMaxWidth().padding(vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
        if (onBack != null) {
            IconButton(onClick = onBack, modifier = Modifier.semantics { contentDescription = "Back" }) {
                Icon(Icons.AutoMirrored.Rounded.ArrowBack, contentDescription = null, tint = MaterialTheme.colorScheme.onBackground)
            }
        }
        Text(title, style = MaterialTheme.typography.headlineMedium, color = MaterialTheme.colorScheme.onBackground, modifier = Modifier.weight(1f))
        if (onRefresh != null) {
            IconButton(onClick = onRefresh, modifier = Modifier.semantics { contentDescription = "Refresh" }) {
                Icon(Icons.Rounded.Refresh, contentDescription = null, tint = MaterialTheme.colorScheme.onBackground)
            }
        }
    }
}

@Composable
fun TasksScreen(graph: AppGraph, onOpen: (String) -> Unit) {
    val (load, retry) = rememberLoad("tasks", graph) { graph.api.tasks().tasks }
    Column(Modifier.fillMaxSize().statusBarsPadding().padding(horizontal = 20.dp)) {
        Header("Your requests", onRefresh = retry)
        when (load) {
            Load.Loading -> Box(Modifier.fillMaxWidth().padding(32.dp), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
            is Load.Failed -> Failed(load.message, retry)
            is Load.Ready -> if (load.value.isEmpty()) {
                GlassCard(Modifier.fillMaxWidth().padding(top = 12.dp)) {
                    IconBadge(Icons.Rounded.Inbox)
                    Spacer(Modifier.height(12.dp))
                    Text("No requests yet", style = MaterialTheme.typography.titleLarge)
                    Text("Tell SwaDe what you need from Home or the Assistant, and it shows up here.", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            } else {
                LazyColumn(
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                    contentPadding = PaddingValues(bottom = 120.dp),
                    modifier = Modifier.testTag("task-list"),
                ) {
                    items(load.value, key = { it.id }) { TaskRow(it) { onOpen(it.id) } }
                }
            }
        }
    }
}

@Composable
private fun TaskRow(t: TaskListItem, onClick: () -> Unit) {
    GlassCard(Modifier.fillMaxWidth(), onClick = onClick, contentPadding = 16.dp) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text(t.title, style = MaterialTheme.typography.titleMedium, maxLines = 2, overflow = TextOverflow.Ellipsis)
                Spacer(Modifier.height(8.dp))
                StatusChip(t.stateLabel, toneFor(t.state))
            }
            Icon(Icons.Rounded.ChevronRight, contentDescription = null, tint = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

@Composable
fun TaskDetailScreen(graph: AppGraph, id: String, onBack: () -> Unit, onTalk: (TaskDetail) -> Unit) {
    val (load, retry) = rememberLoad(id, graph) { graph.api.task(id) }
    Column(Modifier.fillMaxSize().statusBarsPadding().padding(horizontal = 20.dp)) {
        Header("Request", onBack = onBack, onRefresh = retry)
        when (load) {
            Load.Loading -> Box(Modifier.fillMaxWidth().padding(32.dp), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
            is Load.Failed -> Failed(load.message, retry)
            is Load.Ready -> {
                val d = load.value
                LazyColumn(verticalArrangement = Arrangement.spacedBy(12.dp), contentPadding = PaddingValues(bottom = 40.dp)) {
                    item {
                        GlassCard(Modifier.fillMaxWidth(), strong = true) {
                            StatusChip(d.task.stateLabel, toneFor(d.task.state))
                            Spacer(Modifier.height(10.dp))
                            Text(d.task.title, style = MaterialTheme.typography.headlineSmall)
                            Spacer(Modifier.height(8.dp))
                            Text(d.summary, style = MaterialTheme.typography.bodyLarge, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                    item {
                        GradientButton(
                            if (d.pendingAction != null) "Review and decide" else "Talk to SwaDe about this",
                            onClick = { onTalk(d) },
                            icon = Icons.Rounded.Mic,
                            modifier = Modifier.fillMaxWidth().testTag("talk-about"),
                        )
                    }
                    section("Plan", d.plan.map { "${it.title} · ${it.status}" + (it.availability?.let { a -> " ($a)" } ?: "") })
                    section("Requests to providers", d.requests.map { "${it.provider ?: "Provider"}: ${it.status}" })
                    section("Quotes", d.quotes.map { "${it.provider ?: "Provider"}: ${it.price}" + (it.scope?.let { s -> " · $s" } ?: "") })
                    section("Booking", d.bookings.map { b ->
                        listOfNotNull("${b.provider ?: "Provider"}: ${b.status}", b.visit?.let { "Visit $it" }, b.proposed?.let { "Proposed new time $it" }).joinToString(" · ")
                    })
                    section("Problems reported", d.issues.map { "${it.summary} · ${it.status ?: ""}" })
                }
            }
        }
    }
}

private fun LazyListScope.section(title: String, lines: List<String>) {
    if (lines.isEmpty()) return
    item {
        GlassCard(Modifier.fillMaxWidth()) {
            Text(title, style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.primary)
            lines.forEach { line ->
                Row(Modifier.padding(top = 10.dp), verticalAlignment = Alignment.Top) {
                    Box(Modifier.padding(top = 8.dp).size(6.dp).let { it }) {
                        androidx.compose.foundation.Canvas(Modifier.size(6.dp)) { drawCircle(color = androidx.compose.ui.graphics.Color(0xFF3B82F6)) }
                    }
                    Text(line, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.padding(start = 10.dp))
                }
            }
        }
    }
}
