package io.github.dingdingprojects.hfphone

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Bitmap
import android.net.Uri
import android.net.http.SslError
import android.util.Base64
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.SslErrorHandler
import android.webkit.URLUtil
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebStorage
import android.webkit.WebView
import android.webkit.WebViewClient
import java.io.FilterInputStream
import java.io.IOException
import java.io.PipedInputStream
import java.io.PipedOutputStream
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import org.json.JSONObject

/**
 * The web app's own page. It can reach its own web app and nothing else: every other address is cut off here,
 * and a certificate counts only when it holds the key whose code the person compared.
 */
@SuppressLint("SetJavaScriptEnabled", "ViewConstructor", "JavascriptInterface")
class PageView(context: Context, private val app: PhoneApp, private val host: Host) : WebView(context) {
    interface Host {
        fun choose(types: Array<String>, many: Boolean, then: ValueCallback<Array<Uri>>): Boolean
        fun leave(address: String)
        fun other(print: String)
        fun lost(why: String)
        fun held(link: String?, picture: String?)
        fun pageSays(what: String, value: JSONObject)
        fun progress(part: Int)
    }

    @Volatile private var server: Server? = null
    @Volatile private var away = false
    @Volatile private var waking = false
    // Coming and going overlap: only the newest of them says whether the page is here. Main thread only.
    private var visit = 0
    private class Pour(val out: PipedOutputStream) { @Volatile var broken = false }
    private val blobs = ConcurrentHashMap<String, Pour>()

