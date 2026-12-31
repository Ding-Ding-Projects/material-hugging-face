@file:OptIn(ExperimentalMaterial3Api::class)

package io.github.dingdingprojects.hfphone

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.Settings as AndroidSettings
import android.text.format.DateUtils
import android.text.format.Formatter
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.waitForUpOrCancellation
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

private fun whenWas(at: Long): String = if (at == 0L) "" else DateUtils.getRelativeTimeSpanString(at, System.currentTimeMillis(), DateUtils.MINUTE_IN_MILLIS).toString()
private fun clock(at: Long): String = java.text.DateFormat.getTimeInstance(java.text.DateFormat.SHORT).format(java.util.Date(at))
private fun Context.copy(text: String) = getSystemService(ClipboardManager::class.java).setPrimaryClip(ClipData.newPlainText("", text))

/** Everything on the screen. `page` draws the web app's own page. */
@Composable
fun Whole(m: Model, page: @Composable (Modifier) -> Unit) {
    PhoneTheme(m.settings) {
        Surface(Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
            if (m.locked) LockScreen(m) else Box(Modifier.fillMaxSize()) {
                // The page stays where it is while other screens lie over it, so nothing in it is lost.
                PageScreen(m, page, m.screen == Screen.Page)
                if (moves) AnimatedContent(m.screen, transitionSpec = { (fadeIn(tween(220, 60)) + scaleIn(tween(320), .94f)) togetherWith fadeOut(tween(90)) }, label = "screen") { Over(m, it) } else Over(m, m.screen)
                if (m.menu) Menu(m)
                m.held?.let { HeldMenu(m, it) }
                m.leaving?.let { Leaving(m, it) }
                if (m.forgetting) Forgetting(m)
                m.toast?.let { t ->
                    Surface(Modifier.align(Alignment.BottomCenter).navigationBarsPadding().padding(24.dp), round(16.dp), MaterialTheme.colorScheme.inverseSurface, MaterialTheme.colorScheme.inverseOnSurface) { Txt(t, Modifier.padding(20.dp, 14.dp), color = MaterialTheme.colorScheme.inverseOnSurface) }
                }
            }
        }
    }
}

@Composable
private fun Over(m: Model, screen: Screen) {
    if (screen == Screen.Page) return
    Surface(Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
        Box(Modifier.fillMaxSize()) {
            if (screen == Screen.Connect && !plain) Box(Modifier.align(Alignment.TopEnd).offset(150.dp, (-150).dp).size(430.dp).clip(Cookie).background(MaterialTheme.colorScheme.primaryContainer))
            Box(Modifier.fillMaxSize().safeDrawingPadding().imePadding()) {
                when (screen) {
                    Screen.Connect -> Connect(m)
                    Screen.Where -> Where(m)
                    is Screen.Looking -> Looking(m, screen)
                    is Screen.Compare -> Compare(m, screen)
                    Screen.Different -> Different(m)
                    is Screen.Refused -> Refused(m, screen)
                    is Screen.OldView -> OldView(m, screen)
                    Screen.Servers -> Servers(m)
                    is Screen.Changed -> Changed(m, screen)
                    Screen.Alerts -> Alerts(m)
                    Screen.Settings -> SettingsHome(m)
                    Screen.LockSet -> LockSet(m)
                    Screen.Look -> Look(m)
                    Screen.Language -> Language(m)
                    Screen.Version -> Version(m)
                    Screen.Files -> FilesScreen(m)
                    Screen.Now -> Now(m)
                    Screen.Page -> Unit
                }
            }
        }
    }
}

// ---------------------------------------------------------------- connecting

