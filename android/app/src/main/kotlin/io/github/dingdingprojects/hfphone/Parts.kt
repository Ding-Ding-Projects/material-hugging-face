@file:OptIn(ExperimentalMaterial3Api::class, ExperimentalFoundationApi::class)

package io.github.dingdingprojects.hfphone

import android.os.Build
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandVertically
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ColorScheme
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.Typography
import androidx.compose.material3.dynamicDarkColorScheme
import androidx.compose.material3.dynamicLightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.draw.scale
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Matrix
import androidx.compose.ui.graphics.Outline
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontVariation
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

// ---------------------------------------------------------------- look

val LocalSettings = staticCompositionLocalOf { Settings() }
val plain @Composable get() = LocalSettings.current.plain
val moves @Composable get() = LocalSettings.current.let { it.motion && !it.plain } && android.animation.ValueAnimator.areAnimatorsEnabled()

@OptIn(androidx.compose.ui.text.ExperimentalTextApi::class)
private fun face(id: Int, weight: Int) = Font(id, FontWeight(weight), variationSettings = FontVariation.Settings(FontVariation.weight(weight)))
private val Flex = FontFamily(face(R.font.google_sans_flex, 400), face(R.font.google_sans_flex, 500), face(R.font.google_sans_flex, 600), face(R.font.google_sans_flex, 700))
private val Code = FontFamily(face(R.font.google_sans_code, 400), face(R.font.google_sans_code, 600))
val mono @Composable get() = if (plain) FontFamily.Monospace else Code

private fun letters(f: FontFamily): Typography {
    fun s(size: Int, line: Int, weight: Int) = TextStyle(fontFamily = f, fontSize = size.sp, lineHeight = line.sp, fontWeight = FontWeight(weight))
    return Typography(
        displaySmall = s(34, 40, 500), headlineLarge = s(30, 36, 500), headlineMedium = s(26, 32, 500), headlineSmall = s(22, 28, 500),
        titleLarge = s(20, 26, 500), titleMedium = s(16, 22, 600), titleSmall = s(14, 20, 600),
        bodyLarge = s(16, 23, 400), bodyMedium = s(14, 20, 400), bodySmall = s(12, 17, 400),
        labelLarge = s(15, 20, 500), labelMedium = s(13, 18, 500), labelSmall = s(11, 15, 500),
    )
}

@Composable
fun isDark(s: Settings) = when (s.light) { Light.PHONE -> isSystemInDarkTheme(); Light.LIGHT -> false; Light.DARK -> true }

@Composable
fun scheme(s: Settings): ColorScheme {
    val dark = isDark(s)
    return when {
        s.plain -> if (dark) PlainDark else PlainLight
        s.colours == Colours.PHONE && Build.VERSION.SDK_INT >= 31 -> LocalContext.current.let { if (dark) dynamicDarkColorScheme(it) else dynamicLightColorScheme(it) }
        s.colours == Colours.MARIGOLD -> if (dark) MarigoldDark else MarigoldLight
        else -> if (dark) BlueDark else BlueLight
    }
}

@Composable
fun PhoneTheme(settings: Settings, content: @Composable () -> Unit) {
    CompositionLocalProvider(LocalSettings provides settings) {
        MaterialTheme(colorScheme = scheme(settings), typography = remember(settings.plain) { letters(if (settings.plain) FontFamily.Default else Flex) }, content = content)
    }
}

/** A shape of the shared design, scaled to where it is used. In plain mode everything is a rectangle. */
class Form(private val data: String) : Shape {
    override fun createOutline(size: Size, layoutDirection: LayoutDirection, density: Density): Outline {
        val path = Path().apply { addPath(PathParser().parsePathString(data).toPath()) }
        path.transform(Matrix().apply { scale(size.width / 100f, size.height / 100f) })
        return Outline.Generic(path)
    }
}
val Cookie = Form(Forms.cookie)
val Clover = Form(Forms.clover)
val Sunny = Form(Forms.sunny)
val Burst = Form(Forms.burst)
val Puffy = Form(Forms.puffy)
val Gem = Form(Forms.gem)

@Composable fun round(r: Dp): Shape = if (plain) RoundedCornerShape(3.dp) else RoundedCornerShape(r)

