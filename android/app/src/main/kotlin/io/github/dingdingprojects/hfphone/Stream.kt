package io.github.dingdingprojects.hfphone

import java.io.BufferedReader
import org.json.JSONObject

data class Event(val kind: String, val id: String?, val data: String)

/** Reads an event stream line by line until it ends. Lines that only show that the other side is alive go to `alive`. */
fun readStream(reader: BufferedReader, alive: () -> Unit, take: (Event) -> Unit) {
    var kind = "message"
    var id: String? = null
    val data = StringBuilder()
    while (true) {
        val line = reader.readLine() ?: return
        alive()
        when {
            line.isEmpty() -> {
                if (data.isNotEmpty()) take(Event(kind, id, data.toString().removeSuffix("\n")))
                kind = "message"
                data.clear()
            }
            line.startsWith(":") -> Unit
            else -> {
                val value = line.substringAfter(':', "").removePrefix(" ")
                when (line.substringBefore(':')) {
                    "event" -> kind = value
                    "id" -> id = value.takeIf { it.length <= 64 }
                    "data" -> if (data.length < 64_000) data.append(value).append('\n')
                }
            }
        }
    }
}

enum class AlertKind { ASK, DONE, FAILED, DOWNLOAD }

/** What a web app tells the phone. Every word in it is shown as text and never run. */
data class Alert(val id: String, val at: Long, val kind: AlertKind, val computer: String, val tool: String, val title: String, val text: String, val to: String?)

fun readAlert(data: String): Alert? = runCatching {
    val o = JSONObject(data)
    val kind = AlertKind.entries.firstOrNull { it.name.equals(o.getString("kind"), true) } ?: return null
    fun word(key: String, most: Int) = o.optString(key).filter { it == '\n' || !it.isISOControl() }.take(most).trim()
    Alert(word("id", 100).ifEmpty { return null }, o.optLong("at"), kind, word("computer", 80), word("tool", 40), word("title", 160), word("text", 600), placeInside(o.optString("to")))
}.getOrNull()
