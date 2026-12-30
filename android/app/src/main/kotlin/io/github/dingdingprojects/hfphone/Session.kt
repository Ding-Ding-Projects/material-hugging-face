package io.github.dingdingprojects.hfphone

import android.os.Handler
import android.os.Looper
import android.webkit.CookieManager

/**
 * Hands the page its sign-in while the app is on the screen and takes it away again when it is not.
 * What outlives the app goes into the vault; what the web app meant for one visit is only held in memory.
 */
class Session(private val vault: Vault) {
    private val visits = HashMap<String, String>()
    @Volatile private var live: Server? = null
    private val main = Handler(Looper.getMainLooper())

    // Giving and taking wait for one another, so leaving and coming back at once never mixes them up. Main thread only.
    private val line = ArrayDeque<(() -> Unit) -> Unit>()
    private fun queue(step: (next: () -> Unit) -> Unit) {
        line.addLast(step)
        if (line.size == 1) step(::next)
    }
    private fun next() {
        line.removeFirst()
        line.firstOrNull()?.invoke(::next)
    }

    /** For files that are fetched beside the page. */
    fun of(server: Server): String? {
        if (live?.id == server.id) CookieManager.getInstance().getCookie(server.origin.url)?.let { return it }
        return listOfNotNull(vault.get(server.id), synchronized(visits) { visits[server.id] }).joinToString("; ").ifEmpty { null }
    }

    fun give(server: Server, then: () -> Unit) = queue { next ->
        val jar = CookieManager.getInstance()
        jar.setAcceptCookie(true)
        val tail = "; Path=/; SameSite=Strict; HttpOnly" + if (server.origin.secure) "; Secure" else ""
        jar.removeAllCookies {
            vault.get(server.id)?.split("; ")?.forEach { jar.setCookie(server.origin.url, "$it$tail; Max-Age=2592000") }
            synchronized(visits) { visits[server.id] }?.split("; ")?.forEach { jar.setCookie(server.origin.url, it + tail) }
            live = server
            main.post { then(); next() }
        }
    }

    fun take(then: () -> Unit = {}) = queue { next ->
        val server = live
        if (server == null) {
            then()
            next()
            return@queue
        }
        val jar = CookieManager.getInstance()
        val all = jar.getCookie(server.origin.url).orEmpty()
        jar.removeSessionCookies {
            val lasting = jar.getCookie(server.origin.url).orEmpty()
            val kept = lasting.split("; ").toSet()
            vault.put(server.id, lasting)
            synchronized(visits) {
                val rest = all.split("; ").filter { it.isNotEmpty() && it !in kept }.joinToString("; ")
                if (rest.isEmpty()) visits.remove(server.id) else visits[server.id] = rest
            }
            live = null
            jar.removeAllCookies { jar.flush(); main.post { then(); next() } }
        }
    }

    /** The key that reads alerts and does nothing else, as the page handed it over. */
    fun alertKey(id: String): String? = vault.get("alerts-$id")
    fun alertKey(id: String, key: String) = vault.put("alerts-$id", key)

    fun forget(id: String) {
        vault.put(id, null)
        vault.put("alerts-$id", null)
        synchronized(visits) { visits.remove(id) }
        if (live?.id == id) CookieManager.getInstance().removeAllCookies(null)
    }

    fun forgetAll() {
        vault.clear()
        synchronized(visits) { visits.clear() }
        CookieManager.getInstance().run { removeAllCookies(null); flush() }
    }
}
