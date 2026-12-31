package io.github.dingdingprojects.hfphone

import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import java.util.UUID
import kotlin.concurrent.thread

sealed interface Screen {
    data object Connect : Screen
    data object Where : Screen
    data class Looking(val origin: Origin) : Screen
    data class Compare(val origin: Origin, val print: String) : Screen
    data object Different : Screen
    data class Refused(val title: W, val text: W, val link: String) : Screen
    data class OldView(val version: Int) : Screen
    data object Page : Screen
    data object Servers : Screen
    data class Changed(val server: Server, val print: String) : Screen
    data object Alerts : Screen
    data object Settings : Screen
    data object LockSet : Screen
    data object Look : Screen
    data object Language : Screen
    data object Version : Screen
    data object Files : Screen
    data object Now : Screen
}

enum class Reach { OPENING, OPEN, GONE }

/** What is on the screen and what the presses do. Everything here runs on the main thread. */
class Model(val app: PhoneApp, private val page: PageDoor) {
    /** The part that owns the web view. */
    interface PageDoor {
        fun load(server: Server, place: String?)
        fun reload()
        fun blank()
        fun forget()
        fun lookChanged()
        fun open(address: String)
        fun askUnlock()
        fun askAlerts()
        fun lockChanged()
    }

    private val main = Handler(Looper.getMainLooper())
    var settings by mutableStateOf(app.store.settings); private set
    var servers by mutableStateOf(app.store.servers); private set
    var current by mutableStateOf(app.store.current?.let { id -> app.store.servers.firstOrNull { it.id == id } } ?: app.store.servers.firstOrNull()); private set
    var stack by mutableStateOf<List<Screen>>(if (app.store.servers.isEmpty()) listOf(Screen.Connect) else listOf(Screen.Page)); private set
    val screen get() = stack.last()
    var link by mutableStateOf("")
    var linkProblem by mutableStateOf<W?>(null)
    var step by mutableStateOf(0); private set
    var reach by mutableStateOf(Reach.OPENING); private set
    var againIn by mutableStateOf(0); private set
    var menu by mutableStateOf(false)
    var forgetting by mutableStateOf(false)
    var bar by mutableStateOf(true)
    var pageDark by mutableStateOf<Boolean?>(null)
    var held by mutableStateOf<Held?>(null)
    var leaving by mutableStateOf<String?>(null)
    var toast by mutableStateOf<W?>(null)
    var locked by mutableStateOf(app.store.settings.lock); private set
    private var leftAt = 0L
    private var turn = 0
    private var place: String? = null

    data class Held(val link: String?, val picture: String?)

    fun go(to: Screen) { menu = false; stack = if (to == Screen.Page) listOf(Screen.Page) else stack.filter { it != to } + to }
    private fun swap(to: Screen) { stack = stack.dropLast(1) + to }
    val canBack get() = menu || forgetting || held != null || leaving != null || stack.size > 1 || (screen != Screen.Page && current != null)
    fun back() {
        when {
            menu -> menu = false
            forgetting -> forgetting = false
            held != null -> held = null
            leaving != null -> leaving = null
            stack.size > 1 -> { if (screen is Screen.Looking) turn++; stack = stack.dropLast(1) }
            current != null -> stack = listOf(Screen.Page)
        }
    }

    fun set(change: Settings) {
        val before = settings
        settings = change
        app.store.settings = change
        if (before.lang != change.lang) app.notices.channels(change.lang)
        if (before.hide != change.hide) page.lockChanged()
        page.lookChanged()
    }

    // ---- remembering web apps

    private fun keep(list: List<Server>) {
        servers = list
        app.store.servers = list
        current = current?.let { c -> list.firstOrNull { it.id == c.id } }
        AlertService.fit(app)
    }
    fun change(server: Server) = keep(servers.map { if (it.id == server.id) server else it })
    fun remove(server: Server) {
        app.session.forget(server.id)
        if (current?.id == server.id) { page.forget(); current = null }
        keep(servers.filter { it.id != server.id })
        if (servers.isEmpty()) stack = listOf(Screen.Connect)
    }
    fun forgetSignIn() { current?.let { app.session.forget(it.id); page.forget(); open(it) } }
    fun forgetAll() {
        forgetting = false
        page.forget()
        app.session.forgetAll()
        app.store.clear()
        app.notices.clear()
        app.lately.clear()
        servers = emptyList()
        current = null
        settings = Settings()
        link = ""
        stack = listOf(Screen.Connect)
        AlertService.fit(app)
        page.lockChanged()
        page.lookChanged()
    }

    // ---- connecting

    fun connect() {
        linkProblem = null
        when (val read = readLink(link)) {
            is Read.Good -> look(read.origin)
            is Read.Open -> go(Screen.Refused(Say.notSafe, Say.notSafeB, read.text))
            Read.NotALink, Read.Nothing -> linkProblem = Say.notLink
        }
    }