enum class Tone { P, S, T, E }
@Composable private fun tone(t: Tone) = MaterialTheme.colorScheme.let { c -> when (t) { Tone.P -> c.primary to c.onPrimary; Tone.S -> c.secondaryContainer to c.onSecondaryContainer; Tone.T -> c.tertiaryContainer to c.onTertiaryContainer; Tone.E -> c.errorContainer to c.onErrorContainer } }

/** An icon on a soft shape. It only decorates; the words beside it carry the meaning. */
@Composable
fun Badge(icon: ImageVector, tone: Tone = Tone.S, size: Dp = 44.dp, form: Shape? = null, turns: Boolean = false) {
    if (plain) return Icon(icon, null, Modifier.size(minOf(size, 32.dp)))
    val (back, front) = tone(tone)
    val shape = form ?: when (tone) { Tone.P -> Cookie; Tone.S -> Clover; else -> Sunny }
    val angle = if (turns && moves) rememberInfiniteTransition(label = "turn").animateFloat(0f, 360f, infiniteRepeatable(tween(14_000, easing = LinearEasing), RepeatMode.Restart), label = "turn").value else 0f
    Box(Modifier.size(size), Alignment.Center) {
        Box(Modifier.fillMaxSize().rotate(angle).clip(shape).background(back))
        Icon(icon, null, Modifier.size(size * .46f), tint = front)
    }
}

// ---------------------------------------------------------------- words

/** Shows a sentence in the chosen language; with both, Cantonese first and English smaller under it. */
@Composable
fun Txt(w: W, modifier: Modifier = Modifier, style: TextStyle = MaterialTheme.typography.bodyLarge, color: Color = Color.Unspecified, align: TextAlign? = null, lines: Int = Int.MAX_VALUE) {
    val lang = LocalSettings.current.lang
    if (lang != Lang.BOTH || w.en == w.yue) {
        Text(if (lang == Lang.YUE) w.yue else w.en, modifier, color, style = style, textAlign = align, maxLines = lines, overflow = TextOverflow.Ellipsis)
    } else {
        Column(modifier) {
            Text(w.yue, Modifier.fillMaxWidth().takeIf { align == TextAlign.Center } ?: Modifier, color, style = style, textAlign = align, maxLines = lines, overflow = TextOverflow.Ellipsis)
            Text(w.en, Modifier.fillMaxWidth().takeIf { align == TextAlign.Center } ?: Modifier, if (color == Color.Unspecified) MaterialTheme.colorScheme.onSurfaceVariant else color.copy(alpha = .8f), style = MaterialTheme.typography.bodySmall.let { if (style.fontSize.value > 20) MaterialTheme.typography.bodyMedium else it }, textAlign = align, maxLines = lines, overflow = TextOverflow.Ellipsis)
        }
    }
}
@Composable fun W.now(): String = one(LocalSettings.current.lang)
@Composable fun Small(w: W, modifier: Modifier = Modifier) = Txt(w, modifier, MaterialTheme.typography.bodyMedium, MaterialTheme.colorScheme.onSurfaceVariant)
@Composable fun Label(w: W) = Txt(w, Modifier.padding(start = 4.dp, top = 4.dp).semantics { heading() }, MaterialTheme.typography.titleSmall, MaterialTheme.colorScheme.onSurfaceVariant)

// ---------------------------------------------------------------- presses

enum class Kind { MAIN, SOFT, LINE, DANGER }

