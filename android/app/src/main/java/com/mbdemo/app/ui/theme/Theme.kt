package com.mbdemo.app.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp

val Indigo = Color(0xFF3F2D8F)
val IndigoDark = Color(0xFF2A1D66)
val Honey = Color(0xFFF2B33D)
val Cream = Color(0xFFF7F5F0)
val Ink = Color(0xFF1D2433)
val Positive = Color(0xFF1A7F4B)
val Negative = Color(0xFFB42318)

private val colors = lightColorScheme(
    primary = Indigo,
    onPrimary = Color.White,
    primaryContainer = Color(0xFFE6E1FA),
    onPrimaryContainer = IndigoDark,
    secondary = Honey,
    onSecondary = Ink,
    secondaryContainer = Color(0xFFFCEBC7),
    onSecondaryContainer = Color(0xFF5A3D00),
    background = Cream,
    onBackground = Ink,
    surface = Color.White,
    onSurface = Ink,
    surfaceVariant = Color(0xFFEDEAF3),
    onSurfaceVariant = Color(0xFF5D6677),
    error = Negative,
)

private val typography = Typography().run {
    copy(
        displaySmall = displaySmall.copy(fontWeight = FontWeight.Bold),
        headlineMedium = headlineMedium.copy(fontWeight = FontWeight.Bold),
        titleMedium = titleMedium.copy(fontWeight = FontWeight.SemiBold),
    )
}

val AmountStyle = TextStyle(fontSize = 40.sp, fontWeight = FontWeight.Bold)

@Composable
fun MbDemoTheme(content: @Composable () -> Unit) {
    MaterialTheme(colorScheme = colors, typography = typography, content = content)
}