    private fun look(origin: Origin) {
        val mine = ++turn
        step = 0
        go(Screen.Looking(origin))
        thread {
            val seen = lookAt(origin)
            main.post {
                if (mine != turn) return@post
                when (seen) {
                    is Seen.OwnMade -> {
                        val known = servers.firstOrNull { it.origin == origin }
                        step = 2
                        when {
                            known == null || known.print == null -> swap(Screen.Compare(origin, seen.print))
                            known.print == seen.print -> { stack = listOf(Screen.Page); open(known) }
                            else -> swap(Screen.Changed(known, seen.print))
                        }
                    }
                    is Seen.Silent -> { stack = stack.dropLast(1); linkProblem = Say.noAnswer(origin.host); app.note(Say.noAnswer(origin.host), seen.why) }
                    Seen.Vouched, Seen.NoneNeeded -> { step = 2; ask(origin, null, mine) }
                }
            }
        }
    }

    /** The person says that both codes are the same. Only now is anything sent to that address. */
    fun same(compare: Screen.Compare) {
        val mine = ++turn
        step = 2
        swap(Screen.Looking(compare.origin))
        ask(compare.origin, compare.print, mine)
    }

    private fun ask(origin: Origin, print: String?, mine: Int) {
        val old = servers.firstOrNull { it.origin == origin }
        val server = old?.copy(print = print) ?: Server(UUID.randomUUID().toString(), origin.host, origin, print)
        thread {
            val hello = hello(server)
            main.post {
                if (mine != turn) return@post
                when (hello) {
                    Hello.Ours -> {
                        keep(if (old == null) servers + server else servers.map { if (it.id == server.id) server else it })
                        // A new certificate may mean a new web app: its old sign-in is worth nothing there and must not go to it.
                        if (old != null && old.print != print) app.session.forget(server.id)
                        link = ""
                        stack = listOf(Screen.Page)
                        open(server)
                    }
                    Hello.Closed -> swap(Screen.Refused(Say.notReady, Say.notReadyB, origin.url))
                    Hello.SomethingElse -> swap(Screen.Refused(Say.notOurs, Say.notOursB, origin.url))
                    is Hello.Changed -> swap(Screen.Compare(origin, hello.print))
                    is Hello.Silent -> { stack = stack.dropLast(1); linkProblem = Say.noAnswer(origin.host) }
                }
            }
        }
    }

    // ---- the page

    fun open(server: Server, at: String? = null) {
        current = server
        app.store.current = server.id
        place = at
        if (screen != Screen.Page) stack = listOf(Screen.Page)
        menu = false
        page.blank()
        tryNow()
        app.oldView?.let { go(Screen.OldView(it)) }
    }

    /** The person goes on with an old part for web pages, and is not asked again until it changes. */
    fun oldIsFine(version: Int) { app.store.oldView = version; back() }

    private var tries = 0
    // Nobody is looking: neither the page nor another try is worth the power until the app is back.
    private var rested = false
    fun tryNow() { tries = 0; attempt() }

    private fun attempt() {
        val server = current ?: return
        val mine = ++turn
        if (reach != Reach.GONE) reach = Reach.OPENING
        againIn = 0
        thread {
            val hello = hello(server)
            main.post {
                if (mine != turn) return@post
                if (leftAt > 0) { rested = true; return@post }
                when (hello) {
                    Hello.Ours -> {
                        reach = Reach.OPEN
                        change(server.copy(seen = System.currentTimeMillis(), wifi = wifi() ?: server.wifi, alerts = servers.firstOrNull { it.id == server.id }?.alerts ?: false))
                        page.load(current!!, place)
                        place = null
                    }
                    is Hello.Changed -> { reach = Reach.GONE; page.blank(); go(Screen.Changed(server, hello.print)); app.note(Say.changed(server.name), "") }
                    Hello.Closed -> gone(server, mine, Say.notReady.en)
                    Hello.SomethingElse -> gone(server, mine, "not a web app of ours")
                    is Hello.Silent -> gone(server, mine, hello.why)
                }
            }
        }
    }

    private fun gone(server: Server, mine: Int, why: String) {
        if (reach != Reach.GONE) app.note(Say.noAnswer(server.name), why)
        reach = Reach.GONE
        tries++
        againIn = intArrayOf(5, 10, 20, 30, 60)[minOf(tries, 5) - 1]
        fun tick() {
            main.postDelayed({
                if (mine != turn || reach != Reach.GONE) return@postDelayed
                if (leftAt > 0) { rested = true; return@postDelayed }
                if (againIn <= 1) { againIn = 0; attempt() } else { againIn--; tick() }
            }, 1000)
        }
        tick()
    }

