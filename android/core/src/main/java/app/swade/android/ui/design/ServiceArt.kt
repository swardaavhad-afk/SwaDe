package app.swade.android.ui.design

import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AcUnit
import androidx.compose.material.icons.rounded.Carpenter
import androidx.compose.material.icons.rounded.Celebration
import androidx.compose.material.icons.rounded.CleaningServices
import androidx.compose.material.icons.rounded.DirectionsCar
import androidx.compose.material.icons.rounded.ElectricalServices
import androidx.compose.material.icons.rounded.FormatPaint
import androidx.compose.material.icons.rounded.HomeRepairService
import androidx.compose.material.icons.rounded.Kitchen
import androidx.compose.material.icons.rounded.LocalShipping
import androidx.compose.material.icons.rounded.Mic
import androidx.compose.material.icons.rounded.PestControl
import androidx.compose.material.icons.rounded.Plumbing
import androidx.compose.material.icons.rounded.School
import androidx.compose.material.icons.rounded.Videocam
import androidx.compose.material.icons.rounded.WaterDrop
import androidx.compose.material.icons.rounded.Work
import androidx.compose.material.icons.rounded.Yard
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp

/** How each service is drawn: an icon and a two-colour gradient. Unknown services get a neutral style. */
data class ServiceStyle(val icon: ImageVector, val from: Color, val to: Color, val short: String)

fun serviceStyle(id: String, label: String): ServiceStyle = when (id) {
    "plumbing" -> ServiceStyle(Icons.Rounded.Plumbing, Color(0xFF3A7BFF), Color(0xFF22D3EE), "Plumbing")
    "electrical" -> ServiceStyle(Icons.Rounded.ElectricalServices, Color(0xFFFF9F1C), Color(0xFFFFD23F), "Electrical")
    "ac_repair" -> ServiceStyle(Icons.Rounded.AcUnit, Color(0xFF06B6D4), Color(0xFF7DD3FC), "AC repair")
    "appliance_repair" -> ServiceStyle(Icons.Rounded.Kitchen, Color(0xFF4F46E5), Color(0xFF818CF8), "Appliances")
    "carpentry" -> ServiceStyle(Icons.Rounded.Carpenter, Color(0xFFB45309), Color(0xFFF59E0B), "Carpentry")
    "painting" -> ServiceStyle(Icons.Rounded.FormatPaint, Color(0xFFFF4F79), Color(0xFFFF9A62), "Painting")
    "cleaning" -> ServiceStyle(Icons.Rounded.CleaningServices, Color(0xFF10B981), Color(0xFF6EE7B7), "Cleaning")
    "pest_control" -> ServiceStyle(Icons.Rounded.PestControl, Color(0xFF65A30D), Color(0xFFBEF264), "Pest control")
    "ro_service" -> ServiceStyle(Icons.Rounded.WaterDrop, Color(0xFF0EA5E9), Color(0xFF38BDF8), "RO service")
    "cctv" -> ServiceStyle(Icons.Rounded.Videocam, Color(0xFF334155), Color(0xFF64748B), "CCTV")
    "moving" -> ServiceStyle(Icons.Rounded.LocalShipping, Color(0xFFEF4444), Color(0xFFF97316), "Movers")
    "gardening" -> ServiceStyle(Icons.Rounded.Yard, Color(0xFF16A34A), Color(0xFF84CC16), "Gardening")
    "car_service" -> ServiceStyle(Icons.Rounded.DirectionsCar, Color(0xFF1D4ED8), Color(0xFF60A5FA), "Car service")
    "tutoring" -> ServiceStyle(Icons.Rounded.School, Color(0xFF9333EA), Color(0xFFF472B6), "Tutoring")
    "event_services" -> ServiceStyle(Icons.Rounded.Celebration, Color(0xFFDB2777), Color(0xFFFBBF24), "Events")
    "pickup_delivery" -> ServiceStyle(Icons.Rounded.LocalShipping, Color(0xFF0891B2), Color(0xFF34D399), "Pickup")
    else -> ServiceStyle(Icons.Rounded.HomeRepairService, Brand.Primary, Brand.Accent, label)
}

/**
 * A small illustration for a service: gradient card, soft decorative shapes and a
 * floating icon "object" with a shadow. Drawn in code (no image files), so it's
 * crisp at any size and themeable.
 */
@Composable
fun ServiceIllustration(style: ServiceStyle, modifier: Modifier = Modifier) {
    Box(
        modifier
            .clip(RoundedCornerShape(22.dp))
            .background(Brush.linearGradient(listOf(style.from, style.to))),
        contentAlignment = Alignment.Center,
    ) {
        Canvas(Modifier.fillMaxSize()) { decorate(this) }
        // The "object": a white disc with the service icon, lifted by a soft shadow.
        Box(Modifier.fillMaxSize(0.62f), contentAlignment = Alignment.Center) {
            Box(
                Modifier
                    .fillMaxSize(0.92f)
                    .offset(y = 6.dp)
                    .clip(CircleShape)
                    .background(Color.Black.copy(alpha = 0.12f)),
            )
            Box(
                Modifier
                    .fillMaxSize(0.92f)
                    .clip(CircleShape)
                    .background(Brush.verticalGradient(listOf(Color.White, Color.White.copy(alpha = 0.86f))))
                    .border(2.dp, Color.White.copy(alpha = 0.7f), CircleShape),
                contentAlignment = Alignment.Center,
            ) {
                Icon(style.icon, contentDescription = null, tint = style.from, modifier = Modifier.fillMaxSize(0.52f))
            }
        }
    }
}

