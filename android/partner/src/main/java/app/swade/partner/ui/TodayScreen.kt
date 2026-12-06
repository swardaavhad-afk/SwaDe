package app.swade.partner.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.EventAvailable
import androidx.compose.material.icons.rounded.HourglassTop
import androidx.compose.material.icons.rounded.Inbox
import androidx.compose.material.icons.rounded.ReportProblem
import androidx.compose.material.icons.rounded.Work
import androidx.compose.material3.Icon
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
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import app.swade.android.net.ApiFailure
import app.swade.android.ui.design.Brand
import app.swade.android.ui.design.GlassButton
import app.swade.android.ui.design.GlassCard
import app.swade.android.ui.design.SectionHeader
import app.swade.android.ui.design.Wordmark
import app.swade.partner.PartnerGraph
import app.swade.partner.net.PartnerMe
import app.swade.partner.net.setAvailability
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonPrimitive

/**
 * Today: am I taking jobs right now, what needs an answer, what's next.
 * Every number comes from the server; availability is only offered once the
 * business is listed (pending businesses see "Under review").
 */
@Composable
fun TodayScreen(graph: PartnerGraph, me: PartnerMe, onChanged: () -> Unit, onOpenJobs: () -> Unit) {
    val scope = rememberCoroutineScope()
    var busy by remember { mutableStateOf(false) }
    var message by remember { mutableStateOf<String?>(null) }
    val b = me.business!!
    val c = me.counts

    fun setHours(h: Int?) {
        busy = true; message = null
        scope.launch {
            message = try { graph.api.setAvailability(h).message } catch (f: ApiFailure) { f.message ?: "Couldn't update. Try again." }
            busy = false
            onChanged()
        }
    }

    LazyColumn(
        Modifier.fillMaxWidth().statusBarsPadding().testTag("partner-today"),
        contentPadding = PaddingValues(start = 20.dp, end = 20.dp, top = 8.dp, bottom = 120.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        item { Wordmark(partner = true) }
        item {
            Column {
                Text(b.name, style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                Text("Today", style = MaterialTheme.typography.headlineMedium, color = MaterialTheme.colorScheme.onBackground)
            }
        }
        item {
            when (b.listingStatus) {
                "listed" -> AvailabilityCard(b.availableUntil, busy, ::setHours)
                "pending" -> StatusBanner(Icons.Rounded.HourglassTop, "Under review", "SwaDe checks new businesses before customers can see them. You'll get requests once you're listed.", Brand.Sunrise)
                "unlisted" -> StatusBanner(Icons.Rounded.HourglassTop, "Paused", if (b.canResume) "You paused your listing. Resume it from Profile to get new requests." else "Your listing is paused by the SwaDe team. Contact SwaDe support.", Brand.Sunrise)
                else -> StatusBanner(Icons.Rounded.ReportProblem, "Not listed", "This business isn't listed on SwaDe. Contact SwaDe support.", Brand.Sunrise)
            }
        }
        message?.let { m -> item { Text(m, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.tertiary) } }
        item { SectionHeader("Needs your answer") }
        item {
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                CountTile(Icons.Rounded.Inbox, "Quote requests", c?.quoteRequestsToAnswer ?: 0, Modifier.weight(1f), onOpenJobs)
                CountTile(Icons.Rounded.EventAvailable, "Booking requests", c?.bookingRequestsToAnswer ?: 0, Modifier.weight(1f), onOpenJobs)
            }
        }
        item {
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                CountTile(Icons.Rounded.Work, "Active jobs", c?.activeJobs ?: 0, Modifier.weight(1f), onOpenJobs)
                CountTile(Icons.Rounded.ReportProblem, "Open issues", c?.openIssues ?: 0, Modifier.weight(1f), null)
            }
        }
        val next = (c?.nextVisit as? JsonObject)?.get("scheduled_for")?.jsonPrimitive?.content
        item { SectionHeader("Next visit") }
        item {
            GlassCard(Modifier.fillMaxWidth()) {
                Text(Fmt.time(next) ?: "No visits scheduled", style = MaterialTheme.typography.titleMedium)
                Text(
                    if (next != null) "Open Jobs for the customer's address and details." else "Confirmed bookings show up here with their visit time.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
    }
}

@Composable
private fun AvailabilityCard(availableUntil: String?, busy: Boolean, setHours: (Int?) -> Unit) {
    val on = availableUntil != null
    Box(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(28.dp))
            .background(if (on) Brush.linearGradient(listOf(Color(0xFF047857), Brand.Mint)) else Brush.linearGradient(listOf(Brand.InkHigh, Brand.PrimaryDeep)))
            .padding(20.dp)
            .testTag("availability"),
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.size(12.dp).clip(CircleShape).background(if (on) Color.White else Color(0xFF94A3B8)))
                Text(
                    if (on) "  You're available now" else "  You're not available now",
                    style = MaterialTheme.typography.titleLarge,
                    color = Color.White,
                )
            }
            Text(
                if (on) "Customers nearby see you as available until ${Fmt.clock(availableUntil)}." else "Go available so customers nearby see you can come today. You can still get scheduled requests.",
                style = MaterialTheme.typography.bodyMedium,
                color = Color.White.copy(alpha = 0.9f),
            )
            if (on) {
                GlassButton("Go off duty", onClick = { setHours(null) }, enabled = !busy, modifier = Modifier.testTag("go-offline"))
            } else {
                Text("Available for", style = MaterialTheme.typography.labelLarge, color = Color.White)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    listOf(1, 2, 4, 8).forEach { h ->
                        Text(
                            "${h}h",
                            style = MaterialTheme.typography.titleMedium,
                            fontWeight = FontWeight.Bold,
                            color = Brand.InkDeep,
                            modifier = Modifier
                                .clip(CircleShape)
                                .background(if (busy) Color.White.copy(alpha = 0.5f) else Color.White)
                                .padding(horizontal = 18.dp, vertical = 10.dp)
                                .let { if (!busy) it.then(Modifier.clickableRole { setHours(h) }) else it }
                                .testTag("avail-$h"),
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun StatusBanner(icon: ImageVector, title: String, body: String, brush: Brush) {
    GlassCard(Modifier.fillMaxWidth(), strong = true) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(44.dp).clip(CircleShape).background(brush), contentAlignment = Alignment.Center) {
                Icon(icon, contentDescription = null, tint = Color.White)
            }
            Column(Modifier.padding(start = 14.dp)) {
                Text(title, style = MaterialTheme.typography.titleMedium)
                Text(body, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
    }
}

@Composable
private fun CountTile(icon: ImageVector, label: String, value: Int, modifier: Modifier, onClick: (() -> Unit)?) {
    GlassCard(modifier, onClick = onClick, contentPadding = 16.dp) {
        Icon(icon, contentDescription = null, tint = if (value > 0) Brand.PrimaryBright else MaterialTheme.colorScheme.onSurfaceVariant)
        Spacer(Modifier.height(8.dp))
        Text("$value", style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Black)
        Text(label, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}
