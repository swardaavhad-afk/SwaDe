package app.swade.android.ui.design

import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.LocalContentColor
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import kotlin.math.cos
import kotlin.math.sin

/**
 * The app's backdrop: slow-moving soft colour glows behind the content. Pure
 * gradients (no blur effect), so it looks the same on every Android version.
 */
@Composable
fun AuroraBackground(modifier: Modifier = Modifier, animated: Boolean = true, content: @Composable BoxScope.() -> Unit) {
    val glass = LocalGlass.current
    val t = if (animated) {
        val transition = rememberInfiniteTransition(label = "aurora")
        val v by transition.animateFloat(0f, 6.2832f, infiniteRepeatable(tween(26_000, easing = LinearEasing), RepeatMode.Restart), label = "t")
        v
    } else 0f
    Box(
        modifier
            .fillMaxSize()
            .background(glass.base)
            .drawBehind {
                val w = size.width
                val h = size.height
                val r = maxOf(w, h) * 0.55f
                val spots = listOf(
                    Offset(w * (0.15f + 0.08f * cos(t)), h * (0.12f + 0.05f * sin(t))),
                    Offset(w * (0.95f + 0.06f * sin(t * 0.8f)), h * (0.30f + 0.06f * cos(t * 0.8f))),
                    Offset(w * (0.10f + 0.07f * sin(t * 1.2f)), h * (0.80f + 0.05f * cos(t))),
                    Offset(w * (0.85f + 0.05f * cos(t * 1.1f)), h * (0.95f + 0.04f * sin(t))),
                )
                spots.forEachIndexed { i, c ->
                    val color = glass.blobs[i % glass.blobs.size]
                    drawCircle(Brush.radialGradient(listOf(color.copy(alpha = 0.32f), color.copy(alpha = 0f)), center = c, radius = r), radius = r, center = c)
                }
            },
    ) {
        // Text without an explicit colour must be readable on the backdrop (no Surface here).
        CompositionLocalProvider(LocalContentColor provides MaterialTheme.colorScheme.onBackground) { content() }
    }
}

/** A translucent card with a light edge, the core "glass" surface. */
@Composable
fun GlassCard(
    modifier: Modifier = Modifier,
    shape: Shape = RoundedCornerShape(24.dp),
    strong: Boolean = false,
    onClick: (() -> Unit)? = null,
    contentPadding: Dp = 18.dp,
    content: @Composable ColumnScope.() -> Unit,
) {
    val glass = LocalGlass.current
    Column(
        modifier
            .clip(shape)
            .background(if (strong) glass.fillStrong else glass.fill)
            .background(Brush.verticalGradient(listOf(glass.highlight, Color.Transparent)))
            .border(1.dp, Brush.verticalGradient(listOf(glass.stroke, glass.stroke.copy(alpha = 0.08f))), shape)
            .let { if (onClick != null) it.clickable(role = Role.Button, onClick = onClick) else it }
            .padding(contentPadding),
    ) {
        CompositionLocalProvider(LocalContentColor provides MaterialTheme.colorScheme.onSurface) { content() }
    }
}

/** The primary action: the signature gradient, pill-shaped, at least 56 dp tall. */
@Composable
fun GradientButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    loading: Boolean = false,
    icon: ImageVector? = null,
    brush: Brush = Brand.Signature,
) {
    val active = enabled && !loading
    Row(
        modifier
            .heightIn(min = 56.dp)
            .clip(CircleShape)
            .background(brush)
            .alpha(if (active) 1f else 0.55f)
            .clickable(enabled = active, role = Role.Button, onClick = onClick)
            .padding(horizontal = 24.dp, vertical = 14.dp),
        horizontalArrangement = Arrangement.Center,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (loading) {
            CircularProgressIndicator(Modifier.size(20.dp), color = Color.White, strokeWidth = 2.dp)
            Text("  Please wait…", color = Color.White, style = MaterialTheme.typography.labelLarge)
        } else {
            if (icon != null) Icon(icon, contentDescription = null, tint = Color.White, modifier = Modifier.size(20.dp).padding(end = 0.dp))
            Text((if (icon != null) "  " else "") + text, color = Color.White, style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Bold)
        }
    }
}