@Composable
private fun Connect(m: Model) {
    val context = LocalContext.current
    Sheet(null, if (m.canBack) m::back else null, foot = {
        Big(Say.connect, m::connect)
        Big(Say.whereAsk, { m.go(Screen.Where) }, kind = Kind.SOFT)
    }) {
        Face(72.dp)
        Spacer(Modifier.height(20.dp))
        Txt(Say.heroA, style = MaterialTheme.typography.displaySmall)
        Txt(Say.heroB, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Spacer(Modifier.height(12.dp))
        Field(
            Say.link, m.link, { m.link = it; m.linkProblem = null }, Sym.link, m.linkProblem,
            KeyboardOptions(capitalization = KeyboardCapitalization.None, autoCorrectEnabled = false, keyboardType = KeyboardType.Uri, imeAction = ImeAction.Go), m::connect,
            end = { Tap(Sym.paste, Say.paste, { context.getSystemService(ClipboardManager::class.java).primaryClip?.getItemAt(0)?.coerceToText(context)?.let { m.link = it.toString().trim().take(300); m.linkProblem = null } }) }, code = true,
        )
    }
}

@Composable
private fun Where(m: Model) = Sheet(Say.where, m::back, foot = { Big(Say.enterLink, m::back) }) {
    @Composable fun n(t: String) = Text(t, style = MaterialTheme.typography.titleLarge)
    Group(
        { Line(Say.where1, Say.where1b, Sym.devices, end = { n("1") }) },
        { Line(Say.where2, Say.where2b, Sym.dns, end = { n("2") }) },
        { Line(Say.where3, Say.where3b, Sym.wifi, end = { n("3") }) },
        { Line(Say.where4, Say.where4b, Sym.copy, end = { n("4") }) },
    )
    Surface(shape = round(22.dp), color = MaterialTheme.colorScheme.secondaryContainer) { Column(Modifier.padding(20.dp), Arrangement.spacedBy(6.dp)) { Txt(Say.sameWifi, style = MaterialTheme.typography.titleMedium); Txt(Say.sameWifiB, style = MaterialTheme.typography.bodyMedium) } }
}

@Composable
private fun Looking(m: Model, s: Screen.Looking) = Sheet(Say.connecting, m::back, foot = { Big(Say.cancel, m::back, kind = Kind.LINE) }, center = true) {
    Spacer(Modifier.height(32.dp))
    Badge(Sym.devices, Tone.P, 128.dp, turns = true)
    Txt(Say.reaching(s.origin.host), style = MaterialTheme.typography.headlineMedium, align = TextAlign.Center)
    @Composable fun step(n: Int, w: W, icon: ImageVector) = Line(w, if (m.step == n) Say.moment else null, if (m.step > n) Sym.check else icon, if (m.step == n) Tone.T else Tone.S)
    Group({ step(0, Say.answers, Sym.wifi) }, { step(1, Say.certificate, Sym.shieldLock) }, { step(2, Say.isYours, Sym.home) })
    Wave(null)
}

@Composable
private fun Compare(m: Model, s: Screen.Compare) = Sheet(Say.compare, m::back, foot = {
    Big(Say.isSame, { m.same(s) }, icon = Sym.check)
    Big(Say.isOther, { m.back(); m.go(Screen.Different) }, kind = Kind.LINE)
}) {
    Txt(Say.compareB)
    CodeGrid(codeOf(s.print))
    Group({ Line(same(s.origin.host), Say.port(s.origin.port), Sym.dns) }, { Line(Say.ownMade, Say.ownMadeB, Sym.shieldLock) })
    Small(Say.compareWarn)
}

@Composable
private fun Different(m: Model) = Sheet(null, m::back, foot = { Big(Say.again, m::back) }, center = true) {
    Spacer(Modifier.height(48.dp))
    Badge(Sym.bad, Tone.T, 128.dp, Burst)
    Txt(Say.looked, style = MaterialTheme.typography.headlineLarge, align = TextAlign.Center)
    Txt(Say.lookedB, color = MaterialTheme.colorScheme.onSurfaceVariant, align = TextAlign.Center)
}

@Composable
private fun Refused(m: Model, s: Screen.Refused) = Sheet(null, m::back, foot = { Big(Say.changeLink, { m.back(); if (m.screen !is Screen.Connect) m.go(Screen.Connect) }) }, center = true) {
    Spacer(Modifier.height(40.dp))
    Badge(Sym.linkOff, Tone.S, 116.dp)
    Txt(s.title, style = MaterialTheme.typography.headlineMedium, align = TextAlign.Center)
    Txt(s.text, color = MaterialTheme.colorScheme.onSurfaceVariant, align = TextAlign.Center)
    Surface(Modifier.fillMaxWidth(), round(28.dp), MaterialTheme.colorScheme.surfaceContainerLow) { Text(s.link, Modifier.padding(20.dp, 18.dp), fontFamily = mono, maxLines = 2, overflow = TextOverflow.Ellipsis) }
}

@Composable
private fun OldView(m: Model, s: Screen.OldView) = Sheet(null, m::back, foot = { Big(Say.goOnAnyway, { m.oldIsFine(s.version) }) }, center = true) {
    Spacer(Modifier.height(40.dp))
    Badge(Sym.bad, Tone.T, 116.dp)
    Txt(Say.oldView(s.version), style = MaterialTheme.typography.headlineMedium, align = TextAlign.Center)
    Txt(Say.oldViewB, color = MaterialTheme.colorScheme.onSurfaceVariant, align = TextAlign.Center)
}

@Composable
private fun Changed(m: Model, s: Screen.Changed) = Sheet(null, m::back, foot = {
    Big(Say.stayAway, { m.go(Screen.Servers) })
    Big(Say.compareAgain, { m.back(); m.go(Screen.Compare(s.server.origin, s.print)) }, kind = Kind.LINE).takeIf { s.print.isNotEmpty() }
}) {
    Row(horizontalArrangement = Arrangement.spacedBy(16.dp), verticalAlignment = Alignment.CenterVertically) { Badge(Sym.bad, Tone.T, 84.dp, Burst); Txt(Say.changed(s.server.name), style = MaterialTheme.typography.headlineMedium) }
    Txt(Say.changedB)
    s.server.print?.let { Label(Say.codeWas); CodeGrid(codeOf(it)) }
    if (s.print.isNotEmpty()) { Label(Say.codeNow); CodeGrid(codeOf(s.print), bad = true) }
}

// ---------------------------------------------------------------- the page

@Composable
private fun PageScreen(m: Model, page: @Composable (Modifier) -> Unit, shown: Boolean) {
    val server = m.current
    Column(Modifier.fillMaxSize().safeDrawingPadding().imePadding().then(if (shown) Modifier else Modifier.clearAndSetSemantics { })) {
        if (server != null && (m.bar || m.reach != Reach.OPEN)) Row(Modifier.fillMaxWidth().height(52.dp).padding(start = 8.dp, end = 4.dp), verticalAlignment = Alignment.CenterVertically) {
            Row(Modifier.weight(1f).clip(round(22.dp)).clickable(role = Role.Button) { m.go(Screen.Servers) }.heightIn(min = 48.dp).padding(horizontal = 10.dp), Arrangement.spacedBy(8.dp), Alignment.CenterVertically) {
                Icon(if (m.reach == Reach.GONE) Sym.wifiOff else Sym.shieldLock, null, Modifier.size(20.dp))
                Text(server.name, Modifier.weight(1f, false), style = MaterialTheme.typography.titleMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Icon(Sym.expand, null, Modifier.size(18.dp))
            }
            Box(Modifier.size(48.dp).clip(round(24.dp)).clickable(role = Role.Button) { m.go(Screen.Now) }.semantics { contentDescription = "🐤" }, Alignment.Center) { Text("🐤", fontSize = 18.sp) }
            Tap(Sym.more, Say.menu, { m.menu = true })
        }
        Box(Modifier.weight(1f).fillMaxWidth()) {
            if (server != null) page(Modifier.fillMaxSize())
            if (shown && server != null && m.reach == Reach.GONE) Surface(Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) { Gone(m, server) }
            if (shown && m.reach == Reach.OPENING) Surface(Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
                Column(Modifier.fillMaxSize().padding(48.dp), Arrangement.spacedBy(28.dp, Alignment.CenterVertically), Alignment.CenterHorizontally) { Badge(Sym.home, Tone.P, 112.dp, turns = true); Wave(null, Modifier.widthIn(max = 260.dp).fillMaxWidth()) }
            }
        }
    }
}

@Composable
private fun Gone(m: Model, server: Server) {
    val here = remember(m.againIn == 0) { m.wifi() }
    Sheet(null, null, foot = {
        Big(Say.tryNow, m::tryNow, icon = Sym.refresh)
        Big(Say.servers, { m.go(Screen.Servers) }, kind = Kind.SOFT)
    }, center = true) {
        Badge(Sym.wifiOff, Tone.T, 116.dp, Puffy)
        Txt(Say.noAnswer(server.name), style = MaterialTheme.typography.headlineMedium, align = TextAlign.Center)
        // Without motion the count moves in steps of five, so nothing flickers.
        val left = if (moves) m.againIn else (m.againIn + 4) / 5 * 5
        Txt(if (m.againIn > 0) Say.againIn(left) else Say.trying, color = MaterialTheme.colorScheme.onSurfaceVariant, align = TextAlign.Center)
        val context = LocalContext.current
        fun wifi() { runCatching { context.startActivity(Intent(AndroidSettings.ACTION_WIFI_SETTINGS)) } }
        Group(
            if (here == null) ({ Line(Say.noWifi, Say.sameNet, Sym.wifi, onClick = ::wifi) }) else if (server.wifi.isNotEmpty() && here != server.wifi) ({ Line(Say.otherWifi, Say.sameNet, Sym.wifi, onClick = ::wifi) }) else null,
            { Line(Say.isOn, if (server.seen > 0) Say.lastSeen(whenWas(server.seen)) else Say.never, Sym.devices) },
            { Line(Say.newAddress, Say.changeLink, Sym.link, onClick = { m.link = server.origin.url; m.go(Screen.Connect) }) },
        )
    }
}

// ---------------------------------------------------------------- menus

private class Entry(val icon: ImageVector, val title: W, val end: W? = null, val press: () -> Unit)

/** A menu from below. Each one starts with the search bar. */
@Composable
private fun Menu(title: W?, entries: List<Entry>, close: () -> Unit) {
    var query by remember { mutableStateOf(Query()) }
    ModalBottomSheet(close, sheetState = rememberModalBottomSheetState(true), containerColor = MaterialTheme.colorScheme.surfaceContainer, shape = if (plain) androidx.compose.ui.graphics.RectangleShape else androidx.compose.foundation.shape.RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp), tonalElevation = 0.dp) {
        Column(Modifier.fillMaxWidth().imePadding().verticalScroll(rememberScrollState()).padding(bottom = 12.dp)) {
            val found = find(query, entries) { it.title.all + " " + it.end?.all.orEmpty() }
            Column(Modifier.padding(horizontal = 16.dp)) {
                if (title != null) Txt(title, Modifier.padding(8.dp, 0.dp, 8.dp, 12.dp), MaterialTheme.typography.titleMedium, lines = 2)
                Search(query, { query = it }, Say.searchMenu, found.valid, found.items.size, entries.size)
            }
            Spacer(Modifier.height(6.dp))
            for (e in found.items) Row(Modifier.fillMaxWidth().clickable(role = Role.Button) { close(); e.press() }.heightIn(min = 52.dp).padding(24.dp, 6.dp), Arrangement.spacedBy(16.dp), Alignment.CenterVertically) {
                Icon(e.icon, null, Modifier.size(24.dp))
                Txt(e.title, Modifier.weight(1f))
                if (e.end != null) Text(e.end.now(), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
    }
}

@Composable
private fun Menu(m: Model) {
    val context = LocalContext.current
    val c = m.current
    Menu(
        null,
        listOfNotNull(
            Entry(Sym.refresh, Say.reload) { m.tryNow() },
            Entry(Sym.dns, Say.servers, same("${m.servers.size}")) { m.go(Screen.Servers) },
            Entry(Sym.bell, Say.alerts, if (m.servers.any { it.alerts }) Say.on else Say.off) { m.go(Screen.Alerts) },
            Entry(Sym.lock, Say.lockNow) { if (m.settings.lock) m.lockNow() else m.go(Screen.LockSet) },
            Entry(Sym.palette, Say.look) { m.go(Screen.Look) },
            Entry(Sym.download, Say.saved, same("${m.app.files.list.size}")) { m.go(Screen.Files) },
            c?.let { Entry(Sym.openIn, Say.inBrowser) { runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(it.origin.url))) } } },
            c?.let { Entry(Sym.key, Say.signOut) { m.forgetSignIn() } },
            Entry(Sym.settings, Say.settings) { m.go(Screen.Settings) },
        ),
    ) { m.menu = false }
}

/** Press and hold on a link or a picture in the page. */
@Composable
private fun HeldMenu(m: Model, held: Model.Held) {
    val context = LocalContext.current
    val address = held.link ?: held.picture ?: return
    Menu(
        same(if (address.startsWith("data:")) "data:" else address.take(200)),
        listOfNotNull(
            held.link?.let { Entry(Sym.openIn, Say.openLink) { m.openFromPage(it) } },
            Entry(Sym.copy, Say.copyLink) { context.copy(address); m.say(Say.copied) }.takeIf { !address.startsWith("data:") },
            Entry(Sym.share, Say.shareLink) { runCatching { context.startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, address), null)) } }.takeIf { !address.startsWith("data:") },
            held.picture?.let { Entry(Sym.download, Say.savePicture) { m.savePicture(it) } },
        ),
    ) { m.held = null }
}

