package app.swade.android.ui.home

import app.swade.android.net.tasks
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowForward
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.Mic
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.automirrored.rounded.Send
import androidx.compose.material.icons.rounded.Verified
import androidx.compose.material.icons.rounded.VerifiedUser
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import app.swade.android.AppGraph
import app.swade.android.net.ApiFailure
import app.swade.android.net.Me
import app.swade.android.net.ServiceItem
import app.swade.android.net.TaskListItem
import app.swade.android.ui.design.Brand
import app.swade.android.ui.design.GlassCard
import app.swade.android.ui.design.LocalGlass
import app.swade.android.ui.design.SectionHeader
import app.swade.android.ui.design.ServiceTile
import app.swade.android.ui.design.StatusChip
import app.swade.android.ui.design.Wordmark
import app.swade.android.ui.design.starterFor
import app.swade.android.ui.tasks.toneFor
import java.time.LocalTime

/**
 * Home: ask anything, start by voice, pick a service, see your open requests.
 * Everything here is real: services come from SwaDe's catalog and requests from
 * the user's own tasks. No offers, ratings or counts are invented.
 */
@Composable
fun HomeScreen(
    graph: AppGraph,
    me: Me?,
    onSend: (String) -> Unit,
    onStartWith: (String) -> Unit,
    onTalk: () -> Unit,
    onOpenTask: (String) -> Unit,
    onAllRequests: () -> Unit,
) {
    var services by remember { mutableStateOf<List<ServiceItem>?>(null) }
    var tasks by remember { mutableStateOf<List<TaskListItem>?>(null) }
    var failed by remember { mutableStateOf(false) }
    var attempt by remember { mutableIntStateOf(0) }
    LaunchedEffect(attempt) {
        failed = false
        // Services and requests load independently; a transient failure is retried once.
        suspend fun <T> withRetry(block: suspend () -> T): T? {
            repeat(2) { i ->
                try {
                    return block()
                } catch (f: ApiFailure) {
                    if (f is ApiFailure.Unauthenticated) { graph.sessions.drop(); return null }
                    if (i == 0 && f.retryable) kotlinx.coroutines.delay(1500) else return null
                }
            }
            return null
        }
        val s = withRetry { graph.api.catalog().services }
        if (s != null) services = s else failed = true
        withRetry { graph.api.tasks().tasks }?.let { tasks = it }
    }

    LazyColumn(
        Modifier.fillMaxWidth().statusBarsPadding().testTag("home"),
        contentPadding = PaddingValues(start = 20.dp, end = 20.dp, top = 8.dp, bottom = 120.dp),
        verticalArrangement = Arrangement.spacedBy(18.dp),
    ) {
        item {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Wordmark(Modifier.weight(1f))
            }
        }
        item {
            val first = me?.fullName?.trim()?.split(" ")?.firstOrNull()?.takeIf { it.isNotBlank() }
            Column {
                Text(greeting() + (first?.let { ", $it" } ?: ""), style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                Text("What can SwaDe do for you today?", style = MaterialTheme.typography.headlineMedium, color = MaterialTheme.colorScheme.onBackground)
            }
        }
        item { AskBar(onSend = onSend, onTalk = onTalk) }
        item { TalkCard(onTalk) }

        item { SectionHeader("Services") }
        item {
            when {
                services == null && !failed -> Box(Modifier.fillMaxWidth().height(120.dp), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
                services.isNullOrEmpty() -> GlassCard(Modifier.fillMaxWidth()) {
                    Text(if (failed) "Couldn't load services. Check your connection." else "No services listed yet.", style = MaterialTheme.typography.bodyMedium)
                    if (failed) TextButton(onClick = { attempt++ }) { Text("Try again") }
                }
                else -> ServiceGrid(services!!) { s -> onStartWith(starterFor(s.label)) }
            }
        }

        val open = tasks.orEmpty().filter { it.open }
        if (open.isNotEmpty()) {
            item {
                SectionHeader("Your requests") {
                    TextButton(onClick = onAllRequests) { Text("See all") }
                }
            }
            item {
                LazyRow(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    items(open.take(8), key = { it.id }) { t -> RequestCard(t) { onOpenTask(t.id) } }
                }
            }
        }

        item { SectionHeader("Why people trust SwaDe") }
        item { TrustStrip() }
    }
}

private fun greeting(): String = when (LocalTime.now().hour) {
    in 5..11 -> "Good morning"
    in 12..16 -> "Good afternoon"
    else -> "Good evening"
}

@Composable
private fun AskBar(onSend: (String) -> Unit, onTalk: () -> Unit) {
    val glass = LocalGlass.current
    var text by rememberSaveable { mutableStateOf("") }
    fun send() {
        val t = text.trim()
        if (t.isNotEmpty()) { onSend(t); text = "" }
    }
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = 60.dp)
            .clip(CircleShape)
            .background(glass.fillStrong)
            .border(1.dp, glass.stroke, CircleShape)
            .padding(start = 18.dp, end = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(Icons.Rounded.Search, contentDescription = null, tint = MaterialTheme.colorScheme.primary)
        Box(Modifier.weight(1f).padding(horizontal = 12.dp)) {
            if (text.isEmpty()) Text("e.g. Fix a leaking tap tomorrow", color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodyLarge, maxLines = 1)
            BasicTextField(
                value = text,
                onValueChange = { if (it.length <= 500) text = it },
                singleLine = true,
                textStyle = MaterialTheme.typography.bodyLarge.copy(color = MaterialTheme.colorScheme.onSurface),
                cursorBrush = SolidColor(MaterialTheme.colorScheme.primary),
                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Send),
                keyboardActions = KeyboardActions(onSend = { send() }),
                modifier = Modifier.fillMaxWidth().testTag("home-ask").semantics { contentDescription = "Ask SwaDe" },
            )
        }
        if (text.isNotBlank()) {
            IconButton(onClick = ::send, modifier = Modifier.size(48.dp).clip(CircleShape).background(Brand.Signature)) {
                Icon(Icons.AutoMirrored.Rounded.Send, contentDescription = "Send", tint = Color.White)
            }
        } else {
            IconButton(onClick = onTalk, modifier = Modifier.size(48.dp).clip(CircleShape).background(Brand.Signature).testTag("home-mic")) {
                Icon(Icons.Rounded.Mic, contentDescription = "Talk to SwaDe", tint = Color.White)
            }
        }
    }
}