    init {
        settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            allowFileAccess = false
            allowContentAccess = false
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            mediaPlaybackRequiresUserGesture = true
            setGeolocationEnabled(false)
            setSupportMultipleWindows(false)
            javaScriptCanOpenWindowsAutomatically = false
            userAgentString = "$userAgentString $AGENT"
            textZoom = (resources.configuration.fontScale * 100).toInt()
        }
        CookieManager.getInstance().setAcceptThirdPartyCookies(this, false)
        isVerticalScrollBarEnabled = true
        addJavascriptInterface(Bridge(), "hfPhone")
        webViewClient = Client()
        webChromeClient = Chrome()
        setDownloadListener { url, _, disposition, type, size ->
            val now = server ?: return@setDownloadListener
            val name = URLUtil.guessFileName(url, disposition, type)
            when {
                url.startsWith("blob:") -> readBlob(url, name, type)
                now.origin.holds(url) -> app.files.fetch(now, Uri.parse(url).let { (it.encodedPath ?: "/") + (it.encodedQuery?.let { q -> "?$q" } ?: "") }, name, type.orEmpty(), size)
            }
        }
        setOnLongClickListener {
            val hit = hitTestResult
            when (hit.type) {
                HitTestResult.SRC_ANCHOR_TYPE -> { host.held(hit.extra, null); true }
                HitTestResult.IMAGE_TYPE -> { host.held(null, hit.extra); true }
                HitTestResult.SRC_IMAGE_ANCHOR_TYPE -> { host.held(null, hit.extra); true }
                else -> false
            }
        }
    }

    fun show(server: Server, place: String?) {
        this.server = server
        val v = ++visit
        app.session.give(server) { if (v == visit) { away = false; waking = false; loadUrl(server.origin.url + "/" + place.orEmpty()) } }
    }

    /** An alert was pressed while its page is already there: only the place inside the page changes. */
    fun goTo(place: String) = evaluateJavascript("location.hash=${JSONObject.quote(place)}", null)

    fun empty() { server = null; stopLoading(); loadUrl("about:blank"); clearHistory() }

    fun wipe() {
        empty()
        clearCache(true)
        clearFormData()
        WebStorage.getInstance().deleteAllData()
    }

    /** The app left the screen. The page rests, and its sign-in goes back into the vault. */
    fun rest() { if (server == null) return; visit++; away = true; waking = false; onPause(); pauseTimers(); app.session.take() }
    fun wake() { val now = server; resumeTimers(); if (now == null) { onResume(); return }; waking = true; val v = ++visit; app.session.give(now) { if (v == visit) { away = false; waking = false; onResume() } } }

    /** Someone has just signed in: into the vault with it at once, so it also outlives an app that is ended while it is open. The page waits a moment for its cookies. */
    fun settle() { val now = server ?: return; if (away) return; away = true; waking = true; val v = ++visit; app.session.take(); app.session.give(now) { if (v == visit) { away = false; waking = false } } }

    fun look(json: JSONObject) = evaluateJavascript("window.dispatchEvent(new CustomEvent('hf-phone',{detail:$json}))", null)

    private fun readBlob(url: String, name: String, type: String?) {
        val token = UUID.randomUUID().toString()
        val out = PipedOutputStream()
        val pour = Pour(out).also { blobs[token] = it }
        val input = object : FilterInputStream(PipedInputStream(out, 1 shl 20)) {
            override fun read(b: ByteArray, off: Int, len: Int): Int = super.read(b, off, len).also { if (it < 0 && pour.broken) throw IOException("the page stopped") }
        }
        Thread { app.files.save(app.files.safeName(name), type.orEmpty(), -1) { input } }.start()
        evaluateJavascript(
            """(async()=>{const t=${JSONObject.quote(token)};try{const b=await(await fetch(${JSONObject.quote(url)})).blob();if(b.size>52428800)throw 0;
            for(let i=0;i<b.size;i+=196608){const a=new Uint8Array(await b.slice(i,i+196608).arrayBuffer());let s='';for(let k=0;k<a.length;k+=8192)s+=String.fromCharCode.apply(null,a.subarray(k,k+8192));hfPhone.part(t,btoa(s))}
            hfPhone.part(t,'')}catch(e){hfPhone.part(t,'!')}})()""",
            null,
        )
    }

    /**
     * The few things the page may ask of the phone. None of them reads anything or reaches out:
     * a picture of HTML inside a closed frame of the page could call them too.
     */
    private inner class Bridge {
        @JavascriptInterface fun ready(json: String) = says("ready", json)
        @JavascriptInterface fun look(json: String) = says("look", json)
        @JavascriptInterface fun open(what: String) = says("open", JSONObject().put("what", what.take(20)).toString())
        /** A key that reads alerts and does nothing else. It is only taken in, never given out. */
        @JavascriptInterface fun key(value: String) { if (Regex("[A-Za-z0-9._~+/=-]{16,300}").matches(value)) says("key", JSONObject().put("key", value).toString()) }
        @JavascriptInterface fun version(): String = BuildConfig.VERSION_NAME
        @JavascriptInterface fun part(token: String, data: String) {
            val pour = blobs[token] ?: return
            if (data.isEmpty() || data == "!") {
                pour.broken = data == "!"
                blobs.remove(token)
                runCatching { pour.out.close() }
            } else if (runCatching { pour.out.write(Base64.decode(data, Base64.DEFAULT)) }.isFailure) {
                blobs.remove(token)
            }
        }
        private fun says(what: String, json: String) {
            if (json.length > 2000) return
            val value = runCatching { JSONObject(json) }.getOrNull() ?: return
            post { host.pageSays(what, value) }
        }
    }

    private inner class Client : WebViewClient() {
        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
            val address = request.url.toString()
            if (server?.origin?.holds(address) == true || address == "about:blank") return false
            if (request.isForMainFrame && request.hasGesture() && request.url.scheme in setOf("https", "http", "mailto")) host.leave(address)
            return true
        }

        override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
            val scheme = request.url.scheme
            if (scheme == "data" || scheme == "blob" || scheme == "about") return null
            val ours = server?.origin?.holds(request.url.toString()) == true
            // The sign-in is on its way back: a picked file, for example, is sent the moment the app returns. This is not the main thread.
            for (i in 0 until 150) if (ours && away && waking) Thread.sleep(20) else break
            if (ours && !away) return null
            val (code, why) = if (ours) 503 to "Resting" else 403 to "Outside"
            return WebResourceResponse("text/plain", "utf-8", code, why, mapOf("Cache-Control" to "no-store", "Retry-After" to "5"), "".byteInputStream())
        }

        @SuppressLint("WebViewClientOnReceivedSslError")
        override fun onReceivedSslError(view: WebView, handler: SslErrorHandler, error: SslError) {
            val now = server
            val print = error.certificate.x509Certificate?.let(::printOf)
            if (now?.print != null && print == now.print && now.origin.holds(error.url)) return handler.proceed()
            handler.cancel()
            if (now != null && now.origin.holds(error.url)) host.other(print.orEmpty())
        }

        override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
            if (request.isForMainFrame && server != null) host.lost(error.description.toString())
        }

        override fun onPageStarted(view: WebView, url: String, favicon: Bitmap?) {
            if (url != "about:blank" && server?.origin?.holds(url) != true) stopLoading()
        }

        override fun onRenderProcessGone(view: WebView, detail: android.webkit.RenderProcessGoneDetail): Boolean {
            host.pageSays("died", JSONObject())
            return true
        }
    }

    private inner class Chrome : WebChromeClient() {
        override fun onShowFileChooser(view: WebView, then: ValueCallback<Array<Uri>>, how: FileChooserParams): Boolean =
            host.choose(how.acceptTypes.filter { it.isNotBlank() }.toTypedArray(), how.mode == FileChooserParams.MODE_OPEN_MULTIPLE, then)
        override fun onPermissionRequest(request: PermissionRequest) = request.deny()
        override fun onProgressChanged(view: WebView, newProgress: Int) = host.progress(newProgress)
    }
}