@Composable
private fun Leaving(m: Model, address: String) {
    val context = LocalContext.current
    ModalBottomSheet({ m.leaving = null }, sheetState = rememberModalBottomSheetState(true), containerColor = MaterialTheme.colorScheme.surfaceContainer) {
        Column(Modifier.padding(24.dp, 0.dp, 24.dp, 20.dp), Arrangement.spacedBy(14.dp)) {
            Txt(Say.awayAsk(Uri.parse(address).host ?: address.take(60)), style = MaterialTheme.typography.headlineSmall)
            Txt(Say.awayB)
            Text(address.take(400), fontFamily = mono, style = MaterialTheme.typography.bodyMedium)
            Big(Say.open, { m.leaving = null; runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(address)).addCategory(Intent.CATEGORY_BROWSABLE)) } }, icon = Sym.openIn)
            Big(Say.cancel, { m.leaving = null }, kind = Kind.SOFT)
        }
    }
}

// ---------------------------------------------------------------- web apps

@Composable
private fun Servers(m: Model) {
    var query by remember { mutableStateOf(Query()) }
    var picked by remember { mutableStateOf<Server?>(null) }
    var naming by remember { mutableStateOf<Server?>(null) }
    Sheet(Say.servers, m::back, foot = { Big(Say.addOne, { m.link = ""; m.linkProblem = null; m.go(Screen.Connect) }, icon = Sym.plus) }) {
        val found = find(query, m.servers) { it.name + " " + it.origin.url }
        Search(query, { query = it }, Say.search, found.valid, found.items.size, m.servers.size)
        Group(*found.items.map { s ->
            @Composable {
                val now = s.id == m.current?.id
                Line(same(s.name), W("${s.origin.url}\n${(if (now) Say.here else if (s.seen == 0L) Say.never else Say.lastOpen(whenWas(s.seen))).en}", "${s.origin.url}\n${(if (now) Say.here else if (s.seen == 0L) Say.never else Say.lastOpen(whenWas(s.seen))).yue}"), if (now) Sym.home else Sym.dns, if (now) Tone.P else Tone.S, { m.open(s) }, { picked = s }) { Tap(Sym.more, W("More for ${s.name}", "${s.name} 其他"), { picked = s }) }
            }
        }.toTypedArray())
    }
    picked?.let { s ->
        Menu(same(s.name), listOf(
            Entry(Sym.openIn, Say.open) { m.open(s) },
            Entry(Sym.edit, Say.rename) { naming = s },
            Entry(Sym.bell, Say.alertsOf(s.name), if (s.alerts) Say.on else Say.off) { m.alertsFor(s, !s.alerts) },
            Entry(Sym.trash, Say.remove(s.name)) { m.remove(s) },
        )) { picked = null }
    }
    naming?.let { s ->
        var text by remember(s.id) { mutableStateOf(s.name) }
        ModalBottomSheet({ naming = null }, sheetState = rememberModalBottomSheetState(true), containerColor = MaterialTheme.colorScheme.surfaceContainer) {
            Column(Modifier.imePadding().padding(24.dp, 0.dp, 24.dp, 20.dp), Arrangement.spacedBy(16.dp)) {
                Field(Say.name, text, { text = it.take(40) }, Sym.edit)
                Big(Say.save, { if (text.isNotBlank()) m.change(s.copy(name = text.trim())); naming = null })
            }
        }
    }
}

