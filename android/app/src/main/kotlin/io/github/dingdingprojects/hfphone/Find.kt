package io.github.dingdingprojects.hfphone

/** What a search bar holds. */
data class Query(val text: String = "", val regex: Boolean = false)

class Found<T>(val items: List<T>, val valid: Boolean)

/** Plain words: each must be in it, in any order. A pattern: as it stands. A pattern that is not finished yet hides nothing. */
fun <T> find(query: Query, items: List<T>, words: (T) -> String): Found<T> {
    val q = query.text.trim()
    if (q.isEmpty()) return Found(items, true)
    if (query.regex) {
        val pattern = runCatching { Regex(q.take(120), RegexOption.IGNORE_CASE) }.getOrNull() ?: return Found(items, false)
        return Found(items.filter { item -> runCatching { pattern.containsMatchIn(Limited(words(item).take(300))) }.getOrDefault(false) }, true)
    }
    val parts = q.lowercase().split(Regex("\\s+"))
    return Found(items.filter { item -> words(item).lowercase().let { w -> parts.all { it in w } } }, true)
}

/** Stops a pattern that would try forever, such as (a+)+$, after a fixed number of steps. */
private class Limited(private val text: CharSequence, private var left: IntArray = intArrayOf(200_000)) : CharSequence {
    override val length get() = text.length
    override fun get(index: Int): Char {
        if (--left[0] < 0) throw IllegalStateException("too many steps")
        return text[index]
    }
    override fun subSequence(startIndex: Int, endIndex: Int): CharSequence = Limited(text.subSequence(startIndex, endIndex), left)
    override fun toString() = text.toString()
}
