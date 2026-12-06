package app.swade.android.ui.consent

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Shield
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.dp
import app.swade.android.ui.design.AuroraBackground
import app.swade.android.ui.design.Brand
import app.swade.android.ui.design.GlassCard
import app.swade.android.ui.design.GradientButton
import app.swade.android.ui.design.IconBadge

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
    AuroraBackground {
        Column(
            Modifier.fillMaxSize().safeDrawingPadding().verticalScroll(rememberScrollState()).padding(20.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            IconBadge(Icons.Rounded.Shield, size = 56.dp)
            Text("Your voice, your rules", style = MaterialTheme.typography.headlineMedium, color = MaterialTheme.colorScheme.onBackground)
            Text("How voice works, and what happens to what you say:", style = MaterialTheme.typography.bodyLarge, color = MaterialTheme.colorScheme.onSurfaceVariant)
            GlassCard(Modifier.fillMaxWidth(), strong = true) {
                Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    PRIVACY_POINTS.forEach { point ->
                        Row {
                            Box(Modifier.padding(top = 8.dp).size(8.dp).clip(CircleShape).background(Brand.Signature))
                            Text(point, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.padding(start = 12.dp))
                        }
                    }
                }
            }
            Text("You can change these anytime in Profile → Privacy.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            GradientButton("I understand, continue", onAccept, Modifier.fillMaxWidth().testTag("consent-accept"))
        }
    }
}
