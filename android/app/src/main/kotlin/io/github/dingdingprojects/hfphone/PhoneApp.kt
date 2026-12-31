package io.github.dingdingprojects.hfphone

import android.app.Application
import android.os.Handler
import android.os.Looper
import android.webkit.WebView
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import java.util.concurrent.ConcurrentHashMap

/** What the whole app shares: what is remembered, the sign-ins, the notices, and what happened lately. */
class PhoneApp : Application() {
    class Line(val at: Long, val what: W, val more: String)

    lateinit var store: Store
    lateinit var vault: Vault
    lateinit var session: Session
    lateinit var notices: Notices
    lateinit var files: Files
    lateinit var update: Update
    private val main = Handler(Looper.getMainLooper())

    val lately = mutableStateListOf<Line>()
    var news by mutableStateOf<Update.State>(Update.State.Unknown)

    /** The web app whose page is on the screen this very moment. */
    @Volatile var watching: String? = null

    /** Questions that came while their page was on the screen. When the person leaves without an answer, they become notices. */
    val unanswered = ConcurrentHashMap<String, Pair<Server, Alert>>()
    fun leftThePage() {
        watching = null
        for (id in unanswered.keys) unanswered.remove(id)?.let { (server, alert) -> if (store.servers.any { it.id == server.id && it.alerts }) notices.tell(server, alert, store.settings) }
    }

    /** The version of the phone's part for web pages when it is too old for the page (its plain look loses every border before version 123, of 2024), and nobody said yet that it is fine. */
    val oldView: Int? get() = runCatching { WebView.getCurrentWebViewPackage()?.versionName?.substringBefore('.')?.toInt() }.getOrNull()?.takeIf { it < 123 && it != store.oldView }

    override fun onCreate() {
        super.onCreate()
        store = Store(this)
        vault = Vault(this)
        session = Session(vault)
        notices = Notices(this).also { it.channels(store.settings.lang) }
        files = Files(this)
        update = Update(this)
    }

    fun onMain(what: () -> Unit) { if (Looper.myLooper() == main.looper) what() else main.post(what) }
    fun note(what: W, more: String) = onMain {
        lately.add(0, Line(System.currentTimeMillis(), what, more.take(200)))
        while (lately.size > 40) lately.removeAt(lately.size - 1)
    }
}
