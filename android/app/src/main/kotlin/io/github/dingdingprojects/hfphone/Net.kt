package io.github.dingdingprojects.hfphone

import java.io.IOException
import java.net.HttpURLConnection
import java.net.InetSocketAddress
import java.net.Socket
import java.net.URL
import java.security.KeyStore
import java.security.cert.CertificateException
import java.security.cert.X509Certificate
import javax.net.ssl.HttpsURLConnection
import javax.net.ssl.SSLContext
import javax.net.ssl.SSLException
import javax.net.ssl.SSLSocket
import javax.net.ssl.TrustManagerFactory
import javax.net.ssl.X509TrustManager
import org.json.JSONObject

/** The key behind the certificate is not the one that was compared. */
class OtherCertificate(val print: String) : CertificateException("another certificate")

private val ofPhone: X509TrustManager by lazy {
    TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm()).run {
        init(null as KeyStore?)
        trustManagers.filterIsInstance<X509TrustManager>().first()
    }
}

/** Takes exactly one key and refuses every other one. It never takes "any". The handshake proves that the other side holds that key. */
private class Only(private val print: String) : X509TrustManager {
    override fun checkServerTrusted(chain: Array<out X509Certificate>, authType: String) {
        val leaf = chain.firstOrNull() ?: throw CertificateException("none")
        val now = printOf(leaf)
        if (now != print) throw OtherCertificate(now)
    }
    override fun checkClientTrusted(chain: Array<out X509Certificate>, authType: String) = throw CertificateException("not a server")
    override fun getAcceptedIssuers(): Array<X509Certificate> = emptyArray()
}

/** Looks at a certificate and always refuses it, so not one byte of a request is sent while looking. */
private class LookOnly : X509TrustManager {
    var seen: X509Certificate? = null
    override fun checkServerTrusted(chain: Array<out X509Certificate>, authType: String) {
        seen = chain.firstOrNull()
        throw CertificateException("only looking")
    }
    override fun checkClientTrusted(chain: Array<out X509Certificate>, authType: String) = throw CertificateException("not a server")
    override fun getAcceptedIssuers(): Array<X509Certificate> = emptyArray()
}

private fun context(trust: X509TrustManager): SSLContext = SSLContext.getInstance("TLS").apply { init(null, arrayOf(trust), null) }

sealed interface Seen {
    /** The public web vouches for it, for this very name. */
    data object Vouched : Seen
    data object NoneNeeded : Seen
    data class OwnMade(val print: String) : Seen
    data class Silent(val why: String) : Seen
}

/** What answers at an address, found out without sending it anything. Blocking. */
fun lookAt(origin: Origin, wait: Int = 8_000): Seen {
    try {
        Socket().use { it.connect(InetSocketAddress(origin.host, origin.port), wait) }
    } catch (e: Exception) {
        return Seen.Silent(e.message ?: e.javaClass.simpleName)
    }
    if (!origin.secure) return Seen.NoneNeeded
    if (shakes(origin, ofPhone, wait) && nameFits(origin, wait)) return Seen.Vouched
    val look = LookOnly()
    shakes(origin, look, wait)
    val leaf = look.seen ?: return Seen.Silent("no certificate")
    return Seen.OwnMade(printOf(leaf))
}

private fun shakes(origin: Origin, trust: X509TrustManager, wait: Int): Boolean = try {
    val plain = Socket().apply { connect(InetSocketAddress(origin.host, origin.port), wait); soTimeout = wait }
    (context(trust).socketFactory.createSocket(plain, origin.host, origin.port, true) as SSLSocket).use { it.startHandshake() }
    true
} catch (_: IOException) {
    false
}

private fun nameFits(origin: Origin, wait: Int): Boolean = try {
    val c = URL(origin.url + "/app.json").openConnection() as HttpsURLConnection
    c.connectTimeout = wait
    c.readTimeout = wait
    c.instanceFollowRedirects = false
    c.responseCode
    c.disconnect()
    true
} catch (_: SSLException) {
    false
} catch (_: IOException) {
    true
}

/** A connection to one web app that holds to the compared certificate and never follows elsewhere. */
fun open(server: Server, path: String, cookie: String? = null, wait: Int = 15_000): HttpURLConnection {
    val c = URL(server.origin.url + path).openConnection() as HttpURLConnection
    if (c is HttpsURLConnection && server.print != null) {
        c.sslSocketFactory = context(Only(server.print)).socketFactory
        // The exact key was compared by the person, which says more than the name in a certificate. Addresses at home change.
        c.setHostnameVerifier { _, _ -> true }
    }
    c.instanceFollowRedirects = false
    c.connectTimeout = wait
    c.readTimeout = wait
    c.useCaches = false
    c.setRequestProperty("User-Agent", AGENT)
    if (cookie != null) c.setRequestProperty("Cookie", cookie)
    return c
}

const val AGENT = "MaterialHuggingFacePhone/${BuildConfig.VERSION_NAME} (Android)"
const val KIND = "material-hugging-face-web-control"

/** The certificate problem behind an error, however deep it sits. */
fun otherCertificate(e: Throwable): OtherCertificate? = generateSequence(e) { it.cause }.take(8).filterIsInstance<OtherCertificate>().firstOrNull()

sealed interface Hello {
    data object Ours : Hello
    /** It is one, but nobody has registered on the computer that hosts it yet. */
    data object Closed : Hello
    data object SomethingElse : Hello
    data class Changed(val print: String) : Hello
    data class Silent(val why: String) : Hello
}

/** Asks an address whether it is a web app of this project. Nothing private is in the question or the answer. Blocking. */
fun hello(server: Server): Hello = try {
    val c = open(server, "/app.json", wait = 8_000)
    try {
        val answer = c.responseCode
        val text = if (answer == 200) c.inputStream.use { it.readNBytesUpTo(4096) } else ""
        val o = runCatching { JSONObject(text) }.getOrNull()
        if (o?.optString("app") == KIND) Hello.Ours else if (answer == 503) Hello.Closed else Hello.SomethingElse
    } finally {
        c.disconnect()
    }
} catch (e: Exception) {
    otherCertificate(e)?.let { Hello.Changed(it.print) } ?: Hello.Silent(e.message ?: e.javaClass.simpleName)
}

fun java.io.InputStream.readNBytesUpTo(most: Int): String {
    val out = java.io.ByteArrayOutputStream()
    val part = ByteArray(4096)
    while (out.size() < most) {
        val n = read(part, 0, minOf(part.size, most - out.size()))
        if (n < 0) break
        out.write(part, 0, n)
    }
    return out.toString("UTF-8")
}