// ---------------------------------------------------------------- alerts

@Composable
private fun Alerts(m: Model) {
    val s = m.settings
    val context = LocalContext.current
    Sheet(Say.alerts, m::back, foot = { Big(Say.testAlert, { m.testAlert() }, kind = Kind.SOFT) }) {
        if (m.servers.any { it.alerts } && !m.app.notices.allowed()) Surface({ context.startActivity(Intent(AndroidSettings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(AndroidSettings.EXTRA_APP_PACKAGE, context.packageName)) }, shape = round(22.dp), color = MaterialTheme.colorScheme.tertiaryContainer) { Column(Modifier.fillMaxWidth().padding(20.dp)) { Txt(Say.alertsNeed, style = MaterialTheme.typography.titleMedium); Txt(Say.allow) } }
        Group(*m.servers.map { v -> @Composable { Toggle(Say.alertsOf(v.name), v.alerts, { m.alertsFor(v, it) }, AlertService.states[v.id]?.problem ?: Say.alertsClosed, Sym.bell, Tone.P) } }.toTypedArray())
        Label(Say.tellMe)
        Group(
            { Toggle(Say.tAsk, s.asks, { m.set(s.copy(asks = it)) }, Say.withSound) },
            { Toggle(Say.tDone, s.done, { m.set(s.copy(done = it)) }, Say.silent) },
            { Toggle(Say.tFailed, s.failed, { m.set(s.copy(failed = it)) }, Say.withSound) },
            { Toggle(Say.tDownload, s.downloads, { m.set(s.copy(downloads = it)) }, Say.silent) },
        )
        Group({ Toggle(Say.hideWords, s.hideWords, { m.set(s.copy(hideWords = it)) }, Say.hideWordsB, Sym.lock) })
        Small(Say.alertsHow)
    }
}

// ---------------------------------------------------------------- settings

private class Row1(val title: W, val sub: W, val icon: ImageVector, val to: () -> Unit, val tone: Tone = Tone.S)

@Composable
private fun SettingsHome(m: Model) {
    var query by remember { mutableStateOf(Query()) }
    val s = m.settings
    val rows = listOf(
        Row1(Say.servers, Say.remembered(m.servers.size), Sym.dns, { m.go(Screen.Servers) }),
        Row1(Say.alerts, m.servers.filter { it.alerts }.let { l -> if (l.isEmpty()) Say.off else Say.alertsOn(l.joinToString { it.name }) }, Sym.bell, { m.go(Screen.Alerts) }),
        Row1(Say.lock, if (s.lock) after(s.lockAfter) else Say.off, Sym.finger, { m.go(Screen.LockSet) }),
        Row1(Say.look, if (s.plain) Say.plain else when (s.colours) { Colours.PHONE -> Say.ofPhone; Colours.BLUE -> Say.blue; Colours.MARIGOLD -> Say.marigold }, Sym.palette, { m.go(Screen.Look) }),
        Row1(Say.language, when (s.lang) { Lang.EN -> same("English"); Lang.YUE -> same("廣東話"); Lang.BOTH -> Say.both }, Sym.translate, { m.go(Screen.Language) }),
        Row1(Say.saved, same("${m.app.files.list.size}"), Sym.download, { m.go(Screen.Files) }),
        Row1(same("🐤"), if (m.reach == Reach.OPEN && m.current != null) Say.connectedTo(m.current!!.name) else Say.notConnected, Sym.clock, { m.go(Screen.Now) }),
        Row1(Say.version, same(BuildConfig.VERSION_NAME), Sym.install, { m.go(Screen.Version) }),
        Row1(Say.forget, Say.forgetB, Sym.trash, { m.forgetting = true }, Tone.T),
    )
    Sheet(Say.settings, m::back) {
        // What each page holds is searched too, so "fingerprint" finds the lock.
        val deep = mapOf(Say.lock to listOf(Say.lockAsk, Say.lockAfter, Say.hide, Say.lockAskB), Say.look to listOf(Say.colours, Say.light, Say.motion, Say.plain, Say.pageColours), Say.alerts to listOf(Say.tAsk, Say.tDone, Say.tFailed, Say.tDownload, Say.hideWords))
        val found = find(query, rows) { r -> r.title.all + " " + r.sub.all + " " + deep[r.title].orEmpty().joinToString(" ") { it.all } }
        Search(query, { query = it }, Say.searchSettings, found.valid, found.items.size, rows.size)
        Group(*found.items.map { r -> @Composable { Line(r.title, r.sub, r.icon, r.tone, r.to) } }.toTypedArray())
    }
}

private fun after(s: Int) = when (s) { 0 -> Say.atOnce; 60 -> Say.m1; 300 -> Say.m5; 900 -> Say.m15; else -> Say.withPhone }

@Composable
private fun LockSet(m: Model) = Sheet(Say.lock, m::back) {
    val s = m.settings
    Group({ Toggle(Say.lockAsk, s.lock, { m.lockWanted(it) }, Say.lockAskB, Sym.finger, Tone.P) })
    Choice(Say.lockAfter, listOf(0, 60, 300, 900, -1).map { Option(it, after(it)) }, s.lockAfter, { m.set(s.copy(lockAfter = it)) }, Sym.clock)
    Group({ Toggle(Say.hide, s.hide, { m.set(s.copy(hide = it)) }, Say.hideB, Sym.eyeOff) })
    Surface(Modifier.fillMaxWidth(), round(22.dp), MaterialTheme.colorScheme.surfaceContainerLow) {
        Column(Modifier.padding(20.dp), Arrangement.spacedBy(10.dp)) {
            Txt(Say.keeps, style = MaterialTheme.typography.titleMedium)
            for ((a, b) in listOf(Say.yourPassword to Say.neverKept, Say.yourSession to Say.underKey, Say.certificates to Say.theOnes)) Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) { Small(a, Modifier.weight(1f)); Txt(b, Modifier.weight(1.3f), MaterialTheme.typography.titleSmall) }
        }
    }
}

