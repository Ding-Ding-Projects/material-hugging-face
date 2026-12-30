package io.github.dingdingprojects.hfphone

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

/** One remembered web app. `print` is the SHA-256 of the public key whose code the person compared; null when the public web vouches for it. */
data class Server(
    val id: String,
    val name: String,
    val origin: Origin,
    val print: String?,
    val alerts: Boolean = false,
    val seen: Long = 0,
    val wifi: String = "",
)

enum class Lang { EN, YUE, BOTH }
enum class Colours { PHONE, BLUE, MARIGOLD }
enum class Light { PHONE, LIGHT, DARK }

data class Settings(
    val lang: Lang = Lang.EN,
    val colours: Colours = Colours.PHONE,
    val light: Light = Light.PHONE,
    val motion: Boolean = true,
    val plain: Boolean = false,
    val pageColours: Boolean = true,
    val lock: Boolean = false,
    /** Seconds away from the app before it locks; -1 locks with the phone. */
    val lockAfter: Int = 60,
    val hide: Boolean = false,
    val asks: Boolean = true,
    val done: Boolean = true,
    val failed: Boolean = true,
    val downloads: Boolean = false,
    val hideWords: Boolean = true,
    val lookForNew: Boolean = true,
)

class Store(context: Context) {
    private val file = context.getSharedPreferences("phone", Context.MODE_PRIVATE)

    var servers: List<Server>
        get() = runCatching {
            val list = JSONArray(file.getString("servers", "[]"))
            (0 until list.length()).mapNotNull { i ->
                val o = list.getJSONObject(i)
                val origin = (readLink(o.getString("url")) as? Read.Good)?.origin ?: return@mapNotNull null
                Server(o.getString("id"), o.getString("name"), origin, o.optString("print").ifEmpty { null }, o.optBoolean("alerts"), o.optLong("seen"), o.optString("wifi"))
            }
        }.getOrDefault(emptyList())
        set(value) {
            val list = JSONArray()
            for (s in value) list.put(JSONObject().put("id", s.id).put("name", s.name).put("url", s.origin.url).put("print", s.print ?: "").put("alerts", s.alerts).put("seen", s.seen).put("wifi", s.wifi))
            file.edit().putString("servers", list.toString()).apply()
        }

    var current: String?
        get() = file.getString("current", null)
        set(value) = file.edit().putString("current", value).apply()

    var settings: Settings
        get() {
            val o = runCatching { JSONObject(file.getString("settings", "{}")!!) }.getOrDefault(JSONObject())
            val d = Settings()
            return Settings(
                lang = pick(o, "lang", d.lang), colours = pick(o, "colours", d.colours), light = pick(o, "light", d.light),
                motion = o.optBoolean("motion", d.motion), plain = o.optBoolean("plain", d.plain), pageColours = o.optBoolean("pageColours", d.pageColours),
                lock = o.optBoolean("lock", d.lock), lockAfter = o.optInt("lockAfter", d.lockAfter), hide = o.optBoolean("hide", d.hide),
                asks = o.optBoolean("asks", d.asks), done = o.optBoolean("done", d.done), failed = o.optBoolean("failed", d.failed),
                downloads = o.optBoolean("downloads", d.downloads), hideWords = o.optBoolean("hideWords", d.hideWords), lookForNew = o.optBoolean("lookForNew", d.lookForNew),
            )
        }
        set(s) {
            val o = JSONObject()
                .put("lang", s.lang.name).put("colours", s.colours.name).put("light", s.light.name).put("motion", s.motion).put("plain", s.plain)
                .put("pageColours", s.pageColours).put("lock", s.lock).put("lockAfter", s.lockAfter).put("hide", s.hide).put("asks", s.asks)
                .put("done", s.done).put("failed", s.failed).put("downloads", s.downloads).put("hideWords", s.hideWords).put("lookForNew", s.lookForNew)
            file.edit().putString("settings", o.toString()).apply()
        }

    /** The last alert each web app sent, so that nothing is told twice and nothing is missed. */
    fun lastAlert(id: String): String? = file.getString("last-$id", null)
    fun lastAlert(id: String, value: String) = file.edit().putString("last-$id", value).apply()

    var checked: Long
        get() = file.getLong("checked", 0)
        set(value) = file.edit().putLong("checked", value).apply()

    var oldView: Int
        get() = file.getInt("old-view", 0)
        set(value) = file.edit().putInt("old-view", value).apply()

    fun clear() = file.edit().clear().commit()

    private inline fun <reified T : Enum<T>> pick(o: JSONObject, key: String, or: T): T = enumValues<T>().firstOrNull { it.name == o.optString(key) } ?: or
}
