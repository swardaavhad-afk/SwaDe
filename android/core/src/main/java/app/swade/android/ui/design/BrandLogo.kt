package app.swade.android.ui.design

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

/**
 * The SwaDe mark: a rounded square in the signature gradient with a white "S"
 * swoosh and a spark (the same drawing as the launcher icons). SwaDe Partner
 * uses the same mark with the "Partner" lockup.
 */
@Composable
fun SwadeMark(modifier: Modifier = Modifier, size: Dp = 32.dp, partner: Boolean = false) {
    Box(
        modifier
            .size(size)
            .clip(RoundedCornerShape(size * 0.3f))
            .background(if (partner) Brush.linearGradient(listOf(Brand.Ink, Brand.InkHigh)) else Brand.Signature),
    ) {
        Canvas(Modifier.size(size)) {
            val s = this.size.width / 80f // drawing units: 80 x 80 (icon minus padding)
            fun o(x: Float, y: Float) = Offset((x - 14f) * s, (y - 14f) * s)
            val path = Path().apply {
                val a = o(66f, 38f); moveTo(a.x, a.y)
                val p1 = o(60f, 31f); val p2 = o(44f, 31f); val p3 = o(41f, 39f); cubicTo(p1.x, p1.y, p2.x, p2.y, p3.x, p3.y)
                val q1 = o(38f, 47f); val q2 = o(49f, 50f); val q3 = o(55f, 52f); cubicTo(q1.x, q1.y, q2.x, q2.y, q3.x, q3.y)
                val r1 = o(63f, 55f); val r2 = o(71f, 59f); val r3 = o(67f, 68f); cubicTo(r1.x, r1.y, r2.x, r2.y, r3.x, r3.y)
                val t1 = o(63f, 77f); val t2 = o(46f, 77f); val t3 = o(40f, 70f); cubicTo(t1.x, t1.y, t2.x, t2.y, t3.x, t3.y)
            }
            val ink = if (partner) Brand.PrimaryBright else Color.White
            drawPath(path, ink, style = Stroke(width = 9f * s, cap = StrokeCap.Round, join = StrokeJoin.Round))
            drawCircle(if (partner) Brand.Saffron else Color.White, radius = 4.5f * s, center = o(74f, 30f))
        }
    }
}

/** "SwaDe" wordmark with the mark; [partner] adds the "Partner" lockup. */
@Composable
fun Wordmark(modifier: Modifier = Modifier, large: Boolean = false, partner: Boolean = false) {
    Row(modifier.semantics { contentDescription = if (partner) "SwaDe Partner" else "SwaDe" }, verticalAlignment = Alignment.CenterVertically) {
        SwadeMark(size = if (large) 44.dp else 30.dp, partner = partner)
        Text(
            "  SwaDe",
            style = if (large) MaterialTheme.typography.displaySmall else MaterialTheme.typography.titleLarge,
            fontWeight = FontWeight.Black,
            color = MaterialTheme.colorScheme.onBackground,
        )
        if (partner) {
            Text(
                "PARTNER",
                style = MaterialTheme.typography.labelMedium,
                fontWeight = FontWeight.Black,
                color = Brand.InkDeep,
                modifier = Modifier.padding(start = 8.dp).clip(CircleShape).background(Brand.Saffron).padding(horizontal = 8.dp, vertical = 3.dp),
            )
        }
    }
}
