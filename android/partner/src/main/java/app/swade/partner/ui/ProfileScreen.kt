package app.swade.partner.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.dp
import app.swade.android.ui.design.Brand
import app.swade.android.ui.design.GlassButton
import app.swade.android.ui.design.GlassCard
import app.swade.android.ui.design.GradientButton
import app.swade.android.ui.design.StatusChip
import app.swade.android.ui.design.Tone
import app.swade.android.ui.design.serviceStyle
import app.swade.android.ui.settings.PhoneSection
import app.swade.partner.PartnerGraph
import app.swade.partner.net.PartnerMe
import app.swade.partner.net.setListing
import kotlinx.coroutines.launch

/** The professional's business: listing and verification status (honest), pause/resume, phone, sign out. */
@Composable
fun ProfileScreen(graph: PartnerGraph, me: PartnerMe, onChanged: () -> Unit) {
    val scope = rememberCoroutineScope()
    var busy by remember { mutableStateOf(false) }
    var message by remember { mutableStateOf<String?>(null) }
    val b = me.business!!

    fun listing(op: String) {
        busy = true; message = null
        scope.launch {
            message = try { graph.api.setListing(op).message } catch (e: Throwable) { messageOf(e) }
            busy = false
            onChanged()
        }
    }

    Column(
        Modifier.fillMaxSize().statusBarsPadding().verticalScroll(rememberScrollState()).padding(start = 20.dp, end = 20.dp, top = 8.dp, bottom = 120.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Text("Profile", style = MaterialTheme.typography.headlineMedium, color = MaterialTheme.colorScheme.onBackground)
        GlassCard(Modifier.fillMaxWidth(), strong = true) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.size(56.dp).clip(CircleShape).background(Brand.Signature), contentAlignment = Alignment.Center) {
                    Text(b.name.firstOrNull()?.uppercase() ?: "S", color = Color.White, style = MaterialTheme.typography.titleLarge)
                }
                Column(Modifier.padding(start = 14.dp)) {
                    Text(b.name, style = MaterialTheme.typography.titleLarge)
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        StatusChip(
                            when (b.listingStatus) { "listed" -> "Listed"; "pending" -> "Under review"; "unlisted" -> "Paused"; else -> "Not listed" },
                            if (b.listingStatus == "listed") Tone.Success else Tone.Warning,
                        )
                        // Verification is a manual SwaDe process (not available yet): never shown as verified.
                        StatusChip(if (b.verificationStatus == "verified") "Verified" else "Not verified yet", Tone.Neutral)
                    }
                }
            }
        }
        GlassCard(Modifier.fillMaxWidth()) {
            Text("Services", style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.primary)
            Text(
                b.services.joinToString(" · ") { serviceStyle(it, it).short }.ifBlank { "None" },
                style = MaterialTheme.typography.bodyLarge,
                modifier = Modifier.padding(top = 6.dp),
            )
            Text(
                listOfNotNull(b.serviceRadiusKm?.let { "Travels up to ${it.toInt()} km" }, if (b.hasBaseLocation) "Work location set" else "No work location").joinToString(" · "),
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Text(
                "To change services, area or hours, use the SwaDe Partner portal on the website for now.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(top = 6.dp),
            )
        }
        GlassCard(Modifier.fillMaxWidth()) {
            Text("Listing", style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.primary)
            Column(Modifier.padding(top = 8.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                when {
                    b.listingStatus == "listed" -> GlassButton("Pause new requests", onClick = { listing("pause") }, enabled = !busy, modifier = Modifier.testTag("pause-listing"))
                    b.listingStatus == "unlisted" && b.canResume -> GradientButton("Resume listing", onClick = { listing("resume") }, loading = busy, modifier = Modifier.testTag("resume-listing"))
                    b.listingStatus == "pending" -> Text("SwaDe is reviewing your business.", style = MaterialTheme.typography.bodyMedium)
                    else -> Text("Contact SwaDe support about your listing.", style = MaterialTheme.typography.bodyMedium)
                }
                message?.let { Text(it, color = MaterialTheme.colorScheme.tertiary) }
            }
        }
        GlassCard(Modifier.fillMaxWidth()) {
            Text("Mobile number", style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.primary)
            Box(Modifier.padding(top = 8.dp)) { PhoneSection(graph) }
        }
        GradientButton("Sign out", onClick = { scope.launch { graph.sessions.signOut() } }, brush = Brand.Sunrise, modifier = Modifier.fillMaxWidth().testTag("partner-sign-out"))
    }
}