@Composable
private fun Look(m: Model) = Sheet(Say.look, m::back) {
    val s = m.settings
    Label(Say.colours)
    Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        for ((v, w) in listOf(Colours.PHONE to Say.ofPhone, Colours.BLUE to Say.blue, Colours.MARIGOLD to Say.marigold)) {
            if (v == Colours.PHONE && android.os.Build.VERSION.SDK_INT < 31) continue
            val on = s.colours == v || (v == Colours.BLUE && s.colours == Colours.PHONE && android.os.Build.VERSION.SDK_INT < 31)
            val c = scheme(s.copy(colours = v, plain = false))
            Surface({ m.set(s.copy(colours = v)) }, Modifier.weight(1f).semantics { selected = on }, shape = round(22.dp), border = if (plain) BorderStroke(if (on) 2.dp else 1.dp, if (on) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outline) else null, color = if (on) MaterialTheme.colorScheme.secondaryContainer else MaterialTheme.colorScheme.surfaceContainerLow) {
                Column(Modifier.padding(6.dp, 14.dp), Arrangement.spacedBy(8.dp), Alignment.CenterHorizontally) {
                    Column(Modifier.size(56.dp).clip(androidx.compose.foundation.shape.CircleShape)) { Box(Modifier.weight(1f).fillMaxWidth().background(c.primary)); Row(Modifier.weight(1f)) { Box(Modifier.weight(1f).fillMaxHeight().background(c.tertiaryContainer)); Box(Modifier.weight(1f).fillMaxHeight().background(c.secondary)) } }
                    Text(w.now(), style = MaterialTheme.typography.titleSmall, maxLines = 1)
                }
            }
        }
    }
    Label(Say.light)
    Row(horizontalArrangement = Arrangement.spacedBy(3.dp)) {
        listOf(Triple(Light.PHONE, Say.ofPhone, Sym.devices), Triple(Light.LIGHT, Say.lightOn, Sym.light), Triple(Light.DARK, Say.darkOn, Sym.dark)).forEachIndexed { i, (v, w, icon) ->
            val on = s.light == v
            val shape = if (plain) round(3.dp) else if (on) androidx.compose.foundation.shape.RoundedCornerShape(24.dp) else androidx.compose.foundation.shape.RoundedCornerShape(if (i == 0) 24.dp else 8.dp, if (i == 2) 24.dp else 8.dp, if (i == 2) 24.dp else 8.dp, if (i == 0) 24.dp else 8.dp)
            Surface({ m.set(s.copy(light = v)) }, Modifier.weight(1f).semantics { selected = on }, shape = shape, border = if (plain) BorderStroke(if (on) 2.dp else 1.dp, if (on) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outline) else null, color = if (on) MaterialTheme.colorScheme.secondaryContainer else MaterialTheme.colorScheme.surfaceContainerHigh) { Row(Modifier.padding(8.dp, 14.dp), Arrangement.spacedBy(8.dp, Alignment.CenterHorizontally), Alignment.CenterVertically) { Icon(icon, null, Modifier.size(18.dp)); Text(w.now(), style = MaterialTheme.typography.labelLarge, maxLines = 1) } }
        }
    }
    Group(
        { Toggle(Say.motion, s.motion, { m.set(s.copy(motion = it)) }, Say.motionB) },
        { Toggle(Say.plain, s.plain, { m.set(s.copy(plain = it)) }, Say.plainB) },
        { Toggle(Say.pageColours, s.pageColours, { m.set(s.copy(pageColours = it)) }, Say.pageColoursB) },
    )
}

