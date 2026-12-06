package app.swade.android

import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import android.Manifest
import android.content.pm.PackageManager
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Home
import androidx.compose.material.icons.rounded.Mic
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material.icons.automirrored.rounded.ReceiptLong
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import app.swade.android.net.Me
import app.swade.android.ui.design.AuroraBackground
import app.swade.android.ui.design.Brand
import app.swade.android.ui.design.LocalGlass
import app.swade.android.ui.home.HomeScreen
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.navigation.NavType
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import androidx.navigation.navArgument
import app.swade.android.ui.SwadeTheme
import app.swade.android.ui.assistant.AssistantScreen
import app.swade.android.ui.auth.AccountGate
import app.swade.android.ui.auth.SignInScreen
import app.swade.android.ui.consent.ConsentScreen
import app.swade.android.ui.settings.SettingsScreen
import app.swade.android.ui.tasks.TaskDetailScreen
import app.swade.android.ui.tasks.TasksScreen
import app.swade.android.voice.AssistantViewModel
import app.swade.android.voice.Event

class MainActivity : ComponentActivity() {
    private val graph get() = (application as SwadeApp).graph
    /** Incremented when the "Tap to talk" notification opens the app. */
    private var talkRequests by mutableIntStateOf(0)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        if (isTalkRequest(intent)) talkRequests++
        setContent { SwadeTheme { Root(graph, talkRequests) } }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        if (isTalkRequest(intent)) talkRequests++
    }

    /** Only SwaDe's own notification (which carries the per-process nonce) may start listening. */
    private fun isTalkRequest(i: Intent?): Boolean =
        i?.action == ACTION_TALK && i.getStringExtra(EXTRA_NONCE) == graph.wake.talkNonce

    override fun onStart() {
        super.onStart()
        graph.wake.appVisible = true
    }

    override fun onStop() {
        graph.wake.appVisible = false
        super.onStop()
    }

    companion object {
        const val ACTION_TALK = "app.swade.android.TALK"
        const val EXTRA_NONCE = "app.swade.android.NONCE"
    }
}

@Composable
private fun Root(graph: AppGraph, talkRequests: Int) {
    val session by graph.sessions.session.collectAsStateWithLifecycle()
    val settings by graph.settings.settings.collectAsStateWithLifecycle()
    val current = session
    if (current == null) {
        SignInScreen(graph)
        return
    }
    AccountGate(graph, sessionKey = current.userId) { me ->
        if (!settings.voiceConsent) {
            ConsentScreen(onAccept = { graph.settings.update { it.copy(voiceConsent = true) } })
        } else {
            SignedIn(graph, talkRequests, me)
        }
    }
}

private val TABS = listOf(
    Triple("home", "Home", Icons.Rounded.Home),
    Triple("assistant", "Assistant", Icons.Rounded.Mic),
    Triple("tasks", "Requests", Icons.AutoMirrored.Rounded.ReceiptLong),
    Triple("settings", "Profile", Icons.Rounded.Person),
)

@Composable
private fun SignedIn(graph: AppGraph, talkRequests: Int, me: Me?) {
    val nav = rememberNavController()
    val assistant: AssistantViewModel = viewModel()
    val entry by nav.currentBackStackEntryAsState()
    val route = entry?.destination?.route
    // Text being written to SwaDe, shared by Home (service tiles) and the Assistant.
    var draft by rememberSaveable { mutableStateOf("") }
    val context = LocalContext.current
    fun go(r: String) = nav.navigate(r) { launchSingleTop = true; popUpTo("home") }

    val micPermission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        assistant.dispatch(if (granted) Event.MicPressed else Event.MicPermissionMissing)
    }

    // Opened from the "Hey SwaDe heard you" notification: start listening (the app is now visible).
    LaunchedEffect(talkRequests) {
        if (talkRequests > 0) {
            go("assistant")
            assistant.dispatch(Event.WakeDetected)
        }
    }
    // Wake word: only when the user turned it on, and only started while the app is visible.
    val settings by graph.settings.settings.collectAsStateWithLifecycle()
    LaunchedEffect(settings.wakeWordEnabled) {
        if (settings.wakeWordEnabled) graph.wake.start() else graph.wake.stop()
    }

    AuroraBackground {
        NavHost(nav, startDestination = "home", modifier = Modifier.fillMaxSize()) {
            composable("home") {
                HomeScreen(
                    graph,
                    me,
                    onSend = { text -> go("assistant"); assistant.dispatch(Event.Typed(text)) },
                    onStartWith = { starter -> draft = starter; go("assistant") },
                    onTalk = {
                        go("assistant")
                        if (context.checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) assistant.dispatch(Event.MicPressed)
                        else micPermission.launch(Manifest.permission.RECORD_AUDIO)
                    },
                    onOpenTask = { nav.navigate("task/$it") },
                    onAllRequests = { go("tasks") },
                )
            }
            composable("assistant") { AssistantScreen(assistant, graph, onOpenTask = { nav.navigate("task/$it") }, typed = draft, onTypedChange = { draft = it }) }
            composable("tasks") { TasksScreen(graph, onOpen = { nav.navigate("task/$it") }) }
            composable("task/{id}", arguments = listOf(navArgument("id") { type = NavType.StringType })) {
                TaskDetailScreen(graph, it.arguments?.getString("id").orEmpty(), onBack = { nav.popBackStack() }, onTalk = { detail ->
                    go("assistant")
                    assistant.dispatch(Event.Focus(detail))
                })
            }
            composable("settings") { SettingsScreen(graph, assistant, me?.fullName) }
        }
        if (route == null || !route.startsWith("task/")) {
            GlassTabBar(route, Modifier.align(Alignment.BottomCenter)) { go(it) }
        }
    }
}

/** Floating translucent tab bar. */
@Composable
private fun GlassTabBar(current: String?, modifier: Modifier = Modifier, onSelect: (String) -> Unit) {
    val glass = LocalGlass.current
    Row(
        modifier
            .navigationBarsPadding()
            .padding(horizontal = 16.dp, vertical = 12.dp)
            .fillMaxWidth()
            .shadow(16.dp, RoundedCornerShape(28.dp), ambientColor = Color.Black, spotColor = Color.Black)
            .clip(CircleShape)
            // Mostly opaque so content scrolling underneath never makes the labels hard to read.
            .background(glass.base)
            .background(glass.fill)
            .border(1.dp, glass.stroke, RoundedCornerShape(28.dp))
            .padding(6.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        TABS.forEach { (r, label, icon) ->
            val selected = current == r || (current == null && r == "home")
            Column(
                Modifier
                    .weight(1f)
                    .heightIn(min = 56.dp)
                    .clip(RoundedCornerShape(22.dp))
                    .background(if (selected) Brand.Signature else SolidColor(Color.Transparent))
                    .selectable(selected = selected, role = Role.Tab, onClick = { onSelect(r) })
                    .testTag("tab-$r")
                    .padding(vertical = 6.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.Center,
            ) {
                val tint = if (selected) Color.White else MaterialTheme.colorScheme.onSurfaceVariant
                Icon(icon, contentDescription = null, tint = tint, modifier = Modifier.size(22.dp))
                Text(label, color = tint, style = MaterialTheme.typography.labelSmall, maxLines = 1)
            }
        }
    }
}
