package io.github.dingdingprojects.hfphone

import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.net.ConnectivityManager
import android.net.Network
import android.os.Build
import android.os.IBinder
import java.net.HttpURLConnection
import java.util.concurrent.ConcurrentHashMap
import kotlin.concurrent.thread

/**
 * Keeps one line open to every web app that may send alerts, straight over the network the phone is on.
 * No push company sits in between, which is why Android wants to see a quiet notice while this runs.
 */
class AlertService : Service() {
    private val lines = ConcurrentHashMap<String, Line>()
    private val app get() = application as PhoneApp

    private val network = object : ConnectivityManager.NetworkCallback() {
        override fun onAvailable(network: Network) = lines.values.forEach { it.nudge() }
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        getSystemService(ConnectivityManager::class.java).registerDefaultNetworkCallback(network)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val wanted = app.store.servers.filter { it.alerts }
        val note = app.notices.line(wanted.map { it to null }, app.store.settings.lang)
        if (Build.VERSION.SDK_INT >= 34) startForeground(Notices.NUMBER, note, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE) else startForeground(Notices.NUMBER, note)
        lines.values.filter { line -> wanted.none { it == line.server } }.forEach { it.end(); lines.remove(it.server.id) }
        wanted.forEach { server -> lines.getOrPut(server.id) { Line(server).also { it.begin() } }.nudge() }
        if (wanted.isEmpty()) {
            stopForeground(STOP_FOREGROUND_REMOVE)
            stopSelf()
        }
        return START_STICKY
    }

    override fun onDestroy() {
        getSystemService(ConnectivityManager::class.java).unregisterNetworkCallback(network)
        lines.values.forEach { it.end() }
        lines.clear()
        states.clear()
        super.onDestroy()
    }

    private fun show() = app.notices.update(app.notices.line(lines.values.map { it.server to states[it.server.id]?.problem?.one(app.store.settings.lang) }, app.store.settings.lang))

    private inner class Line(val server: Server) {
        @Volatile private var ended = false
        @Volatile private var open: HttpURLConnection? = null
        private val lock = Object()

        fun begin() = thread(name = "alerts-${server.id}", isDaemon = true) { run() }
        fun end() {
            ended = true
            nudge()
            val c = open
            thread { runCatching { c?.disconnect() } }
        }
        fun nudge() = synchronized(lock) { lock.notifyAll() }

        private fun state(problem: W?) {
            val before = states[server.id]
            states[server.id] = State(System.currentTimeMillis(), problem)
            if (before == null || before.problem != problem) {
                show()
                if (problem != null) app.note(problem, server.name)
            }
        }

        private fun run() {
            var wait = 2_000L
            while (!ended) {
                val next = try {
                    val answer = listen { wait = 2_000L }
                    if (answer == 401 || answer == 403) { state(Say.signedOut); 300_000L } else if (answer == 429 || answer == 503) { state(Say.lost); 60_000L } else if (answer == 404) { state(Say.alertsOld); 600_000L } else wait
                } catch (e: Exception) {
                    if (ended) break
                    state(if (otherCertificate(e) != null) Say.changed(server.name) else Say.lost)
                    if (otherCertificate(e) != null) 600_000L else wait
                }
                if (ended) break
                synchronized(lock) { runCatching { lock.wait(next) } }
                wait = (wait * 2).coerceAtMost(120_000L)
            }
            states.remove(server.id)
        }

        private fun listen(good: () -> Unit): Int {
            val key = app.session.alertKey(server.id) ?: return 401
            val c = open(server, "/api/alerts", wait = 15_000)
            c.setRequestProperty("Authorization", "Bearer $key")
            open = c
            c.setRequestProperty("Accept", "text/event-stream")
            app.store.lastAlert(server.id)?.let { c.setRequestProperty("Last-Event-ID", it) }
            // The web app writes a line every 25 seconds; three missed ones mean that the line is dead.
            c.readTimeout = 80_000
            try {
                val answer = c.responseCode
                if (answer != 200 || c.contentType?.startsWith("text/event-stream") != true) return if (answer == 200) 404 else answer
                good()
                state(null)
                c.inputStream.bufferedReader().use { reader ->
                    readStream(reader, { states[server.id] = State(System.currentTimeMillis(), null) }) { event ->
                        event.id?.let { app.store.lastAlert(server.id, it) }
                        when (event.kind) {
                            "alert" -> readAlert(event.data)?.let(::tell)
                            "gone" -> runCatching { org.json.JSONObject(event.data).getString("id") }.getOrNull()?.let { app.unanswered.remove("${server.id} $it"); app.notices.gone(server, it) }
                        }
                    }
                }
                return 200
            } finally {
                open = null
                c.disconnect()
            }
        }

        private fun tell(alert: Alert) {
            app.note(Say.nWaits.takeIf { alert.kind == AlertKind.ASK } ?: Say.alerts, alert.title.ifEmpty { alert.tool })
            // Whoever is looking at the page sees it there already.
            if (app.watching != server.id) app.notices.tell(server, alert, app.store.settings) else if (alert.kind == AlertKind.ASK) app.unanswered["${server.id} ${alert.id}"] = server to alert
        }
    }

    data class State(val at: Long, val problem: W?)

    companion object {
        val states = ConcurrentHashMap<String, State>()

        /** Starts, changes or ends the service so that it fits what is remembered. */
        fun fit(context: Context) {
            val app = context.applicationContext as PhoneApp
            val intent = Intent(context, AlertService::class.java)
            if (app.store.servers.any { it.alerts }) runCatching { context.startForegroundService(intent) } else context.stopService(intent)
        }
    }
}

/** After the phone starts again, or after an update of this app, the alerts carry on. */
class AfterStart : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action == Intent.ACTION_BOOT_COMPLETED || intent.action == Intent.ACTION_MY_PACKAGE_REPLACED) AlertService.fit(context)
    }
}
