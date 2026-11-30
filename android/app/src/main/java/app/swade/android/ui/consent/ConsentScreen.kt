package app.swade.android.ui.consent

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.dp

/** The voice privacy notice, in plain words. Shown before anything voice-related runs. */
val PRIVACY_POINTS = listOf(
    "SwaDe listens only when you tap the mic, or, if you turn it on, after it hears \"Hey SwaDe\".",
    "Your speech is turned into text by your phone's speech service. SwaDe never records or stores audio.",
    "Only the text of what you say is sent to SwaDe, to understand and act on your request, the same as typing it.",
    "What you ask becomes part of the task, like on the website. The conversation on this screen is not saved on your phone.",
    "SwaDe never books, cancels or pays without your clear confirmation. Big decisions always need a tap on screen.",
    "The \"Hey SwaDe\" wake word is off unless you turn it on. When it's on, a notification is always showing, with a Stop button.",
)

@Composable
fun ConsentScreen(onAccept: () -> Unit) {
    Surface(Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
        Column(
            Modifier.safeDrawingPadding().verticalScroll(rememberScrollState()).padding(24.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Text("Before you talk to SwaDe", style = MaterialTheme.typography.headlineSmall)
            Text("How voice works, and what happens to what you say:", style = MaterialTheme.typography.bodyLarge)
            PRIVACY_POINTS.forEach { Text("•  $it", style = MaterialTheme.typography.bodyMedium) }
            Text("You can change these anytime in Settings → Privacy.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Button(onClick = onAccept, modifier = Modifier.fillMaxWidth().height(52.dp).testTag("consent-accept")) { Text("I understand, continue") }
        }
    }
}