@Composable
fun Big(w: W, onClick: () -> Unit, modifier: Modifier = Modifier.fillMaxWidth(), kind: Kind = Kind.MAIN, icon: ImageVector? = null, small: Boolean = false) {
    val c = MaterialTheme.colorScheme
    val (back, front) = when (kind) { Kind.MAIN -> c.primary to c.onPrimary; Kind.SOFT -> c.secondaryContainer to c.onSecondaryContainer; Kind.LINE -> Color.Transparent to c.primary; Kind.DANGER -> c.errorContainer to c.onErrorContainer }
    val touch = remember { MutableInteractionSource() }
    val down by touch.collectIsPressedAsState()
    val soft by animateFloatAsState(if (down && moves) 1f else 0f, spring(.55f, 900f), label = "press")
    val height = if (small) 44.dp else 56.dp
    Surface(
        onClick, modifier.heightIn(min = height).scale(1f - .02f * soft).semantics { role = Role.Button },
        shape = if (plain) RoundedCornerShape(3.dp) else RoundedCornerShape(height / 2 - 14.dp * soft),
        color = back, contentColor = front, border = if (kind == Kind.LINE || plain) BorderStroke(1.dp, c.outline) else null, interactionSource = touch,
    ) {
        Row(Modifier.padding(horizontal = if (small) 16.dp else 24.dp, vertical = 8.dp), Arrangement.Center, Alignment.CenterVertically) {
            if (icon != null) { Icon(icon, null, Modifier.size(20.dp)); Spacer(Modifier.width(10.dp)) }
            Text(w.now(), style = MaterialTheme.typography.labelLarge, textAlign = TextAlign.Center)
        }
    }
}

@Composable
fun Tap(icon: ImageVector, w: W, onClick: () -> Unit, modifier: Modifier = Modifier) = IconButton(onClick, modifier.size(48.dp)) { Icon(icon, w.now(), Modifier.size(24.dp)) }

/** Rows that belong together: big corners outside, small ones between. */
@Composable
fun Group(vararg rows: (@Composable () -> Unit)?) {
    val list = rows.filterNotNull()
    Column(verticalArrangement = Arrangement.spacedBy(if (plain) 0.dp else 3.dp)) {
        list.forEachIndexed { i, row ->
            val top = if (i == 0) 22.dp else 6.dp
            val bottom = if (i == list.lastIndex) 22.dp else 6.dp
            Surface(Modifier.fillMaxWidth(), if (plain) RoundedCornerShape(0.dp) else RoundedCornerShape(top, top, bottom, bottom), MaterialTheme.colorScheme.surfaceContainerLow, border = if (plain) BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant) else null) { row() }
        }
    }
}

