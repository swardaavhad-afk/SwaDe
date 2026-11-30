package app.swade.android

import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.List
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material3.Icon
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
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
    AccountGate(graph, sessionKey = current.userId) {
        if (!settings.voiceConsent) {
            ConsentScreen(onAccept = { graph.settings.update { it.copy(voiceConsent = true) } })
        } else {
            SignedIn(graph, talkRequests)
        }
    }
}

@Composable
private fun SignedIn(graph: AppGraph, talkRequests: Int) {
    val nav = rememberNavController()
    val assistant: AssistantViewModel = viewModel()
    val entry by nav.currentBackStackEntryAsState()
    val route = entry?.destination?.route

    // Opened from the "Hey SwaDe heard you" notification: start listening (the app is now visible).
    LaunchedEffect(talkRequests) {
        if (talkRequests > 0) {
            nav.navigate("assistant") { launchSingleTop = true }
            assistant.dispatch(Event.WakeDetected)
        }
    }
    // Wake word: only when the user turned it on, and only started while the app is visible.
    val settings by graph.settings.settings.collectAsStateWithLifecycle()
    LaunchedEffect(settings.wakeWordEnabled) {
        if (settings.wakeWordEnabled) graph.wake.start() else graph.wake.stop()
    }

    Scaffold(
        bottomBar = {
            if (route == null || !route.startsWith("task/")) {
                NavigationBar {
                    NavTab(route, "assistant", "Assistant", Icons.Filled.Home) { nav.navigate("assistant") { launchSingleTop = true; popUpTo("assistant") } }
                    NavTab(route, "tasks", "Tasks", Icons.Filled.List) { nav.navigate("tasks") { launchSingleTop = true; popUpTo("assistant") } }
                    NavTab(route, "settings", "Settings", Icons.Filled.Settings) { nav.navigate("settings") { launchSingleTop = true; popUpTo("assistant") } }
                }
            }
        },
    ) { padding ->
        NavHost(nav, startDestination = "assistant", modifier = Modifier.padding(padding)) {
            composable("assistant") { AssistantScreen(assistant, graph, onOpenTask = { nav.navigate("task/$it") }) }
            composable("tasks") { TasksScreen(graph, onOpen = { nav.navigate("task/$it") }) }
            composable("task/{id}", arguments = listOf(navArgument("id") { type = NavType.StringType })) {
                TaskDetailScreen(graph, it.arguments?.getString("id").orEmpty(), onBack = { nav.popBackStack() }, onTalk = { detail ->
                    nav.navigate("assistant") { launchSingleTop = true; popUpTo("assistant") }
                    assistant.dispatch(Event.Focus(detail))
                })
            }
            composable("settings") { SettingsScreen(graph, assistant) }
        }
    }
}

@Composable
private fun androidx.compose.foundation.layout.RowScope.NavTab(current: String?, route: String, label: String, icon: androidx.compose.ui.graphics.vector.ImageVector, go: () -> Unit) {
    NavigationBarItem(
        selected = current == route,
        onClick = go,
        icon = { Icon(icon, contentDescription = null) },
        label = { Text(label) },
    )
}
