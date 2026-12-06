package app.swade.partner.ui

import android.app.DatePickerDialog
import android.app.TimePickerDialog
import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Call
import androidx.compose.material.icons.rounded.Directions
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material3.Checkbox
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
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import app.swade.android.ui.design.Brand
import app.swade.android.ui.design.GlassButton
import app.swade.android.ui.design.GlassCard
import app.swade.android.ui.design.GlassTextField
import app.swade.android.ui.design.GradientButton
import app.swade.android.ui.design.StatusChip
import app.swade.android.ui.design.Tone
import app.swade.partner.PartnerGraph
import app.swade.partner.net.JobBooking
import app.swade.partner.net.JobRequest
import app.swade.partner.net.Jobs
import app.swade.partner.net.bookingAction
import app.swade.partner.net.declineRequest
import app.swade.partner.net.jobs
import app.swade.partner.net.sendQuote
import kotlinx.coroutines.launch
import java.time.LocalDateTime
import java.time.ZoneId

private enum class Tab { REQUESTS, BOOKINGS }

/**
 * Jobs: quote requests to answer and bookings to run. Each action goes to the
 * same backend services as the website portal; what's shown is what the server
 * returned (no optimistic state that could disagree with the customer's app).
 */
@Composable
fun JobsScreen(graph: PartnerGraph, onChanged: () -> Unit) {
    var tab by remember { mutableStateOf(Tab.BOOKINGS) }
    var jobs by remember { mutableStateOf<Jobs?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var reload by remember { mutableIntStateOf(0) }
    var openRequest by remember { mutableStateOf<String?>(null) }
    var openBooking by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(reload) {
        error = null
        try { jobs = graph.api.jobs() } catch (e: Throwable) { error = messageOf(e) }
    }
    val refresh: () -> Unit = { reload++; onChanged() }

    val req = openRequest?.let { id -> jobs?.requests?.find { it.id == id } }
    val book = openBooking?.let { id -> jobs?.bookings?.find { it.id == id } }
    if (req != null) { RequestDetail(graph, req, onBack = { openRequest = null }, onDone = { openRequest = null; refresh() }); return }
    if (book != null) { BookingDetail(graph, book, onBack = { openBooking = null }, onDone = { refresh() }); return }

    Column(Modifier.fillMaxSize().statusBarsPadding().padding(horizontal = 20.dp)) {
        Row(Modifier.fillMaxWidth().padding(vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
            Text("Jobs", style = MaterialTheme.typography.headlineMedium, color = MaterialTheme.colorScheme.onBackground, modifier = Modifier.weight(1f))
            IconButton(onClick = { reload++ }, modifier = Modifier.semantics { contentDescription = "Refresh" }) { Icon(Icons.Rounded.Refresh, contentDescription = null) }
        }
        Row(
            Modifier.fillMaxWidth().clip(CircleShape).background(MaterialTheme.colorScheme.surfaceVariant).padding(4.dp),
            horizontalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            listOf(Tab.BOOKINGS to "Bookings", Tab.REQUESTS to "Quote requests").forEach { (t, label) ->
                val count = when (t) {
                    Tab.BOOKINGS -> jobs?.bookings?.count { it.active } ?: 0
                    Tab.REQUESTS -> jobs?.requests?.count { !it.answered && it.status == "sent" } ?: 0
                }
                Text(
                    label + if (count > 0) " · $count" else "",
                    style = MaterialTheme.typography.labelLarge,
                    color = if (tab == t) androidx.compose.ui.graphics.Color.White else MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier
                        .weight(1f)
                        .clip(CircleShape)
                        .background(if (tab == t) Brand.Signature else androidx.compose.ui.graphics.SolidColor(androidx.compose.ui.graphics.Color.Transparent))
                        .clickableRole { tab = t }
                        .padding(vertical = 12.dp)
                        .testTag("jobs-tab-${t.name.lowercase()}"),
                    textAlign = androidx.compose.ui.text.style.TextAlign.Center,
                )
            }
        }
        Spacer(Modifier.height(12.dp))
        val j = jobs
        when {
            error != null && j == null -> LoadFailed(error!!) { reload++ }
            j == null -> Loading()
            else -> LazyColumn(verticalArrangement = Arrangement.spacedBy(12.dp), contentPadding = PaddingValues(bottom = 120.dp)) {
                if (tab == Tab.BOOKINGS) {
                    if (j.bookings.isEmpty()) item { Empty("No bookings yet", "When a customer chooses your quote, the booking request appears here.") }
                    items(j.bookings, key = { it.id }) { b -> BookingCard(b) { openBooking = b.id } }
                } else {
                    if (j.requests.isEmpty()) item { Empty("No quote requests yet", "Customers nearby who need your services send requests here. Stay available to get more.") }
                    items(j.requests, key = { it.id }) { r -> RequestCard(r) { openRequest = r.id } }
                }
            }
        }
    }
}

@Composable
private fun Empty(title: String, body: String) {
    GlassCard(Modifier.fillMaxWidth()) {
        Text(title, style = MaterialTheme.typography.titleMedium)
        Text(body, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

private fun requestTone(r: JobRequest) = when {
    r.answered -> Tone.Success
    r.status == "sent" -> Tone.Brand
    else -> Tone.Neutral
}

private fun requestLabel(r: JobRequest) = when {
    r.status == "declined" -> "You declined"
    r.answered -> "Quote sent"
    r.status == "sent" -> "Answer by ${Fmt.time(r.expiresAt) ?: "soon"}"
    r.status == "expired" -> "Expired"
    else -> r.status.replaceFirstChar { it.uppercase() }
}

@Composable
private fun RequestCard(r: JobRequest, onClick: () -> Unit) {
    GlassCard(Modifier.fillMaxWidth(), onClick = onClick, contentPadding = 16.dp) {
        StatusChip(requestLabel(r), requestTone(r))
        Spacer(Modifier.height(8.dp))
        Text(r.brief.lineSequence().firstOrNull().orEmpty(), style = MaterialTheme.typography.titleMedium, maxLines = 2, overflow = TextOverflow.Ellipsis)
        Text("Received ${Fmt.time(r.createdAt) ?: ""}", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

private fun bookingTone(b: JobBooking) = when (b.status) {
    "requested" -> Tone.Brand
    "confirmed", "in_progress" -> Tone.Warning
    "completed" -> Tone.Success
    else -> Tone.Neutral
}

@Composable
private fun BookingCard(b: JobBooking, onClick: () -> Unit) {
    GlassCard(Modifier.fillMaxWidth(), onClick = onClick, contentPadding = 16.dp) {
        StatusChip(Fmt.bookingStatus(b.status, b.providerDone), bookingTone(b))
        Spacer(Modifier.height(8.dp))
        Text(b.brief?.lineSequence()?.firstOrNull() ?: "Booking", style = MaterialTheme.typography.titleMedium, maxLines = 2, overflow = TextOverflow.Ellipsis)
        val price = Fmt.rupees(b.approvedAmountMinor)?.let { "${Fmt.priceType(b.priceType)} $it" } ?: Fmt.priceType(b.priceType)
        Text(
            listOfNotNull(Fmt.time(b.scheduledFor)?.let { "Visit $it" }, price).joinToString(" · "),
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}

@Composable
private fun DetailHeader(title: String, onBack: () -> Unit) {
    Row(Modifier.fillMaxWidth().padding(vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
        TextButton(onClick = onBack) { Text("‹ Back") }
        Text(title, style = MaterialTheme.typography.headlineSmall, color = MaterialTheme.colorScheme.onBackground)
    }
}

/** Answer a quote request: a quote (website rules) or a decline. */
@Composable
private fun RequestDetail(graph: PartnerGraph, r: JobRequest, onBack: () -> Unit, onDone: () -> Unit) {
    val scope = rememberCoroutineScope()
    var priceType by remember { mutableStateOf("fixed") }
    var amount by remember { mutableStateOf("") }
    var visit by remember { mutableStateOf("") }
    var scope_ by remember { mutableStateOf("") }
    var validDays by remember { mutableStateOf("3") }
    var reason by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val open = r.status == "sent" && !r.answered

    LazyColumn(
        Modifier.fillMaxSize().statusBarsPadding().padding(horizontal = 20.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
        contentPadding = PaddingValues(bottom = 40.dp),
    ) {
        item { DetailHeader("Quote request", onBack) }
        item {
            GlassCard(Modifier.fillMaxWidth(), strong = true) {
                StatusChip(requestLabel(r), requestTone(r))
                Spacer(Modifier.height(10.dp))
                Text(r.brief, style = MaterialTheme.typography.bodyLarge)
                Spacer(Modifier.height(6.dp))
                Text("The customer's name and number are shared only after they book you and you confirm.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
        if (open) {
            item {
                GlassCard(Modifier.fillMaxWidth()) {
                    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        Text("Your quote", style = MaterialTheme.typography.titleMedium)
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            listOf("fixed" to "Fixed", "estimate" to "Estimate", "inspection_first" to "After inspection").forEach { (v, l) ->
                                Text(
                                    l,
                                    style = MaterialTheme.typography.labelLarge,
                                    color = if (priceType == v) androidx.compose.ui.graphics.Color.White else MaterialTheme.colorScheme.onSurface,
                                    modifier = Modifier.clip(CircleShape)
                                        .background(if (priceType == v) Brand.Signature else androidx.compose.ui.graphics.SolidColor(MaterialTheme.colorScheme.surfaceVariant))
                                        .clickableRole { priceType = v }
                                        .padding(horizontal = 14.dp, vertical = 10.dp),
                                )
                            }
                        }
                        if (priceType != "inspection_first") {
                            GlassTextField(amount, { amount = it.filter(Char::isDigit).take(8) }, "Price (₹)", keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number), modifier = Modifier.testTag("quote-amount"))
                        }
                        GlassTextField(visit, { visit = it.filter(Char::isDigit).take(6) }, "Visit charge (₹, optional)", keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number))
                        GlassTextField(scope_, { scope_ = it.take(1000) }, "What the price covers", singleLine = false, modifier = Modifier.testTag("quote-scope"))
                        GlassTextField(validDays, { validDays = it.filter(Char::isDigit).take(2) }, "Valid for (days)", keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number))
                        error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
                        GradientButton("Send quote", onClick = {
                            busy = true; error = null
                            scope.launch {
                                try {
                                    graph.api.sendQuote(r.id, buildMap {
                                        put("priceType", priceType)
                                        if (priceType != "inspection_first") put("amount", amount)
                                        if (visit.isNotBlank()) put("visitCharge", visit)
                                        put("scope", scope_)
                                        if (validDays.isNotBlank()) put("validDays", validDays)
                                    })
                                    onDone()
                                } catch (e: Throwable) { error = messageOf(e) } finally { busy = false }
                            }
                        }, loading = busy, modifier = Modifier.fillMaxWidth().testTag("send-quote"))
                    }
                }
            }
            item {
                GlassCard(Modifier.fillMaxWidth()) {
                    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text("Can't take it?", style = MaterialTheme.typography.titleMedium)
                        GlassTextField(reason, { reason = it.take(300) }, "Reason (optional)")
                        GlassButton("Decline request", onClick = {
                            busy = true; error = null
                            scope.launch {
                                try { graph.api.declineRequest(r.id, reason.ifBlank { null }); onDone() } catch (e: Throwable) { error = messageOf(e) } finally { busy = false }
                            }
                        }, enabled = !busy, modifier = Modifier.testTag("decline-request"))
                    }
                }
            }
        }
    }
}

/** Run a booking: confirm with a time, decline, propose a new time, start, mark done, cancel. */
@Composable
private fun BookingDetail(graph: PartnerGraph, b: JobBooking, onBack: () -> Unit, onDone: () -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var busy by remember { mutableStateOf(false) }
    var message by remember { mutableStateOf<String?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var finalAmount by remember { mutableStateOf("") }
    var cancelOk by remember { mutableStateOf(false) }

    fun act(op: String, vararg extra: Pair<String, Any?>) {
        busy = true; error = null; message = null
        scope.launch {
            try { message = graph.api.bookingAction(b.id, op, *extra).message; onDone() } catch (e: Throwable) { error = messageOf(e) } finally { busy = false }
        }
    }

    /** Date then time pickers; sends the website's "YYYY-MM-DDTHH:mm" (IST) format. */
    fun pickTime(onPicked: (LocalDateTime) -> Unit) {
        val now = LocalDateTime.now(ZoneId.of("Asia/Kolkata")).plusHours(1)
        DatePickerDialog(context, { _, y, m, d ->
            TimePickerDialog(context, { _, h, min -> onPicked(LocalDateTime.of(y, m + 1, d, h, min)) }, now.hour, 0, false).show()
        }, now.year, now.monthValue - 1, now.dayOfMonth).apply { datePicker.minDate = System.currentTimeMillis() }.show()
    }

    LazyColumn(
        Modifier.fillMaxSize().statusBarsPadding().padding(horizontal = 20.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
        contentPadding = PaddingValues(bottom = 40.dp),
    ) {
        item { DetailHeader("Booking", onBack) }
        item {
            GlassCard(Modifier.fillMaxWidth(), strong = true) {
                StatusChip(Fmt.bookingStatus(b.status, b.providerDone), bookingTone(b))
                Spacer(Modifier.height(10.dp))
                Text(b.brief ?: "Booking", style = MaterialTheme.typography.bodyLarge)
                Spacer(Modifier.height(10.dp))
                Line("Price", Fmt.rupees(b.approvedAmountMinor)?.let { "${Fmt.priceType(b.priceType)} · $it" } ?: Fmt.priceType(b.priceType))
                Fmt.rupees(b.visitChargeMinor)?.let { Line("Visit charge", it) }
                b.preferredTime?.let { Line("Customer prefers", it) }
                Fmt.time(b.scheduledFor)?.let { Line("Visit", it) }
                Fmt.time(b.proposedFor)?.let { Line("You proposed", it) }
                Fmt.rupees(b.finalAmountMinor)?.let { Line("Final price", it) }
            }
        }
        b.contact?.let { c ->
            item {
                GlassCard(Modifier.fillMaxWidth()) {
                    Text("Customer", style = MaterialTheme.typography.titleMedium)
                    c.name?.let { Text(it, style = MaterialTheme.typography.bodyLarge) }
                    c.address?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant) }
                    Spacer(Modifier.height(10.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        c.phone?.let { phone ->
                            GlassButton("Call", onClick = { runCatching { context.startActivity(Intent(Intent.ACTION_DIAL, Uri.parse("tel:$phone"))) } }, icon = Icons.Rounded.Call)
                        }
                        c.address?.let { addr ->
                            GlassButton("Navigate", onClick = {
                                runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("geo:0,0?q=" + Uri.encode(addr)))) }
                            }, icon = Icons.Rounded.Directions)
                        }
                    }
                }
            }
        }
        message?.let { m -> item { Text(m, color = MaterialTheme.colorScheme.tertiary, style = MaterialTheme.typography.bodyLarge) } }
        error?.let { e -> item { Text(e, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodyLarge) } }
        if (b.active) {
            item {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    when (b.status) {
                        "requested" -> {
                            GradientButton("Accept: choose visit time", onClick = { pickTime { t -> act("confirm", "scheduledFor" to Fmt.visitWire(t)) } }, loading = busy, modifier = Modifier.fillMaxWidth().testTag("accept-booking"))
                            GlassButton("Decline", onClick = { act("decline") }, enabled = !busy, modifier = Modifier.fillMaxWidth())
                        }
                        "confirmed" -> {
                            GradientButton("Start the job", onClick = { act("start") }, loading = busy, modifier = Modifier.fillMaxWidth().testTag("start-job"))
                            GlassButton("Propose a new time", onClick = { pickTime { t -> act("propose", "proposedFor" to Fmt.visitWire(t)) } }, enabled = !busy, modifier = Modifier.fillMaxWidth())
                        }
                        "in_progress" -> if (!b.providerDone) {
                            GlassTextField(finalAmount, { finalAmount = it.filter(Char::isDigit).take(8) }, "Final price (₹, optional)", keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number))
                            GradientButton("Mark job done", onClick = { act("done", "finalAmount" to finalAmount.ifBlank { null }) }, loading = busy, modifier = Modifier.fillMaxWidth().testTag("finish-job"))
                        } else {
                            Text("Waiting for the customer to confirm the job is complete.", style = MaterialTheme.typography.bodyMedium)
                        }
                    }
                    if (b.status == "confirmed") {
                        Row(
                            Modifier.fillMaxWidth().toggleable(value = cancelOk, role = Role.Checkbox, onValueChange = { cancelOk = it }),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Checkbox(checked = cancelOk, onCheckedChange = null)
                            Text("I need to cancel this booking", style = MaterialTheme.typography.bodyMedium)
                        }
                        if (cancelOk) GlassButton("Cancel booking", onClick = { act("cancel", "confirm" to true) }, enabled = !busy, modifier = Modifier.fillMaxWidth())
                    }
                }
            }
        }
    }
}

@Composable
private fun Line(label: String, value: String) {
    Row(Modifier.fillMaxWidth().padding(vertical = 3.dp)) {
        Text(label, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.weight(1f))
        Text(value, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold)
    }
}
