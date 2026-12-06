package app.swade.partner

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material.icons.rounded.Today
import androidx.compose.material.icons.rounded.Work
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import kotlinx.coroutines.launch
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import app.swade.android.net.ApiFailure
import app.swade.android.ui.SwadeTheme
import app.swade.android.ui.auth.AccountGate
import app.swade.android.ui.auth.AuthBranding
import app.swade.android.ui.auth.LocalAuthBranding
import app.swade.android.ui.auth.SignInScreen
import app.swade.android.ui.design.AuroraBackground
import app.swade.android.ui.design.Brand
import app.swade.android.ui.design.LocalGlass
import app.swade.partner.net.PartnerMe
import app.swade.partner.net.partnerMe
import app.swade.partner.ui.JobsScreen
import app.swade.partner.ui.LoadFailed
import app.swade.partner.ui.Loading
import app.swade.partner.ui.ProfileScreen
import app.swade.partner.ui.RegisterScreen
import app.swade.partner.ui.TodayScreen
import app.swade.partner.ui.messageOf

class MainActivity : ComponentActivity() {
    private val graph get() = (application as PartnerApp).graph

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent { SwadeTheme { PartnerRoot(graph) } }
    }
}

/**
 * SwaDe Partner: same sign-in and account setup as SwaDe (shared core, Partner
 * branding), then the professional's business. One backend, one account.
 */
@Composable
private fun PartnerRoot(graph: PartnerGraph) {
    val session by graph.sessions.session.collectAsStateWithLifecycle()
    val current = session
    if (current == null) {
        SignInScreen(graph, AuthBranding.Partner)
        return
    }
    CompositionLocalProvider(LocalAuthBranding provides AuthBranding.Partner) {
        AccountGate(graph, sessionKey = current.userId) { PartnerHome(graph) }
    }
}

private sealed interface Load {
    data object Loading : Load
    data class Ready(val me: PartnerMe) : Load
    data class Failed(val message: String) : Load
}

private val TABS = listOf(
    Triple("today", "Today", Icons.Rounded.Today),
    Triple("jobs", "Jobs", Icons.Rounded.Work),
    Triple("profile", "Profile", Icons.Rounded.Person),
)

@Composable
private fun PartnerHome(graph: PartnerGraph) {
    var state by remember { mutableStateOf<Load>(Load.Loading) }
    var reload by remember { mutableIntStateOf(0) }
    var tab by rememberSaveable { mutableStateOf("today") }
    val scope = rememberCoroutineScope()
    LaunchedEffect(reload) {
        state = try {
            Load.Ready(graph.api.partnerMe())
        } catch (e: Throwable) {
            if (e is ApiFailure.Unauthenticated) graph.sessions.drop()
            Load.Failed(messageOf(e))
        }
    }
    val refresh: () -> Unit = { reload++ }

    AuroraBackground {
        when (val s = state) {
            Load.Loading -> Box(Modifier.fillMaxSize().statusBarsPadding()) { Loading() }
            is Load.Failed -> Box(Modifier.fillMaxSize().statusBarsPadding().padding(20.dp)) { LoadFailed(s.message, refresh) }
            is Load.Ready -> if (!s.me.registered) {
                RegisterScreen(graph, onRegistered = refresh, onSignOut = { scope.launch { graph.sessions.signOut() } })
            } else {
                when (tab) {
                    "jobs" -> JobsScreen(graph, onChanged = refresh)
                    "profile" -> ProfileScreen(graph, s.me, onChanged = refresh)
                    else -> TodayScreen(graph, s.me, onChanged = refresh, onOpenJobs = { tab = "jobs" })
                }
                PartnerTabBar(tab, Modifier.align(Alignment.BottomCenter)) { tab = it }
            }
        }
    }
}

@Composable
private fun PartnerTabBar(current: String, modifier: Modifier = Modifier, onSelect: (String) -> Unit) {
    val glass = LocalGlass.current
    Row(
        modifier
            .navigationBarsPadding()
            .padding(horizontal = 16.dp, vertical = 12.dp)
            .fillMaxWidth()
            .shadow(16.dp, RoundedCornerShape(28.dp), ambientColor = Color.Black, spotColor = Color.Black)
            .clip(RoundedCornerShape(28.dp))
            .background(glass.base)
            .background(glass.fill)
            .border(1.dp, glass.stroke, RoundedCornerShape(28.dp))
            .padding(6.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        TABS.forEach { (r, label, icon) ->
            val selected = current == r
            Column(
                Modifier
                    .weight(1f)
                    .heightIn(min = 56.dp)
                    .clip(RoundedCornerShape(22.dp))
                    .background(if (selected) Brand.Signature else SolidColor(Color.Transparent))
                    .selectable(selected = selected, role = Role.Tab, onClick = { onSelect(r) })
                    .testTag("ptab-$r")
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