@Composable
private fun TalkCard(onTalk: () -> Unit) {
    Box(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(28.dp))
            .background(Brand.Signature)
            // Decorative glow drawn behind, so it never changes the card's size.
            .drawBehind { drawCircle(Color.White.copy(alpha = 0.10f), radius = size.height * 0.75f, center = androidx.compose.ui.geometry.Offset(size.width, 0f)) }
            .clickable(role = Role.Button, onClickLabel = "Talk to SwaDe", onClick = onTalk)
            .padding(20.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text("Just say it", style = MaterialTheme.typography.titleLarge, color = Color.White)
                Text(
                    "Tap and talk, like you'd tell a friend. SwaDe asks what it needs and handles the rest.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = Color.White.copy(alpha = 0.9f),
                )
            }
            Spacer(Modifier.width(12.dp))
            Box(
                Modifier.size(64.dp).clip(CircleShape).background(Color.White.copy(alpha = 0.22f)).border(2.dp, Color.White.copy(alpha = 0.6f), CircleShape),
                contentAlignment = Alignment.Center,
            ) { Icon(Icons.Rounded.Mic, contentDescription = null, tint = Color.White, modifier = Modifier.size(30.dp)) }
        }
    }
}

@Composable
private fun ServiceGrid(services: List<ServiceItem>, onPick: (ServiceItem) -> Unit) {
    // 3 columns: big, easy targets for everyone.
    Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
        services.chunked(3).forEach { row ->
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                row.forEach { s -> ServiceTile(s.id, s.label, onClick = { onPick(s) }, modifier = Modifier.weight(1f).testTag("service-${s.id}")) }
                repeat(3 - row.size) { Spacer(Modifier.weight(1f)) }
            }
        }
    }
}

@Composable
private fun RequestCard(t: TaskListItem, onClick: () -> Unit) {
    GlassCard(Modifier.width(240.dp), onClick = onClick) {
        StatusChip(t.stateLabel, toneFor(t.state))
        Spacer(Modifier.height(10.dp))
        Text(t.title, style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurface, maxLines = 2, overflow = TextOverflow.Ellipsis)
        Spacer(Modifier.height(8.dp))
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text("Open", style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.primary)
            Icon(Icons.AutoMirrored.Rounded.ArrowForward, contentDescription = null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(18.dp))
        }
    }
}

@Composable
private fun TrustStrip() {
    val points: List<Triple<ImageVector, String, String>> = listOf(
        Triple(Icons.Rounded.VerifiedUser, "You stay in control", "Nothing is booked, cancelled or paid without your clear OK."),
        Triple(Icons.Rounded.Lock, "Your number stays private", "Providers see your contact details only once a booking you approved is confirmed."),
        Triple(Icons.Rounded.Verified, "Honest answers", "If no provider is listed near you, SwaDe says so instead of guessing."),
    )
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        points.forEach { (icon, title, body) ->
            GlassCard(Modifier.fillMaxWidth(), contentPadding = 14.dp) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Box(Modifier.size(44.dp).clip(CircleShape).background(Brush.linearGradient(listOf(Brand.Mint, Brand.Sky))), contentAlignment = Alignment.Center) {
                        Icon(icon, contentDescription = null, tint = Color.White)
                    }
                    Column(Modifier.padding(start = 14.dp)) {
                        Text(title, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.onSurface)
                        Text(body, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
            }
        }
    }
}
