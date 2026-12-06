package app.swade.partner.ui

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationManager
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.MyLocation
import androidx.compose.material3.Checkbox
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Slider
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import app.swade.android.auth.PhoneNumber
import app.swade.android.net.ServiceItem
import app.swade.android.ui.design.Brand
import app.swade.android.ui.design.GlassButton
import app.swade.android.ui.design.GlassCard
import app.swade.android.ui.design.GlassTextField
import app.swade.android.ui.design.GradientButton
import app.swade.android.ui.design.Wordmark
import app.swade.android.ui.design.serviceStyle
import app.swade.partner.PartnerGraph
import app.swade.partner.net.registerBusiness
import kotlinx.coroutines.launch
import kotlin.math.round

/**
 * Register the professional's business: same rules as the website's
 * /providers/join (consent required, reviewed by SwaDe before listing). The
 * work location is needed so nearby customers can find them; it's kept private
 * (customers see only an approximate distance).
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun RegisterScreen(graph: PartnerGraph, onRegistered: () -> Unit, onSignOut: () -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var services by remember { mutableStateOf<List<ServiceItem>>(emptyList()) }
    var name by rememberSaveable { mutableStateOf("") }
    var phone by rememberSaveable { mutableStateOf("") }
    var picked by rememberSaveable { mutableStateOf(setOf<String>()) }
    var years by rememberSaveable { mutableStateOf("") }
    var hours by rememberSaveable { mutableStateOf("") }
    var radius by remember { mutableFloatStateOf(5f) }
    var lat by rememberSaveable { mutableStateOf<Double?>(null) }
    var lng by rememberSaveable { mutableStateOf<Double?>(null) }
    var consent by rememberSaveable { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var locNote by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(Unit) {
        runCatching { services = graph.api.catalog().services }
        runCatching { graph.api.me().phone?.let { phone = it.removePrefix("+91") } }
    }

    fun locate() {
        val loc = lastLocation(context)
        if (loc == null) {
            locNote = "Couldn't get your location. Turn on location and try again."
        } else {
            lat = round(loc.latitude * 1e3) / 1e3
            lng = round(loc.longitude * 1e3) / 1e3
            locNote = "Work location set (kept private; customers see only an approximate distance)."
        }
    }
    val askLocation = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) locate() else locNote = "Location permission wasn't given. SwaDe needs your work location to show you to nearby customers."
    }

    Column(
        Modifier.fillMaxSize().statusBarsPadding().imePadding().verticalScroll(rememberScrollState()).padding(20.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        Wordmark(partner = true)
        Text("Set up your business", style = MaterialTheme.typography.headlineMedium, color = MaterialTheme.colorScheme.onBackground)
        Text("Customers near you will be able to find you once SwaDe has reviewed your details.", style = MaterialTheme.typography.bodyLarge, color = MaterialTheme.colorScheme.onSurfaceVariant)
        GlassCard(Modifier.fillMaxWidth(), strong = true) {
            Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
                GlassTextField(name, { name = it.take(120) }, "Business or your name", modifier = Modifier.testTag("reg-name"))
                GlassTextField(phone, { phone = it.filter { c -> c.isDigit() || c == ' ' }.take(12) }, "Mobile number (+91)", keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone), supporting = "Never shown to customers", modifier = Modifier.testTag("reg-phone"))
                Text("Services you offer", style = MaterialTheme.typography.titleSmall)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    services.forEach { s ->
                        val on = s.id in picked
                        Text(
                            serviceStyle(s.id, s.label).short,
                            style = MaterialTheme.typography.labelLarge,
                            color = if (on) Color.White else MaterialTheme.colorScheme.onSurface,
                            modifier = Modifier.clip(CircleShape)
                                .background(if (on) Brand.Signature else SolidColor(MaterialTheme.colorScheme.surfaceVariant))
                                .clickableRole { picked = if (on) picked - s.id else picked + s.id }
                                .padding(horizontal = 14.dp, vertical = 10.dp)
                                .testTag("reg-service-${s.id}"),
                        )
                    }
                }
                Text("Where you work from", style = MaterialTheme.typography.titleSmall)
                GlassButton(if (lat != null) "Update my location" else "Use my current location", onClick = {
                    if (context.checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED) locate()
                    else askLocation.launch(Manifest.permission.ACCESS_COARSE_LOCATION)
                }, icon = Icons.Rounded.MyLocation, modifier = Modifier.testTag("reg-location"))
                locNote?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant) }
                Text("I travel up to ${radius.toInt()} km", style = MaterialTheme.typography.bodyMedium)
                Slider(value = radius, onValueChange = { radius = it }, valueRange = 1f..25f, steps = 23)
                GlassTextField(years, { years = it.filter(Char::isDigit).take(2) }, "Years of experience (optional)", keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number))
                GlassTextField(hours, { hours = it.take(200) }, "Working hours (optional)", supporting = "e.g. Mon–Sat 9am–7pm")
                Row(
                    Modifier.fillMaxWidth().toggleable(value = consent, role = Role.Checkbox, onValueChange = { consent = it }).testTag("reg-consent"),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Checkbox(checked = consent, onCheckedChange = null)
                    Text("I agree to SwaDe listing my business and contacting me about customer requests.", style = MaterialTheme.typography.bodyMedium, modifier = Modifier.padding(start = 8.dp))
                }
                error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
                GradientButton("Submit for review", onClick = {
                    error = when {
                        name.isBlank() -> "Enter your business or your name."
                        PhoneNumber.normalize(phone) == null -> "Enter a valid 10-digit mobile number."
                        picked.isEmpty() -> "Choose at least one service you offer."
                        lat == null -> "Set where you work from, so customers nearby can find you."
                        !consent -> "Please agree to be listed and contacted."
                        else -> null
                    }
                    if (error != null) return@GradientButton
                    busy = true
                    scope.launch {
                        try {
                            graph.api.registerBusiness(
                                mapOf(
                                    "businessName" to name.trim(),
                                    "phone" to PhoneNumber.normalize(phone),
                                    "categories" to picked.toList(),
                                    "baseLat" to lat.toString(),
                                    "baseLng" to lng.toString(),
                                    "serviceRadiusKm" to radius.toInt().toString(),
                                    "yearsInBusiness" to years.ifBlank { null },
                                    "workingHours" to hours.ifBlank { null },
                                    "acceptsScheduling" to true,
                                    "consent" to true,
                                ),
                            )
                            onRegistered()
                        } catch (e: Throwable) { error = messageOf(e) } finally { busy = false }
                    }
                }, loading = busy, modifier = Modifier.fillMaxWidth().testTag("reg-submit"))
            }
        }
        TextButton(onClick = onSignOut) { Text("Sign out") }
    }
}

/** Best recent location from the device (coarse is enough: ~1 km). */
@SuppressLint("MissingPermission")
private fun lastLocation(context: Context): Location? {
    if (context.checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) != PackageManager.PERMISSION_GRANTED) return null
    val lm = context.getSystemService(LocationManager::class.java) ?: return null
    val providers = buildList {
        if (Build.VERSION.SDK_INT >= 31) add(LocationManager.FUSED_PROVIDER)
        add(LocationManager.NETWORK_PROVIDER)
        add(LocationManager.GPS_PROVIDER)
        add(LocationManager.PASSIVE_PROVIDER)
    }
    return providers.mapNotNull { p -> runCatching { lm.getLastKnownLocation(p) }.getOrNull() }.maxByOrNull { it.time }
}