@Composable
private fun Language(m: Model) = Sheet(Say.language, m::back) {
    Choice(Say.wordsOn, listOf(Option(Lang.EN, same("English")), Option(Lang.YUE, same("廣東話"), same("Cantonese")), Option(Lang.BOTH, Say.both, same("廣東話, English"))), m.settings.lang, { m.set(m.settings.copy(lang = it)) }, Sym.translate)
    Surface(Modifier.fillMaxWidth(), round(22.dp), MaterialTheme.colorScheme.surfaceContainerLow) { Column(Modifier.padding(20.dp), Arrangement.spacedBy(10.dp)) { Txt(Say.compare, style = MaterialTheme.typography.titleLarge); Txt(Say.compareB) } }
}

@Composable
private fun Version(m: Model) {
    val context = LocalContext.current
    val have = BuildConfig.VERSION_NAME
    LaunchedEffect(Unit) { if (m.app.news == Update.State.Unknown) m.lookForNew() }
    val news = m.app.news
    val bad = news is Update.State.Ready && !news.sameKey
    Sheet(Say.version, m::back, foot = {
        when (news) {
            is Update.State.Here -> Big(Say.getIt, { m.loadNew(news.new) }, icon = Sym.download)
            is Update.State.Ready -> if (news.sameKey) Big(Say.installIt, { m.app.update.install(context, news.file) }, icon = Sym.install) else {
                Big(Say.keep(have), m::back)
                Big(Say.saveNew, { m.saveNew(news) }, kind = Kind.LINE, icon = Sym.download)
            }
            Update.State.Newest, Update.State.Unreadable, Update.State.Broken -> Big(Say.checkNow, m::lookForNew, kind = Kind.SOFT, icon = Sym.refresh)
            else -> Unit
        }
    }) {
        when (news) {
            Update.State.Unknown, Update.State.Looking -> { Txt(Say.checking); Wave(null) }
            Update.State.Newest -> Group({ Line(Say.newest, same(have), Sym.check, Tone.P) })
            Update.State.Unreadable -> Group({ Line(Say.noCheck, same(have), Sym.wifiOff, Tone.T) })
            Update.State.Broken -> Group({ Line(Say.broken, same(have), Sym.bad, Tone.T) })
            is Update.State.Here, is Update.State.Loading -> {
                val new = if (news is Update.State.Here) news.new else (news as Update.State.Loading).new
                Group({ Line(Say.isHere(new.shown), same(Formatter.formatShortFileSize(context, new.size)), Sym.rocket, Tone.P) })
                if (news is Update.State.Loading) Wave(news.part)
                Small(Say.youHave(have))
            }
            is Update.State.Ready -> if (bad) {
                Row(horizontalArrangement = Arrangement.spacedBy(16.dp), verticalAlignment = Alignment.CenterVertically) { Badge(Sym.key, Tone.T, 84.dp, Gem); Txt(Say.otherKey(news.new.shown), style = MaterialTheme.typography.headlineMedium) }
                Txt(Say.otherKeyB)
                Group({ Line(Say.copyLinks, Say.remembered(m.servers.size), Sym.link, onClick = { context.copy(m.servers.joinToString("\n") { "${it.name}: ${it.origin.url}" }); m.say(Say.copied) }) { Icon(Sym.copy, null, Modifier.size(22.dp)) } })
            } else {
                Group({ Line(Say.isHere(news.new.shown), same(Formatter.formatShortFileSize(context, news.new.size)), Sym.rocket, Tone.P) }, { Line(Say.complete, Say.completeB, Sym.check) }, { Line(Say.sameKey, Say.sameKeyB, Sym.key) })
            }
        }
        Group({ Toggle(Say.lookDaily, m.settings.lookForNew, { m.set(m.settings.copy(lookForNew = it)) }, Say.lookDailyB, Sym.clock) })
    }
}

