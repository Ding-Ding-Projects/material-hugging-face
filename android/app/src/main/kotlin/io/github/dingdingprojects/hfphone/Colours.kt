package io.github.dingdingprojects.hfphone

import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.ui.graphics.Color

// The colour roles of the desktop app, from design/tokens.json and design/material.css.
internal val BlueDark = darkColorScheme(
    primary = Color(0xFFB4C5FF), onPrimary = Color(0xFF002979), primaryContainer = Color(0xFF2F4480), onPrimaryContainer = Color(0xFFDBE1FF),
    secondary = Color(0xFFC1C5DD), onSecondary = Color(0xFF121318), secondaryContainer = Color(0xFF414659), onSecondaryContainer = Color(0xFFDDE1F9),
    tertiary = Color(0xFFFDBB00), onTertiary = Color(0xFF121318), tertiaryContainer = Color(0xFF5C4200), onTertiaryContainer = Color(0xFFFFE5B8),
    error = Color(0xFFFFB4AB), onError = Color(0xFF121318), errorContainer = Color(0xFF8A0008), onErrorContainer = Color(0xFFFFE2DE),
    background = Color(0xFF121318), onBackground = Color(0xFFE3E2E9), surface = Color(0xFF121318), onSurface = Color(0xFFE3E2E9), surfaceVariant = Color(0xFF34343A), onSurfaceVariant = Color(0xFFC6C6D0),
    outline = Color(0xFF8F909A), outlineVariant = Color(0xFF45464F),
    surfaceContainerLowest = Color(0xFF0D0E13), surfaceContainerLow = Color(0xFF1E1F25), surfaceContainer = Color(0xFF1E1F25), surfaceContainerHigh = Color(0xFF292A2F), surfaceContainerHighest = Color(0xFF34343A),
)
internal val BlueLight = lightColorScheme(
    primary = Color(0xFF2155CD), onPrimary = Color(0xFFFFFFFF), primaryContainer = Color(0xFFDBE1FF), onPrimaryContainer = Color(0xFF00174C),
    secondary = Color(0xFF595E72), onSecondary = Color(0xFFFAF8FF), secondaryContainer = Color(0xFFDDE1F9), onSecondaryContainer = Color(0xFF161B2C),
    tertiary = Color(0xFF6E5000), onTertiary = Color(0xFFFAF8FF), tertiaryContainer = Color(0xFFFFDB98), onTertiaryContainer = Color(0xFF402D00),
    error = Color(0xFFC1211F), onError = Color(0xFFFAF8FF), errorContainer = Color(0xFFFFDEDA), onErrorContainer = Color(0xFF710005),
    background = Color(0xFFFAF8FF), onBackground = Color(0xFF1A1B21), surface = Color(0xFFFAF8FF), onSurface = Color(0xFF1A1B21), surfaceVariant = Color(0xFFE3E2E9), onSurfaceVariant = Color(0xFF45464F),
    outline = Color(0xFF757680), outlineVariant = Color(0xFFC6C6D0),
    surfaceContainerLowest = Color(0xFFFFFFFF), surfaceContainerLow = Color(0xFFF4F3FA), surfaceContainer = Color(0xFFEEEDF4), surfaceContainerHigh = Color(0xFFE9E7EF), surfaceContainerHighest = Color(0xFFE3E2E9),
)
internal val MarigoldDark = darkColorScheme(
    primary = Color(0xFFF7BE36), onPrimary = Color(0xFF402D00), primaryContainer = Color(0xFF5C4300), onPrimaryContainer = Color(0xFFFFDEA0),
    secondary = Color(0xFFD8C4A0), onSecondary = Color(0xFF17130B), secondaryContainer = Color(0xFF53452A), onSecondaryContainer = Color(0xFFF5E0BB),
    tertiary = Color(0xFFFFB3B3), onTertiary = Color(0xFF17130B), tertiaryContainer = Color(0xFF8D1224), onTertiaryContainer = Color(0xFFFFE1E0),
    error = Color(0xFFFFB4AB), onError = Color(0xFF17130B), errorContainer = Color(0xFF8A0008), onErrorContainer = Color(0xFFFFE2DE),
    background = Color(0xFF17130B), onBackground = Color(0xFFEBE1D4), surface = Color(0xFF17130B), onSurface = Color(0xFFEBE1D4), surfaceVariant = Color(0xFF39342B), onSurfaceVariant = Color(0xFFD0C5B4),
    outline = Color(0xFF998F80), outlineVariant = Color(0xFF4D4639),
    surfaceContainerLowest = Color(0xFF110E07), surfaceContainerLow = Color(0xFF241F17), surfaceContainer = Color(0xFF241F17), surfaceContainerHigh = Color(0xFF2E2921), surfaceContainerHighest = Color(0xFF39342B),
)
internal val MarigoldLight = lightColorScheme(
    primary = Color(0xFF795900), onPrimary = Color(0xFFFFFFFF), primaryContainer = Color(0xFFFFDEA0), onPrimaryContainer = Color(0xFF261900),
    secondary = Color(0xFF6C5C3F), onSecondary = Color(0xFFFFF8F2), secondaryContainer = Color(0xFFF5E0BB), onSecondaryContainer = Color(0xFF241A04),
    tertiary = Color(0xFFA12331), onTertiary = Color(0xFFFFF8F2), tertiaryContainer = Color(0xFFFFD6D5), onTertiaryContainer = Color(0xFF680014),
    error = Color(0xFFC1211F), onError = Color(0xFFFFF8F2), errorContainer = Color(0xFFFFDEDA), onErrorContainer = Color(0xFF710005),
    background = Color(0xFFFFF8F2), onBackground = Color(0xFF1F1B13), surface = Color(0xFFFFF8F2), onSurface = Color(0xFF1F1B13), surfaceVariant = Color(0xFFEBE1D4), onSurfaceVariant = Color(0xFF4D4639),
    outline = Color(0xFF7F7667), outlineVariant = Color(0xFFD0C5B4),
    surfaceContainerLowest = Color(0xFFFFFFFF), surfaceContainerLow = Color(0xFFFDF2E5), surfaceContainer = Color(0xFFF7ECDF), surfaceContainerHigh = Color(0xFFF1E7D9), surfaceContainerHighest = Color(0xFFEBE1D4),
)
internal val PlainLight = lightColorScheme(
    primary = Color(0xFF0B57D0), onPrimary = Color.White, primaryContainer = Color(0xFFEEEEEE), onPrimaryContainer = Color(0xFF111111),
    secondaryContainer = Color(0xFFEEEEEE), onSecondaryContainer = Color(0xFF111111), tertiaryContainer = Color(0xFFEEEEEE), onTertiaryContainer = Color(0xFF111111),
    background = Color.White, onBackground = Color(0xFF111111), surface = Color.White, onSurface = Color(0xFF111111), onSurfaceVariant = Color(0xFF444444),
    outline = Color(0xFF777777), outlineVariant = Color(0xFFBBBBBB), errorContainer = Color(0xFFFFE5E5), onErrorContainer = Color(0xFF7A0000),
    surfaceContainerLowest = Color.White, surfaceContainerLow = Color.White, surfaceContainer = Color.White, surfaceContainerHigh = Color(0xFFEEEEEE), surfaceContainerHighest = Color(0xFFEEEEEE),
)
internal val PlainDark = darkColorScheme(
    primary = Color(0xFF8AB4F8), onPrimary = Color(0xFF111111), primaryContainer = Color(0xFF333333), onPrimaryContainer = Color(0xFFEEEEEE),
    secondaryContainer = Color(0xFF333333), onSecondaryContainer = Color(0xFFEEEEEE), tertiaryContainer = Color(0xFF333333), onTertiaryContainer = Color(0xFFEEEEEE),
    background = Color(0xFF111111), onBackground = Color(0xFFEEEEEE), surface = Color(0xFF111111), onSurface = Color(0xFFEEEEEE), onSurfaceVariant = Color(0xFFBBBBBB),
    outline = Color(0xFF999999), outlineVariant = Color(0xFF555555),
    surfaceContainerLowest = Color(0xFF111111), surfaceContainerLow = Color(0xFF111111), surfaceContainer = Color(0xFF111111), surfaceContainerHigh = Color(0xFF333333), surfaceContainerHighest = Color(0xFF333333),
)