private fun decorate(d: DrawScope) = with(d) {
    val w = size.width
    val h = size.height
    // Big soft circles.
    drawCircle(Color.White.copy(alpha = 0.16f), radius = w * 0.42f, center = Offset(w * 0.92f, h * 0.05f))
    drawCircle(Color.White.copy(alpha = 0.10f), radius = w * 0.30f, center = Offset(w * 0.02f, h * 0.98f))
    // A "ground" ellipse under the object.
    drawOval(Color.White.copy(alpha = 0.18f), topLeft = Offset(w * 0.2f, h * 0.80f), size = Size(w * 0.6f, h * 0.08f))
    // Sparkles.
    sparkle(Offset(w * 0.18f, h * 0.22f), w * 0.06f)
    sparkle(Offset(w * 0.84f, h * 0.70f), w * 0.04f)
    drawCircle(Color.White.copy(alpha = 0.7f), radius = w * 0.018f, center = Offset(w * 0.78f, h * 0.24f))
}

private fun DrawScope.sparkle(c: Offset, r: Float) {
    val p = Path().apply {
        moveTo(c.x, c.y - r)
        quadraticTo(c.x, c.y, c.x + r, c.y)
        quadraticTo(c.x, c.y, c.x, c.y + r)
        quadraticTo(c.x, c.y, c.x - r, c.y)
        quadraticTo(c.x, c.y, c.x, c.y - r)
        close()
    }
    drawPath(p, Color.White.copy(alpha = 0.85f))
}

/** A tappable service tile: illustration + label. */
@Composable
fun ServiceTile(id: String, label: String, onClick: () -> Unit, modifier: Modifier = Modifier) {
    val style = serviceStyle(id, label)
    Column(
        modifier
            .clip(RoundedCornerShape(22.dp))
            .clickable(role = Role.Button, onClickLabel = "Ask for $label", onClick = onClick)
            .padding(4.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        ServiceIllustration(style, Modifier.fillMaxWidth().aspectRatio(1f))
        Text(
            style.short,
            style = MaterialTheme.typography.labelLarge,
            color = MaterialTheme.colorScheme.onBackground,
            textAlign = TextAlign.Center,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.padding(top = 8.dp),
        )
    }
}

/**
 * Welcome illustration: a glowing voice orb with service tiles floating around it,
 * gently bobbing. Communicates "ask by voice, get everyday things done".
 */
@Composable
fun HeroIllustration(modifier: Modifier = Modifier, partner: Boolean = false) {
    val transition = rememberInfiniteTransition(label = "hero")
    val bob by transition.animateFloat(-6f, 6f, infiniteRepeatable(tween(2600, easing = FastOutSlowInEasing), RepeatMode.Reverse), label = "bob")
    val tiles = listOf(
        Triple("plumbing", -118 to -70, -8f),
        Triple("electrical", 112 to -84, 10f),
        Triple("cleaning", -126 to 64, 6f),
        Triple("painting", 120 to 58, -10f),
        Triple("ac_repair", -10 to -128, 4f),
    )
    Box(modifier.fillMaxWidth().aspectRatio(1.25f), contentAlignment = Alignment.Center) {
        Canvas(Modifier.fillMaxSize()) {
            val c = Offset(size.width / 2, size.height / 2)
            for (i in 3 downTo 1) {
                drawCircle(Brand.PrimaryBright.copy(alpha = 0.10f * i), radius = size.minDimension * (0.12f + 0.09f * (4 - i)), center = c)
            }
        }
        tiles.forEachIndexed { i, (id, xy, rot) ->
            val dir = if (i % 2 == 0) 1f else -1f
            ServiceIllustration(
                serviceStyle(id, id),
                Modifier.offset(x = xy.first.dp, y = (xy.second + bob * dir).dp).size(64.dp).rotate(rot),
            )
        }
        Box(
            Modifier.offset(y = (bob * 0.5f).dp).size(96.dp).clip(CircleShape).background(Brand.Signature).border(3.dp, Color.White.copy(alpha = 0.5f), CircleShape),
            contentAlignment = Alignment.Center,
        ) {
            Icon(if (partner) Icons.Rounded.Work else Icons.Rounded.Mic, contentDescription = null, tint = Color.White, modifier = Modifier.size(44.dp))
        }
    }
}

/** The service a user may want, ready to drop into the assistant as a starting sentence. */
fun starterFor(label: String): String = "I need help with ${label.lowercase()}: "

@Composable
fun ServiceBadgeSmall(id: String, label: String, modifier: Modifier = Modifier) {
    ServiceIllustration(serviceStyle(id, label), modifier.size(52.dp))
}
