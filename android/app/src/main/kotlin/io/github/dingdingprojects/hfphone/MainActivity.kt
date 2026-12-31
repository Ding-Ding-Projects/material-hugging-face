package io.github.dingdingprojects.hfphone

import android.Manifest
import android.app.KeyguardManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.hardware.biometrics.BiometricManager.Authenticators.BIOMETRIC_WEAK
import android.hardware.biometrics.BiometricManager.Authenticators.DEVICE_CREDENTIAL
import android.hardware.biometrics.BiometricPrompt
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.CancellationSignal
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.webkit.ValueCallback
import android.webkit.WebView
import android.widget.FrameLayout
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.viewinterop.AndroidView
import org.json.JSONObject

class MainActivity : ComponentActivity(), Model.PageDoor, PageView.Host {
    private val app get() = application as PhoneApp
    private lateinit var model: Model
    private lateinit var frame: FrameLayout
    private var view: PageView? = null
    private var asking: CancellationSignal? = null
    private var chosen: ValueCallback<Array<Uri>>? = null

    private val pickOne = registerForActivityResult(ActivityResultContracts.OpenDocument()) { give(listOfNotNull(it)) }
    private val pickMany = registerForActivityResult(ActivityResultContracts.OpenMultipleDocuments()) { give(it) }
    private val mayAlert = registerForActivityResult(ActivityResultContracts.RequestPermission()) { AlertService.fit(this) }