    /** The page itself could not be loaded, or lost its connection for good. */
    fun lost(why: String) { current?.let { gone(it, ++turn, why) } }

    /** The web view met another certificate than the compared one. */
    fun otherCertificate(print: String) {
        turn++
        page.blank()
        reach = Reach.GONE
        current?.let { go(Screen.Changed(it, print)); app.note(Say.changed(it.name), "") }
    }

    fun wifi(): String? = runCatching {
        val c = app.getSystemService(ConnectivityManager::class.java)
        // The name of a network needs the location permission, which this app does not want. Android's own number tells networks apart.
        c.activeNetwork?.takeIf { c.getNetworkCapabilities(it)?.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) == true }?.let { net ->
            c.getLinkProperties(net)?.routes?.firstOrNull { it.isDefaultRoute && it.gateway != null }?.gateway?.hostAddress
        }
    }.getOrNull()

    // ---- the lock

    fun lockNow() { menu = false; if (settings.lock) { locked = true; page.askUnlock() } }
    fun unlocked() { locked = false; leftAt = 0 }
    fun leave() { leftAt = SystemClock.elapsedRealtime() }
    fun arrive(context: Context) {
        if (settings.lock && !locked && leftAt > 0) {
            val away = SystemClock.elapsedRealtime() - leftAt
            locked = when (settings.lockAfter) {
                -1 -> phoneSlept
                else -> away >= settings.lockAfter * 1000L
            }
        }
        phoneSlept = false
        leftAt = 0
        if (rested) { rested = false; tryNow() }
    }
    var phoneSlept = false

    fun askUnlock() = page.askUnlock()

    /** Switching the lock on or off asks for the finger too, so nobody else can do it. */
    fun lockWanted(on: Boolean) { wantLock = on; page.askUnlock() }
    private var wantLock: Boolean? = null
    fun proved() {
        wantLock?.let { set(settings.copy(lock = it)) }
        wantLock = null
        unlocked()
    }
    fun notProved() { wantLock = null }

    // ---- alerts, links and files

    fun alertsFor(server: Server, on: Boolean) {
        change(server.copy(alerts = on))
        if (on && !app.notices.allowed()) page.askAlerts()
    }
    /** The page hands over the key for alerts each time it starts; the newest one counts. */
    fun alertKey(key: String) {
        val server = current ?: return
        if (reach != Reach.OPEN || app.session.alertKey(server.id) == key) return
        app.session.alertKey(server.id, key)
        AlertService.fit(app)
    }
    fun testAlert() {
        if (!app.notices.allowed()) return page.askAlerts()
        val server = current ?: servers.firstOrNull() ?: return
        app.notices.tell(server, Alert("test", System.currentTimeMillis(), AlertKind.ASK, "", "Codex", Say.testText.one(settings.lang), "", null), settings.copy(asks = true))
    }
    fun openFromPage(address: String) { if (current?.origin?.holds(address) == true) page.open(address) else leaving = address }
    fun savePicture(address: String) {
        val server = current ?: return
        if (address.startsWith("data:image/")) {
            val type = address.substringAfter("data:").substringBefore(';')
            thread { app.files.save("picture." + type.substringAfter('/').substringBefore('+').take(5), type, -1) { android.util.Base64.decode(address.substringAfter("base64,", ""), android.util.Base64.DEFAULT).inputStream() } }
        } else if (server.origin.holds(address)) {
            val uri = android.net.Uri.parse(address)
            app.files.fetch(server, (uri.encodedPath ?: "/") + (uri.encodedQuery?.let { "?$it" } ?: ""), uri.lastPathSegment ?: "picture", "", -1)
        }
        go(Screen.Files)
    }
    fun saveNew(ready: Update.State.Ready) {
        go(Screen.Files)
        thread { app.files.save(ready.new.name, "application/vnd.android.package-archive", ready.file.length()) { ready.file.inputStream() } }
    }

    fun say(what: W) { toast = what; main.postDelayed({ if (toast == what) toast = null }, 2500) }

    // ---- new versions

    fun lookForNew() {
        if (app.news is Update.State.Looking || app.news is Update.State.Loading) return
        app.news = Update.State.Looking
        thread { val s = app.update.look(); main.post { app.news = s; if (s is Update.State.Here) app.note(Say.isHere(s.new.shown), "") } }
    }
    fun loadNew(new: Update.New) {
        app.news = Update.State.Loading(new, 0f)
        thread {
            var told = 0
            val s = app.update.load(new) { part -> val p = (part * 50).toInt(); if (p != told) { told = p; main.post { if (app.news is Update.State.Loading) app.news = Update.State.Loading(new, part) } } }
            main.post { app.news = s }
        }
    }
}
