package app.swade.android.ui

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

private val Light = lightColorScheme(
    primary = Color(0xFF0F766E),
    onPrimary = Color.White,
    primaryContainer = Color(0xFFCCEDE8),
    onPrimaryContainer = Color(0xFF00201C),
    secondary = Color(0xFF8A5A14),
    onSecondary = Color.White,
    secondaryContainer = Color(0xFFFCE6C4),
    onSecondaryContainer = Color(0xFF2C1700),
    background = Color(0xFFFBF7F2),
    onBackground = Color(0xFF1C1B19),
    surface = Color(0xFFFBF7F2),
    onSurface = Color(0xFF1C1B19),
    surfaceVariant = Color(0xFFEDE6DC),
    onSurfaceVariant = Color(0xFF4D4639),
    surfaceContainer = Color(0xFFF3EDE5),
    surfaceContainerHigh = Color(0xFFEDE6DC),
    error = Color(0xFFB3261E),
    errorContainer = Color(0xFFF9DEDC),
    onErrorContainer = Color(0xFF410E0B),
    outline = Color(0xFF7F7667),
)

private val Dark = darkColorScheme(
    primary = Color(0xFF7DD3C7),
    onPrimary = Color(0xFF003731),
    primaryContainer = Color(0xFF00504A),
    onPrimaryContainer = Color(0xFFCCEDE8),
    secondary = Color(0xFFF0BD74),
    onSecondary = Color(0xFF482900),
    secondaryContainer = Color(0xFF673D00),
    onSecondaryContainer = Color(0xFFFCE6C4),
    background = Color(0xFF111716),
    onBackground = Color(0xFFE2E3E0),
    surface = Color(0xFF111716),
    onSurface = Color(0xFFE2E3E0),
    surfaceVariant = Color(0xFF3F4946),
    onSurfaceVariant = Color(0xFFBEC9C5),
    surfaceContainer = Color(0xFF1B2220),
    surfaceContainerHigh = Color(0xFF252C2A),
    error = Color(0xFFF2B8B5),
    errorContainer = Color(0xFF8C1D18),
    onErrorContainer = Color(0xFFF9DEDC),
    outline = Color(0xFF899390),
)

@Composable
fun SwadeTheme(dark: Boolean = isSystemInDarkTheme(), content: @Composable () -> Unit) {
    MaterialTheme(colorScheme = if (dark) Dark else Light, content = content)
}