    private val slept = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) { model.phoneSlept = true }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        frame = FrameLayout(this)
        model = Model(app, this)
        lockChanged()
        val sleep = IntentFilter(Intent.ACTION_SCREEN_OFF)
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(slept, sleep, RECEIVER_NOT_EXPORTED) else registerReceiver(slept, sleep)
        setContent {
            BackHandler(model.canBack || model.screen == Screen.Page) {
                if (model.canBack) model.back() else if (!model.locked && view?.canGoBack() == true) view?.goBack() else moveTaskToBack(true)
            }
            val dark = isDark(model.settings)
            LaunchedEffect(dark, model.pageDark, model.screen, model.bar) {
                // Under the status bar lies either this app's own bar or, once that is hidden, the page.
                val style = if (if (model.screen == Screen.Page && !model.bar) model.pageDark ?: dark else dark) SystemBarStyle.dark(0) else SystemBarStyle.light(0, 0)
                enableEdgeToEdge(style, style)
            }
            Whole(model) { modifier ->
                AndroidView({ (frame.parent as? ViewGroup)?.removeView(frame); frame }, modifier, update = {
                    // What lies under another screen is not read out either.
                    it.importantForAccessibility = if (model.screen == Screen.Page && !model.menu) View.IMPORTANT_FOR_ACCESSIBILITY_AUTO else View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
                })
            }
        }
        AlertService.fit(this)
        if (model.locked) askUnlock()
        take(intent) || run { model.current?.let { model.open(it) }; true }
        if (model.settings.lookForNew && System.currentTimeMillis() - app.store.checked > 86_400_000L && model.servers.isNotEmpty()) model.lookForNew()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        take(intent)
    }

    /** An alert was pressed. It can name one of the remembered web apps and a place inside its page, nothing else. */
    private fun take(intent: Intent): Boolean {
        val server = intent.getStringExtra("server")?.let { id -> model.servers.firstOrNull { it.id == id } } ?: return false
        val place = placeInside(intent.getStringExtra("to"))
        intent.removeExtra("server")
        if (server.id == model.current?.id && model.reach == Reach.OPEN && view != null) {
            model.go(Screen.Page)
            if (place != null) view?.goTo(place)
        } else {
            model.open(server, place)
        }
        return true
    }

    override fun onStart() {
        super.onStart()
        model.arrive(this)
        if (model.locked) askUnlock()
        view?.wake()
        app.watching = model.current?.id
    }

    override fun onStop() {
        app.leftThePage()
        model.leave()
        view?.rest()
        super.onStop()
    }

    override fun onDestroy() {
        unregisterReceiver(slept)
        asking?.cancel()
        view?.destroy()
        view = null
        super.onDestroy()
    }

    // ---- the page

    private fun page(): PageView = view ?: PageView(this, app, this).also {
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)
        view = it
        frame.addView(it, ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
    }

    override fun load(server: Server, place: String?) { model.bar = true; model.pageDark = null; app.watching = server.id; page().show(server, place) }
    override fun reload() { view?.reload() }
    override fun blank() { view?.empty() }
    override fun forget() { view?.wipe() }
    override fun open(address: String) { view?.loadUrl(address) }
    override fun lookChanged() {
        val s = model.settings
        if (!s.pageColours) return
        val look = JSONObject().put("plain", s.plain).put("lang", s.lang.name.lowercase())
            .put("dark", when (s.light) { Light.DARK -> true; Light.LIGHT -> false; Light.PHONE -> resources.configuration.uiMode and 48 == 32 })
        if (s.colours == Colours.PHONE && Build.VERSION.SDK_INT >= 31) look.put("seed", "#%06x".format(getColor(if (Build.VERSION.SDK_INT >= 34) android.R.color.system_primary_light else android.R.color.system_accent1_600) and 0xffffff))
        else if (s.colours == Colours.MARIGOLD) look.put("seed", "#cc9801")
        view?.look(JSONObject().put("look", look))
    }

    override fun leave(address: String) { model.leaving = address }
    override fun other(print: String) = model.otherCertificate(print)
    override fun lost(why: String) = model.lost(why)
    override fun held(link: String?, picture: String?) { model.held = Model.Held(link, picture) }
    override fun progress(part: Int) = Unit
    override fun pageSays(what: String, value: JSONObject) {
        when (what) {
            "ready" -> { model.bar = !value.optBoolean("menu"); lookChanged() }
            "look" -> model.pageDark = value.optBoolean("dark")
            "open" -> when (value.optString("what")) { "menu" -> model.menu = true; "servers" -> model.go(Screen.Servers); "alerts" -> model.go(Screen.Alerts); "settings" -> model.go(Screen.Settings) }
            "key" -> { model.alertKey(value.optString("key")); view?.settle() }
            "died" -> { view?.let { frame.removeView(it); it.destroy() }; view = null; model.current?.let { model.open(it) } }
        }
    }

    override fun choose(types: Array<String>, many: Boolean, then: ValueCallback<Array<Uri>>): Boolean {
        chosen?.onReceiveValue(null)
        chosen = then
        // A page may name endings (".pdf") where Android wants kinds; then every file is shown.
        val kinds = types.flatMap { it.split(',') }.map { it.trim() }.let { l -> if (l.isEmpty() || l.any { '/' !in it }) arrayOf("*/*") else l.toTypedArray() }
        if (many) pickMany.launch(kinds) else pickOne.launch(kinds)
        return true
    }
    private fun give(files: List<Uri>) { chosen?.onReceiveValue(files.toTypedArray().ifEmpty { null }); chosen = null }
    private fun Array<Uri>.ifEmpty(other: () -> Array<Uri>?): Array<Uri>? = if (isEmpty()) other() else this

    // ---- the lock

    override fun lockChanged() {
        if (model.settings.hide) window.addFlags(WindowManager.LayoutParams.FLAG_SECURE) else window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
    }

    override fun askUnlock() {
        if (asking != null) return
        if (!getSystemService(KeyguardManager::class.java).isDeviceSecure) {
            // Without a code on the phone there is nothing to ask for. Someone who took it off has already opened the phone with it.
            if (model.locked) model.unlocked() else model.say(Say.lockNeed)
            return model.notProved()
        }
        val lang = model.settings.lang
        val prompt = BiometricPrompt.Builder(this).setTitle(Say.unlock.one(lang)).setSubtitle(Say.app.en).apply {
            if (Build.VERSION.SDK_INT >= 30) setAllowedAuthenticators(BIOMETRIC_WEAK or DEVICE_CREDENTIAL) else @Suppress("DEPRECATION") setDeviceCredentialAllowed(true)
        }.build()
        val signal = CancellationSignal().also { asking = it }
        prompt.authenticate(signal, mainExecutor, object : BiometricPrompt.AuthenticationCallback() {
            override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) { asking = null; model.proved() }
            override fun onAuthenticationError(code: Int, text: CharSequence) { asking = null; model.notProved() }
        })
    }

    override fun askAlerts() {
        if (Build.VERSION.SDK_INT >= 33) mayAlert.launch(Manifest.permission.POST_NOTIFICATIONS)
    }
}
