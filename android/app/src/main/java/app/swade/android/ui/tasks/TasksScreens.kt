package app.swade.android.ui.tasks

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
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
import androidx.compose.ui.unit.dp
import app.swade.android.AppGraph
import app.swade.android.net.ApiFailure
import app.swade.android.net.TaskDetail
import app.swade.android.net.TaskListItem

/** Loading / loaded / failed, for simple read screens. */
sealed interface Load<out T> {
    data object Loading : Load<Nothing>
    data class Ready<T>(val value: T) : Load<T>
    data class Failed(val message: String, val signedOut: Boolean = false) : Load<Nothing>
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
            Load.Failed(f.message ?: "Something went wrong.")
        }
    }
    return state to { attempt++ }
}

@Composable
private fun Failed(message: String, retry: () -> Unit) {
    Column(Modifier.fillMaxWidth().padding(24.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text(message, color = MaterialTheme.colorScheme.error)
        Button(onClick = retry) { Text("Try again") }
    }
}

@Composable
fun TasksScreen(graph: AppGraph, onOpen: (String) -> Unit) {
    val (load, retry) = rememberLoad("tasks", graph) { graph.api.tasks().tasks }
    Column(Modifier.fillMaxSize().statusBarsPadding().padding(horizontal = 16.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth().padding(vertical = 8.dp)) {
            Text("Your tasks", style = MaterialTheme.typography.titleLarge, modifier = Modifier.weight(1f))
            TextButton(onClick = retry) { Text("Refresh") }
        }
        when (load) {
            Load.Loading -> CircularProgressIndicator(Modifier.padding(24.dp))
            is Load.Failed -> Failed(load.message, retry)
            is Load.Ready -> if (load.value.isEmpty()) {
                Text("No tasks yet. Tell SwaDe what you need on the Assistant tab.", modifier = Modifier.padding(vertical = 24.dp))
            } else {
                LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.testTag("task-list")) {
                    items(load.value, key = { it.id }) { TaskRow(it) { onOpen(it.id) } }
                }
            }
        }
    }
}

@Composable
private fun TaskRow(t: TaskListItem, onClick: () -> Unit) {
    Card(Modifier.fillMaxWidth().clickable(onClick = onClick)) {
        Column(Modifier.padding(14.dp)) {
            Text(t.title, style = MaterialTheme.typography.titleSmall)
            Text(t.stateLabel, style = MaterialTheme.typography.bodySmall, color = if (t.open) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

@Composable
fun TaskDetailScreen(graph: AppGraph, id: String, onBack: () -> Unit, onTalk: (TaskDetail) -> Unit) {
    val (load, retry) = rememberLoad(id, graph) { graph.api.task(id) }
    Column(Modifier.fillMaxSize().statusBarsPadding().padding(horizontal = 16.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth().padding(vertical = 8.dp)) {
            TextButton(onClick = onBack) { Text("‹ Back") }
            Text("Task", style = MaterialTheme.typography.titleLarge, modifier = Modifier.weight(1f))
        }
        when (load) {
            Load.Loading -> CircularProgressIndicator(Modifier.padding(24.dp))
            is Load.Failed -> Failed(load.message, retry)
            is Load.Ready -> {
                val d = load.value
                LazyColumn(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    item {
                        Text(d.task.title, style = MaterialTheme.typography.headlineSmall)
                        Text(d.task.stateLabel, color = MaterialTheme.colorScheme.primary)
                    }
                    item { Card { Text(d.summary, modifier = Modifier.padding(14.dp), style = MaterialTheme.typography.bodyLarge) } }
                    item {
                        Button(onClick = { onTalk(d) }, modifier = Modifier.testTag("talk-about")) {
                            Text(if (d.pendingAction != null) "Review and decide" else "Talk to SwaDe about this")
                        }
                    }
                    section("Plan", d.plan.map { "${it.title} · ${it.status}" + (it.availability?.let { a -> " ($a)" } ?: "") })
                    section("Requests to providers", d.requests.map { "${it.provider ?: "Provider"}: ${it.status}" })
                    section("Quotes", d.quotes.map { "${it.provider ?: "Provider"}: ${it.price}" + (it.scope?.let { s -> " · $s" } ?: "") })
                    section("Booking", d.bookings.map { b ->
                        listOfNotNull("${b.provider ?: "Provider"}: ${b.status}", b.visit?.let { "Visit $it" }, b.proposed?.let { "Proposed new time $it" }).joinToString(" · ")
                    })
                    section("Problems reported", d.issues.map { "${it.summary} · ${it.status ?: ""}" })
                    item { TextButton(onClick = retry) { Text("Refresh") } }
                }
            }
        }
    }
}

private fun androidx.compose.foundation.lazy.LazyListScope.section(title: String, lines: List<String>) {
    if (lines.isEmpty()) return
    item {
        HorizontalDivider()
        Text(title, style = MaterialTheme.typography.titleSmall, modifier = Modifier.padding(top = 6.dp))
    }
    items(lines) { Text(it, style = MaterialTheme.typography.bodyMedium) }
}