@Composable
fun Line(title: W, sub: W? = null, icon: ImageVector? = null, tone: Tone = Tone.S, onClick: (() -> Unit)? = null, onLong: (() -> Unit)? = null, end: (@Composable RowScope.() -> Unit)? = null) {
    val press = if (onClick == null) Modifier else Modifier.combinedClickable(onLongClick = onLong, role = Role.Button, onClick = onClick)
    Row(Modifier.fillMaxWidth().then(press).heightIn(min = 68.dp).padding(16.dp, 12.dp), Arrangement.spacedBy(14.dp), Alignment.CenterVertically) {
        if (icon != null) Badge(icon, tone)
        Column(Modifier.weight(1f)) {
            Txt(title, style = MaterialTheme.typography.titleMedium)
            if (sub != null) Small(sub)
        }
        if (end != null) end() else if (onClick != null) Icon(Sym.next, null, Modifier.size(20.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

@Composable
fun Toggle(title: W, on: Boolean, change: (Boolean) -> Unit, sub: W? = null, icon: ImageVector? = null, tone: Tone = Tone.S) {
    Row(
        Modifier.fillMaxWidth().toggleable(on, role = Role.Switch, onValueChange = change).heightIn(min = 68.dp).padding(16.dp, 12.dp),
        Arrangement.spacedBy(14.dp), Alignment.CenterVertically,
    ) {
        if (icon != null) Badge(icon, tone)
        Column(Modifier.weight(1f)) {
            Txt(title, style = MaterialTheme.typography.titleMedium)
            if (sub != null) Small(sub)
        }
        if (plain) androidx.compose.material3.Checkbox(on, null) else Switch(on, null, thumbContent = if (on) ({ Icon(Sym.check, null, Modifier.size(16.dp)) }) else null)
    }
}

// ---------------------------------------------------------------- searching

/** The search bar of every menu and list: words, or a pattern when .* is on, with the parts of a pattern to press. */
@Composable
fun Search(query: Query, change: (Query) -> Unit, hint: W, valid: Boolean, shown: Int, of: Int) {
    val c = MaterialTheme.colorScheme
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Row(Modifier.fillMaxWidth().clip(round(26.dp)).background(c.surfaceContainerHighest).then(if (plain) Modifier.border(1.dp, c.outline, round(3.dp)) else Modifier).padding(start = 16.dp, end = 4.dp).heightIn(min = 52.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon(Sym.search, null, Modifier.size(22.dp), tint = c.onSurfaceVariant)
            Box(Modifier.weight(1f).padding(horizontal = 12.dp)) {
                val name = hint.now()
                BasicTextField(
                    query.text, { change(query.copy(text = it.take(120))) }, Modifier.fillMaxWidth().semantics { contentDescription = name }, singleLine = true,
                    textStyle = MaterialTheme.typography.bodyLarge.copy(color = c.onSurface, fontFamily = if (query.regex) mono else MaterialTheme.typography.bodyLarge.fontFamily), cursorBrush = SolidColor(c.primary),
                )
                if (query.text.isEmpty()) Text(name, style = MaterialTheme.typography.bodyLarge, color = c.onSurfaceVariant, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
            if (query.text.isNotEmpty()) Tap(Sym.close, W("Clear", "清除"), { change(query.copy(text = "")) })
            val what = Say.useRegex.now()
            val state = (if (query.regex) Say.on else Say.off).now()
            Box(
                Modifier.size(48.dp).padding(6.dp).clip(round(12.dp)).background(if (query.regex) c.primary else c.surfaceContainerLow).clickable { change(query.copy(regex = !query.regex)) }
                    .semantics { contentDescription = what; stateDescription = state; role = Role.Switch }, Alignment.Center,
            ) { Text(".*", fontFamily = mono, fontWeight = FontWeight.SemiBold, color = if (query.regex) c.onPrimary else c.onSurface) }
        }
        if (query.regex || query.text.isNotEmpty()) Txt(if (!valid) Say.badPattern else if (shown == 0) Say.nothing else Say.count(shown, of), Modifier.padding(start = 16.dp), MaterialTheme.typography.bodySmall, if (valid) c.onSurfaceVariant else c.error)
        if (query.regex) Row(Modifier.horizontalScroll(rememberScrollState()), Arrangement.spacedBy(6.dp)) {
            for ((w, part) in listOf(Say.pStart to "^", Say.pAny to ".*", Say.pDigit to "\\d", Say.pMore to "+", Say.pMaybe to "?", Say.pOr to "|", Say.pEnd to "$")) {
                Surface({ change(query.copy(text = if (part == "^") "^" + query.text.removePrefix("^") else query.text + part)) }, shape = round(12.dp), color = c.surfaceContainerHigh, border = if (plain) BorderStroke(1.dp, c.outline) else null) {
                    Row(Modifier.padding(12.dp, 10.dp), Arrangement.spacedBy(8.dp)) { Text(part, fontFamily = mono, fontWeight = FontWeight.SemiBold); Text(w.now(), style = MaterialTheme.typography.bodyMedium) }
                }
            }
        }
    }
}

class Option<T>(val value: T, val title: W, val sub: W? = null)

/** A list of choices that opens where it stands, with its own search bar. */
@Composable
fun <T> Choice(label: W, options: List<Option<T>>, value: T, pick: (T) -> Unit, icon: ImageVector? = null) {
    var open by rememberSaveable { mutableStateOf(false) }
    var query by remember { mutableStateOf(Query()) }
    val c = MaterialTheme.colorScheme
    val chosen = options.firstOrNull { it.value == value }
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Label(label)
        val state = (if (open) W("open", "打開咗") else W("closed", "收埋咗")).now()
        val name = label.now()
        Row(
            Modifier.fillMaxWidth().clip(round(16.dp)).border(if (open) 2.dp else 1.dp, if (open) c.primary else c.outline, round(16.dp)).clickable { open = !open }.semantics { contentDescription = name; stateDescription = state; role = Role.DropdownList }
                .heightIn(min = 56.dp).padding(horizontal = 16.dp, vertical = 8.dp), Arrangement.spacedBy(12.dp), Alignment.CenterVertically,
        ) {
            if (icon != null) Icon(icon, null, Modifier.size(22.dp))
            Txt(chosen?.title ?: same(""), Modifier.weight(1f), MaterialTheme.typography.titleMedium)
            Icon(Sym.expand, null, Modifier.size(22.dp).rotate(if (open) 180f else 0f))
        }
        Slide(open) {
            Surface(shape = round(20.dp), color = c.surfaceContainer, shadowElevation = if (plain) 0.dp else 3.dp, border = if (plain) BorderStroke(1.dp, c.outline) else null) {
                Column(Modifier.padding(8.dp), Arrangement.spacedBy(4.dp)) {
                    val found = find(query, options) { it.title.all + " " + it.sub?.all.orEmpty() }
                    Search(query, { query = it }, Say.searchList, found.valid, found.items.size, options.size)
                    for (o in found.items) {
                        val on = o.value == value
                        Row(Modifier.fillMaxWidth().clip(round(14.dp)).background(if (on) c.secondaryContainer else Color.Transparent).clickable { pick(o.value); open = false; query = Query() }.semantics { selected = on }.heightIn(min = 52.dp).padding(16.dp, 8.dp), verticalAlignment = Alignment.CenterVertically) {
                            Column(Modifier.weight(1f)) { Txt(o.title); if (o.sub != null) Small(o.sub) }
                            if (on) Icon(Sym.check, null, Modifier.size(20.dp))
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun Slide(open: Boolean, content: @Composable () -> Unit) {
    if (!moves) { if (open) content() } else AnimatedVisibility(open, enter = expandVertically(spring(.8f, 500f)), exit = shrinkVertically()) { content() }
}

// ---------------------------------------------------------------- fields and bars

@Composable
fun Field(label: W, value: String, change: (String) -> Unit, icon: ImageVector? = null, problem: W? = null, options: KeyboardOptions = KeyboardOptions.Default, done: () -> Unit = {}, end: (@Composable () -> Unit)? = null, code: Boolean = false) {
    val c = MaterialTheme.colorScheme
    val name = label.now()
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Label(label)
        Row(Modifier.fillMaxWidth().clip(round(16.dp)).background(c.surfaceContainerLowest).border(if (problem != null) 2.dp else 1.dp, if (problem != null) c.error else c.outline, round(16.dp)).heightIn(min = 58.dp).padding(start = 16.dp, end = 4.dp), Arrangement.spacedBy(12.dp), Alignment.CenterVertically) {
            if (icon != null) Icon(icon, null, Modifier.size(22.dp), tint = c.onSurfaceVariant)
            BasicTextField(value, change, Modifier.weight(1f).padding(vertical = 8.dp).semantics { contentDescription = name }, singleLine = true, textStyle = MaterialTheme.typography.bodyLarge.copy(color = c.onSurface, fontFamily = if (code) mono else MaterialTheme.typography.bodyLarge.fontFamily), cursorBrush = SolidColor(c.primary), keyboardOptions = options, keyboardActions = KeyboardActions { done() })
            end?.invoke()
        }
        if (problem != null) Txt(problem, Modifier.padding(start = 4.dp), MaterialTheme.typography.bodyMedium, c.error)
    }
}

/** Progress as a wave that keeps moving while something really runs. */
@Composable
fun Wave(part: Float?, modifier: Modifier = Modifier.fillMaxWidth()) {
    if (plain) return if (part == null) androidx.compose.material3.LinearProgressIndicator(modifier) else androidx.compose.material3.LinearProgressIndicator({ part }, modifier)
    val c = MaterialTheme.colorScheme
    val go = moves
    val shift = if (go) rememberInfiniteTransition(label = "wave").animateFloat(0f, 1f, infiniteRepeatable(tween(1100, easing = LinearEasing)), label = "wave").value else 0f
    val run = if (part == null && go) rememberInfiniteTransition(label = "run").animateFloat(0f, 1f, infiniteRepeatable(tween(1700)), label = "run").value else 0f
    val shown by animateFloatAsState(part ?: .4f, tween(400), label = "part")
    Canvas(modifier.height(14.dp)) {
        val w = 4.dp.toPx(); val long = 34.dp.toPx(); val high = 3.dp.toPx(); val mid = size.height / 2
        val from = if (part == null) (size.width * (run * 1.4f - .4f)) else w / 2
        val to = (if (part == null) from + size.width * .4f else size.width * shown).coerceAtMost(size.width - w / 2)
        val path = Path()
        var x = from.coerceAtLeast(w / 2)
        var first = true
        while (x <= to) {
            val y = mid + high * kotlin.math.sin((x / long - shift) * 2 * Math.PI).toFloat()
            if (first) path.moveTo(x, y) else path.lineTo(x, y)
            first = false
            x += 2f
        }
        if (to + 8.dp.toPx() < size.width) drawLine(c.surfaceContainerHighest, Offset(to + 8.dp.toPx(), mid), Offset(size.width - w / 2, mid), w, StrokeCap.Round)
        drawPath(path, c.primary, style = Stroke(w, cap = StrokeCap.Round))
    }
}

/** The six groups of a certificate, large enough to compare across a room. */
@Composable
fun CodeGrid(code: List<String>, bad: Boolean = false) {
    val c = MaterialTheme.colorScheme
    val name = code.joinToString(", ") { it.toList().joinToString(" ") }
    Column(Modifier.semantics(mergeDescendants = true) { contentDescription = name }, Arrangement.spacedBy(8.dp)) {
        for (row in code.chunked(3)) Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            for (part in row) Box(Modifier.weight(1f).clip(round(16.dp)).background(if (bad) c.errorContainer else c.surfaceContainerLow).then(if (plain) Modifier.border(1.dp, c.outline) else Modifier).padding(vertical = 16.dp), Alignment.Center) {
                Text(part, fontFamily = mono, fontWeight = FontWeight.SemiBold, fontSize = 23.sp, color = if (bad) c.onErrorContainer else c.onSurface, maxLines = 1)
            }
        }
    }
}

// ---------------------------------------------------------------- pages

/** A native page: a bar with back, a part that scrolls, and the main presses where the thumb is. */
@Composable
fun Sheet(title: W?, back: (() -> Unit)?, foot: (@Composable ColumnScope.() -> Unit)? = null, action: (@Composable RowScope.() -> Unit)? = null, center: Boolean = false, content: @Composable ColumnScope.() -> Unit) {
    Column(Modifier.fillMaxSize(), horizontalAlignment = Alignment.CenterHorizontally) {
        Row(Modifier.fillMaxWidth().heightIn(min = 60.dp).padding(horizontal = 6.dp), verticalAlignment = Alignment.CenterVertically) {
            if (back != null) Tap(Sym.back, Say.back, back)
            if (title != null) Txt(title, Modifier.weight(1f).padding(start = 8.dp).semantics { heading() }, MaterialTheme.typography.headlineSmall, lines = 2) else Spacer(Modifier.weight(1f))
            action?.invoke(this)
        }
        Column(Modifier.weight(1f).widthIn(max = 640.dp).fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 20.dp, vertical = 8.dp), Arrangement.spacedBy(16.dp), if (center) Alignment.CenterHorizontally else Alignment.Start, content)
        if (foot != null) Column(Modifier.widthIn(max = 640.dp).fillMaxWidth().padding(20.dp, 10.dp, 20.dp, 12.dp), Arrangement.spacedBy(8.dp), content = foot)
    }
}

/** The app's own sign: a friendly face on the cookie shape. */
@Composable
fun Face(size: Dp) {
    val c = MaterialTheme.colorScheme
    val back = c.primary
    val front = c.onPrimary
    Canvas(Modifier.size(size)) {
        val k = this.size.width / 100f
        val shape = Path().apply { addPath(PathParser().parsePathString(Forms.cookie).toPath()); transform(Matrix().apply { scale(k, k) }) }
        drawPath(shape, back)
        drawCircle(front, 6.5f * k, Offset(37f * k, 44f * k))
        drawCircle(front, 6.5f * k, Offset(63f * k, 44f * k))
        drawPath(Path().apply { moveTo(30f * k, 58f * k); cubicTo(35f * k, 69f * k, 65f * k, 69f * k, 70f * k, 58f * k) }, front, style = Stroke(6.5f * k, cap = StrokeCap.Round))
    }
}

@Composable fun Dot(good: Boolean) = Box(Modifier.size(12.dp).clip(CircleShape).background(if (good) Color(0xFF1E8E4A) else MaterialTheme.colorScheme.outline))
