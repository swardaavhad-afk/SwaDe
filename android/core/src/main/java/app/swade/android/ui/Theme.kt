package app.swade.android.ui

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.swade.android.ui.design.Brand
import app.swade.android.ui.design.GlassTokens
import app.swade.android.ui.design.LocalGlass

private val Light = lightColorScheme(
    primary = Brand.Primary,
    onPrimary = Brand.White,
    primaryContainer = Brand.PrimarySoft,
    onPrimaryContainer = Brand.PrimaryDeep,
    secondary = Brand.Accent,
    onSecondary = Brand.White,
    secondaryContainer = Brand.AccentSoft,
    onSecondaryContainer = Brand.AccentDeep,
    tertiary = Brand.Mint,
    onTertiary = Brand.InkDeep,
    background = Brand.Mist,
    onBackground = Brand.InkDeep,
    surface = Brand.Mist,
    onSurface = Brand.InkDeep,
    surfaceVariant = Brand.MistDeep,
    onSurfaceVariant = Brand.InkMuted,
    surfaceContainer = Brand.White,
    surfaceContainerHigh = Brand.MistDeep,
    error = Brand.Danger,
    onError = Brand.White,
    errorContainer = Brand.DangerSoft,
    onErrorContainer = Brand.DangerDeep,
    outline = Brand.Line,
)

private val Dark = darkColorScheme(
    primary = Brand.PrimaryBright,
    onPrimary = Brand.InkDeep,
    primaryContainer = Brand.PrimaryDeep,
    onPrimaryContainer = Brand.PrimarySoft,
    secondary = Brand.AccentBright,
    onSecondary = Brand.InkDeep,
    secondaryContainer = Brand.AccentDeep,
    onSecondaryContainer = Brand.AccentSoft,
    tertiary = Brand.Mint,
    onTertiary = Brand.InkDeep,
    background = Brand.Ink,
    onBackground = Brand.White,
    surface = Brand.Ink,
    onSurface = Brand.White,
    surfaceVariant = Brand.InkRaised,
    onSurfaceVariant = Brand.OnInkMuted,
    surfaceContainer = Brand.InkRaised,
    surfaceContainerHigh = Brand.InkHigh,
    error = Brand.DangerBright,
    onError = Brand.InkDeep,
    errorContainer = Brand.DangerDeep,
    onErrorContainer = Brand.DangerSoft,
    outline = Brand.OnInkLine,
)

private val Type = Typography().let { t ->
    t.copy(
        displaySmall = t.displaySmall.copy(fontWeight = FontWeight.Black, letterSpacing = (-1).sp),
        headlineLarge = t.headlineLarge.copy(fontWeight = FontWeight.ExtraBold, letterSpacing = (-0.5).sp),
        headlineMedium = t.headlineMedium.copy(fontWeight = FontWeight.ExtraBold, letterSpacing = (-0.5).sp),
        headlineSmall = t.headlineSmall.copy(fontWeight = FontWeight.Bold),
        titleLarge = t.titleLarge.copy(fontWeight = FontWeight.Bold),
        titleMedium = t.titleMedium.copy(fontWeight = FontWeight.SemiBold),
        titleSmall = t.titleSmall.copy(fontWeight = FontWeight.SemiBold),
        bodyLarge = t.bodyLarge.copy(fontSize = 17.sp, lineHeight = 25.sp),
        bodyMedium = t.bodyMedium.copy(fontSize = 15.sp, lineHeight = 22.sp),
        labelLarge = TextStyle(fontSize = 15.sp, fontWeight = FontWeight.SemiBold, letterSpacing = 0.2.sp),
    )
}

private val AppShapes = Shapes(
    extraSmall = RoundedCornerShape(10.dp),
    small = RoundedCornerShape(14.dp),
    medium = RoundedCornerShape(20.dp),
    large = RoundedCornerShape(26.dp),
    extraLarge = RoundedCornerShape(32.dp),
)

@Composable
fun SwadeTheme(dark: Boolean = isSystemInDarkTheme(), content: @Composable () -> Unit) {
    CompositionLocalProvider(LocalGlass provides if (dark) GlassTokens.Dark else GlassTokens.Light) {
        MaterialTheme(colorScheme = if (dark) Dark else Light, typography = Type, shapes = AppShapes, content = content)
    }
}
