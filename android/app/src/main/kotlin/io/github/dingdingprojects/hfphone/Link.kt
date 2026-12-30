package io.github.dingdingprojects.hfphone

import java.net.URI

/** Where one web app answers. Only its scheme, name and port count; a path is dropped. */
data class Origin(val scheme: String, val host: String, val port: Int) {
    val secure get() = scheme == "https"
    private val shown get() = if (':' in host) "[$host]" else host
    val url get() = "$scheme://$shown" + if (port == if (secure) 443 else 80) "" else ":$port"

    /** Whether an address belongs to this web app: the same scheme, name and port, nothing else. */
    fun holds(address: String?): Boolean = address != null && runCatching { of(URI(address.substringBefore('#').substringBefore('?'))) == this }.getOrDefault(false)

    companion object {
        fun of(uri: URI): Origin? {
            val scheme = uri.scheme?.lowercase() ?: return null
            if (scheme != "https" && scheme != "http") return null
            val host = uri.host?.lowercase()?.removeSurrounding("[", "]") ?: return null
            return Origin(scheme, host, if (uri.port > 0) uri.port else if (scheme == "https") 443 else 80)
        }
    }
}

sealed interface Read {
    data class Good(val origin: Origin) : Read
    /** http to another device: anyone on the network could read the password. */
    data class Open(val text: String) : Read
    data object Nothing : Read
    data object NotALink : Read
}

/** Names of the phone itself. Only there may a link do without encryption. */
fun onThisPhone(host: String): Boolean = host == "localhost" || host == "::1" || Regex("""127\.\d{1,3}\.\d{1,3}\.\d{1,3}""").matches(host)

fun readLink(text: String): Read {
    val t = text.trim().trim('<', '>', '"', '\'')
    if (t.isEmpty()) return Read.Nothing
    if (t.length > 300 || t.any { it.isWhitespace() || it == '\\' }) return Read.NotALink
    val full = if (Regex("^[A-Za-z][A-Za-z0-9+.-]*://").containsMatchIn(t)) t else "https://$t"
    val uri = runCatching { URI(full) }.getOrNull() ?: return Read.NotALink
    if (uri.userInfo != null || uri.port > 65535 || uri.port == 0) return Read.NotALink
    val origin = Origin.of(uri) ?: return Read.NotALink
    if (!Regex("[a-z0-9.:_-]+").matches(origin.host)) return Read.NotALink
    if (!origin.secure && !onThisPhone(origin.host)) return Read.Open(origin.url)
    return Read.Good(origin)
}

/** A place inside the page that an alert may open: only a fragment, so an alert can never lead elsewhere. */
fun placeInside(to: String?): String? = to?.takeIf { it.length <= 300 && Regex("""#/[A-Za-z0-9/_.~%=&?+-]*""").matches(it) }