/** A secondary action on glass. */
@Composable
fun GlassButton(text: String, onClick: () -> Unit, modifier: Modifier = Modifier, enabled: Boolean = true, icon: ImageVector? = null) {
    val glass = LocalGlass.current
    Row(
        modifier
            .heightIn(min = 52.dp)
            .clip(CircleShape)
            .background(glass.fillStrong)
            .border(1.dp, glass.stroke, CircleShape)
            .alpha(if (enabled) 1f else 0.5f)
            .clickable(enabled = enabled, role = Role.Button, onClick = onClick)
            .padding(horizontal = 20.dp, vertical = 12.dp),
        horizontalArrangement = Arrangement.Center,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (icon != null) Icon(icon, contentDescription = null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(20.dp))
        Text((if (icon != null) "  " else "") + text, style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.onSurface)
    }
}

/** A text field that sits on glass. */
@Composable
fun GlassTextField(
    value: String,
    onValueChange: (String) -> Unit,
    label: String,
    modifier: Modifier = Modifier,
    leading: ImageVector? = null,
    trailing: (@Composable () -> Unit)? = null,
    singleLine: Boolean = true,
    enabled: Boolean = true,
    isError: Boolean = false,
    supporting: String? = null,
    keyboardOptions: KeyboardOptions = KeyboardOptions.Default,
    keyboardActions: KeyboardActions = KeyboardActions.Default,
    visualTransformation: VisualTransformation = VisualTransformation.None,
) {
    val glass = LocalGlass.current
    OutlinedTextField(
        value = value,
        onValueChange = onValueChange,
        label = { Text(label) },
        leadingIcon = leading?.let { { Icon(it, contentDescription = null) } },
        trailingIcon = trailing,
        singleLine = singleLine,
        enabled = enabled,
        isError = isError,
        supportingText = supporting?.let { { Text(it) } },
        keyboardOptions = keyboardOptions,
        keyboardActions = keyboardActions,
        visualTransformation = visualTransformation,
        shape = RoundedCornerShape(18.dp),
        colors = OutlinedTextFieldDefaults.colors(
            focusedContainerColor = glass.fillStrong,
            unfocusedContainerColor = glass.fill,
            disabledContainerColor = glass.fill,
            unfocusedBorderColor = glass.stroke,
            focusedBorderColor = MaterialTheme.colorScheme.primary,
        ),
        modifier = modifier.fillMaxWidth(),
    )
}

/** Small coloured status pill (task states, availability). */
@Composable
fun StatusChip(text: String, tone: Tone, modifier: Modifier = Modifier) {
    val c = tone.color()
    Text(
        text,
        style = MaterialTheme.typography.labelMedium,
        fontWeight = FontWeight.SemiBold,
        color = c,
        modifier = modifier.clip(CircleShape).background(c.copy(alpha = 0.16f)).padding(horizontal = 10.dp, vertical = 4.dp),
    )
}

enum class Tone { Brand, Success, Warning, Danger, Neutral }

@Composable
fun Tone.color(): Color = when (this) {
    Tone.Brand -> MaterialTheme.colorScheme.primary
    Tone.Success -> Brand.Mint
    Tone.Warning -> Brand.Saffron
    Tone.Danger -> MaterialTheme.colorScheme.error
    Tone.Neutral -> MaterialTheme.colorScheme.onSurfaceVariant
}

/** A round gradient badge holding an icon. */
@Composable
fun IconBadge(icon: ImageVector, modifier: Modifier = Modifier, brush: Brush = Brand.Signature, size: Dp = 44.dp) {
    Box(modifier.size(size).clip(CircleShape).background(brush), contentAlignment = Alignment.Center) {
        Icon(icon, contentDescription = null, tint = Color.White, modifier = Modifier.size(size * 0.5f))
    }
}

@Composable
fun SectionHeader(title: String, modifier: Modifier = Modifier, action: (@Composable RowScope.() -> Unit)? = null) {
    Row(modifier.fillMaxWidth().padding(top = 8.dp, bottom = 4.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(title, style = MaterialTheme.typography.titleLarge, color = MaterialTheme.colorScheme.onBackground, modifier = Modifier.weight(1f))
        action?.invoke(this)
    }
}