// ---------------------------------------------------------------- files, and what goes on

@Composable
private fun FilesScreen(m: Model) = Sheet(Say.saved, m::back) {
    val context = LocalContext.current
    var query by remember { mutableStateOf(Query()) }
    val list = m.app.files.list
    if (list.isEmpty()) return@Sheet Txt(Say.noFiles, color = MaterialTheme.colorScheme.onSurfaceVariant)
    val found = find(query, list.toList()) { it.name }
    Search(query, { query = it }, Say.search, found.valid, found.items.size, list.size)
    for (f in found.items) if (f.running) Surface(Modifier.fillMaxWidth(), round(22.dp), MaterialTheme.colorScheme.surfaceContainerLow) {
        Column(Modifier.padding(16.dp), Arrangement.spacedBy(8.dp)) {
            Text(f.name, style = MaterialTheme.typography.titleMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Wave(if (f.size > 0) f.done.toFloat() / f.size else null)
            Row(verticalAlignment = Alignment.CenterVertically) { Small(same(Formatter.formatShortFileSize(context, f.done)), Modifier.weight(1f)); Big(Say.stop, { f.stop = true }, Modifier, Kind.SOFT, small = true) }
        }
    }
    Group(*found.items.filter { !it.running }.map { f -> @Composable { Line(same(f.name), if (f.failed) Say.notSaved(f.name) else same(Formatter.formatShortFileSize(context, f.done)), if (f.failed) Sym.bad else Sym.file, if (f.failed) Tone.T else Tone.S, if (f.failed) null else ({ m.app.files.open(context, f) })) } }.toTypedArray())
}

@Composable
private fun Now(m: Model) {
    val context = LocalContext.current
    var second by remember { mutableLongStateOf(System.currentTimeMillis()) }
    val every = if (moves) 1000L else 10_000L
    LaunchedEffect(every) { while (true) { delay(every); second = System.currentTimeMillis() } }
    val server = m.current
    val lang = m.settings.lang
    Sheet(same("🐤"), m::back, foot = {
        Big(Say.asText, {
            context.copy((listOf("${Say.version.one(lang)} ${BuildConfig.VERSION_NAME}, Android ${android.os.Build.VERSION.RELEASE}") + m.app.lately.map { "${clock(it.at)} ${it.what.one(lang)} ${it.more}" }).joinToString("\n"))
            m.say(Say.copied)
        }, kind = Kind.SOFT, icon = Sym.copy)
    }) {
        val lines = m.servers.filter { it.alerts }
        Group(
            if (server != null && m.reach == Reach.OPEN) ({ Line(Say.connectedTo(server.name), if (server.print != null) Say.asCompared else if (server.origin.secure) Say.vouched else Say.onPhone, Sym.shieldLock, Tone.P) { Dot(true) } })
            else ({ Line(Say.notConnected, server?.let { if (m.againIn > 0) Say.againIn(m.againIn) else Say.trying }, Sym.wifiOff, Tone.T) { Dot(false) } }),
            *lines.map { v ->
                @Composable {
                    val state = AlertService.states[v.id]
                    Line(W("${Say.listening.en}: ${v.name}", "${Say.listening.yue}：${v.name}"), state?.problem ?: state?.let { Say.alive(((second - it.at) / 1000).coerceAtLeast(0)) } ?: Say.trying, Sym.bell) { Dot(state != null && state.problem == null) }
                }
            }.toTypedArray(),
            *m.app.files.list.filter { it.running }.map { f -> @Composable { Line(Say.saving(f.name), same(Formatter.formatShortFileSize(context, f.done)), Sym.download) } }.toTypedArray(),
        )
        Label(Say.lately)
        if (m.app.lately.isEmpty()) Small(Say.calm) else Group(*m.app.lately.take(20).map { l -> @Composable { Line(l.what, same(listOf(clock(l.at), l.more).filter { it.isNotEmpty() }.joinToString(", "))) } }.toTypedArray())
    }
}

@Composable
private fun Forgetting(m: Model) = ModalBottomSheet({ m.forgetting = false }, sheetState = rememberModalBottomSheetState(true), containerColor = MaterialTheme.colorScheme.surfaceContainer) {
    Column(Modifier.padding(24.dp, 0.dp, 24.dp, 20.dp), Arrangement.spacedBy(16.dp)) {
        Row(horizontalArrangement = Arrangement.spacedBy(16.dp), verticalAlignment = Alignment.CenterVertically) { Badge(Sym.trash, Tone.T, 64.dp, Burst); Txt(Say.forgetAsk, style = MaterialTheme.typography.headlineSmall) }
        Txt(Say.forgetWhat(m.servers.size))
        Hold(Say.hold) { m.forgetAll() }
        Big(Say.keepIt, { m.forgetting = false }, kind = Kind.SOFT)
    }
}

/** A press that has to last, so no slip of the thumb does it. A screen reader's double tap counts, because it asks first by itself. */
@Composable
private fun Hold(w: W, done: () -> Unit) {
    val c = MaterialTheme.colorScheme
    val part = remember { Animatable(0f) }
    val run = rememberCoroutineScope()
    val name = w.now()
    Box(
        Modifier.fillMaxWidth().height(56.dp).clip(round(28.dp)).background(c.errorContainer)
            .semantics(mergeDescendants = true) { role = Role.Button; contentDescription = name; onClick { done(); true } }
            .pointerInput(Unit) {
                awaitEachGesture {
                    awaitFirstDown()
                    var held = false
                    val job = run.launch { launch { part.animateTo(1f, tween(1400)) }; delay(1400); held = true; done() }
                    waitForUpOrCancellation()
                    // The clock counts and not the picture of it: with animations switched off the bar is full at once.
                    if (!held) { job.cancel(); run.launch { part.animateTo(0f, tween(200)) } }
                }
            },
    ) {
        Box(Modifier.fillMaxHeight().fillMaxWidth(part.value).background(c.error.copy(alpha = .35f)))
        Row(Modifier.align(Alignment.Center)) { Text(name, color = c.onErrorContainer, style = MaterialTheme.typography.labelLarge) }
    }
}

// ---------------------------------------------------------------- the lock

@Composable
private fun LockScreen(m: Model) = Box(Modifier.fillMaxSize(), Alignment.Center) {
    if (!plain) Box(Modifier.size(560.dp).clip(Cookie).background(MaterialTheme.colorScheme.primaryContainer))
    Column(Modifier.safeDrawingPadding().padding(32.dp), Arrangement.spacedBy(18.dp), Alignment.CenterHorizontally) {
        Face(88.dp)
        val on = if (plain) Color.Unspecified else MaterialTheme.colorScheme.onPrimaryContainer
        Txt(Say.locked, style = MaterialTheme.typography.displaySmall, align = TextAlign.Center, color = on)
        Txt(Say.lockedB, align = TextAlign.Center, color = on)
        Spacer(Modifier.height(16.dp))
        if (plain) Big(Say.unlock, m::askUnlock) else {
            val name = Say.unlock.now()
            Surface(m::askUnlock, Modifier.size(104.dp).semantics { contentDescription = name; role = Role.Button }, shape = androidx.compose.foundation.shape.CircleShape, color = MaterialTheme.colorScheme.primary) { Box(contentAlignment = Alignment.Center) { Icon(Sym.finger, null, Modifier.size(56.dp)) } }
        }
    }
}
