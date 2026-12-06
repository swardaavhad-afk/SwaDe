package app.swade.android.ui.design

import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color

/**
 * SwaDe's palette: clean and professional. A confident blue for actions, deep
 * navy and slate for text and dark surfaces, amber only for warnings, green for
 * success. Gradients are subtle (blue → cyan).
 */
object Brand {
    val White = Color(0xFFFFFFFF)

    val Primary = Color(0xFF2563EB)        // blue 600
    val PrimaryBright = Color(0xFF7CB0FF)  // readable on navy
    val PrimaryDeep = Color(0xFF0B2A6B)
    val PrimarySoft = Color(0xFFE3EDFF)

    val Accent = Color(0xFF0891B2)         // cyan 600 (secondary actions, highlights)
    val AccentBright = Color(0xFF67D4EA)
    val AccentDeep = Color(0xFF07404F)
    val AccentSoft = Color(0xFFD9F5FB)

    val Saffron = Color(0xFFF59E0B)        // amber: warnings only
    val Mint = Color(0xFF10B981)           // success
    val Sky = Color(0xFF38BDF8)

    val Ink = Color(0xFF0A1428)            // navy background (dark)
    val InkDeep = Color(0xFF0F172A)        // slate 900 text (light)
    val InkRaised = Color(0xFF13203A)
    val InkHigh = Color(0xFF1C2B4A)
    val InkMuted = Color(0xFF475569)       // slate 600
    val OnInkMuted = Color(0xFFA8B5CC)
    val OnInkLine = Color(0xFF334766)

    val Mist = Color(0xFFF5F7FB)           // light background
    val MistDeep = Color(0xFFE7ECF4)
    val Line = Color(0xFFCBD5E1)

    val Danger = Color(0xFFDC2626)
    val DangerBright = Color(0xFFFCA5A5)
    val DangerDeep = Color(0xFF5F1111)
    val DangerSoft = Color(0xFFFEE2E2)

    /** The signature gradient (main buttons, mic orb, selected tab). */
    val Signature = Brush.linearGradient(listOf(Color(0xFF1D4ED8), Color(0xFF2563EB), Color(0xFF0891B2)))
    /** Warnings and high-risk confirmations. */
    val Sunrise = Brush.linearGradient(listOf(Color(0xFFF59E0B), Color(0xFFF97316)))
}

/** Translucent "glass" surface colours for the current theme. */
data class GlassTokens(
    val fill: Color,
    val fillStrong: Color,
    val stroke: Color,
    val highlight: Color,
    val blobs: List<Color>,
    val base: Color,
) {
    companion object {
        val Dark = GlassTokens(
            fill = Color(0x14FFFFFF),
            fillStrong = Color(0x24FFFFFF),
            stroke = Color(0x2EFFFFFF),
            highlight = Color(0x14FFFFFF),
            blobs = listOf(Color(0xFF1D4ED8), Color(0xFF0E7490), Color(0xFF1E3A8A), Color(0xFF155E75)),
            base = Brand.Ink,
        )
        val Light = GlassTokens(
            fill = Color(0xCCFFFFFF),
            fillStrong = Color(0xF2FFFFFF),
            stroke = Color(0xFFE2E8F0),
            highlight = Color(0x66FFFFFF),
            blobs = listOf(Color(0xFFBFDBFE), Color(0xFFCFFAFE), Color(0xFFDBEAFE), Color(0xFFE0F2FE)),
            base = Brand.Mist,
        )
    }
}

val LocalGlass = staticCompositionLocalOf { GlassTokens.Dark }
