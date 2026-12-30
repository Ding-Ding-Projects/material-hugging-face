package io.github.dingdingprojects.hfphone

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.content.pm.PackageManager
import android.content.pm.SigningInfo
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import org.json.JSONArray

/** Looks at the project's own release page, over the public web's ordinary certificates. */
class Update(private val app: PhoneApp) {
    data class New(val number: Int, val name: String, val size: Long, val digest: String, val url: String) {
        val shown get() = "0.1.${number / 100}" + if (number % 100 > 0) ".${number % 100}" else ""
    }
    sealed interface State {
        data object Unknown : State
        data object Looking : State
        data object Newest : State
        data object Unreadable : State
        data class Here(val new: New) : State
        data class Loading(val new: New, val part: Float) : State
        data class Ready(val new: New, val file: File, val sameKey: Boolean) : State
        data object Broken : State
    }

    private fun read(address: String): HttpURLConnection = (URL(address).openConnection() as HttpURLConnection).apply {
        connectTimeout = 15_000
        readTimeout = 30_000
        setRequestProperty("User-Agent", AGENT)
    }

    /** Blocking. */
    fun look(): State = try {
        val c = read(BuildConfig.RELEASES)
        c.setRequestProperty("Accept", "application/vnd.github+json")
        if (c.responseCode != 200) State.Unreadable else {
            val new = newest(c.inputStream.use { it.readNBytesUpTo(4_000_000) }, BuildConfig.VERSION_CODE)
            app.store.checked = System.currentTimeMillis()
            if (new == null) State.Newest else State.Here(new)
        }
    } catch (_: Exception) {
        State.Unreadable
    }

    /** Blocking. The file is only used when its checksum is the one the release page gives. */
    fun load(new: New, told: (Float) -> Unit): State {
        val folder = File(app.cacheDir, "update").apply { deleteRecursively(); mkdirs() }
        val file = File(folder, new.name)
        try {
            val sum = java.security.MessageDigest.getInstance("SHA-256")
            read(new.url).inputStream.use { input ->
                file.outputStream().use { output ->
                    val part = ByteArray(64 * 1024)
                    var all = 0L
                    while (true) {
                        val n = input.read(part)
                        if (n < 0) break
                        output.write(part, 0, n)
                        sum.update(part, 0, n)
                        all += n
                        if (new.size > 0) told(all.toFloat() / new.size)
                    }
                }
            }
            if (hex(sum.digest()) != new.digest) { file.delete(); return State.Broken }
            return State.Ready(new, file, sameKey(file))
        } catch (_: Exception) {
            file.delete()
            return State.Unreadable
        }
    }

    /** Whether Android will take it over this version: the same key, or a new one that the old one vouched for. */
    fun sameKey(file: File): Boolean {
        val packages = app.packageManager
        val flag = PackageManager.GET_SIGNING_CERTIFICATES
        val mine = packages.getPackageInfo(app.packageName, flag).signingInfo ?: return false
        val other = packages.getPackageArchiveInfo(file.path, flag) ?: return false
        if (other.packageName != app.packageName) return false
        fun SigningInfo.prints(all: Boolean) = (if (all) signingCertificateHistory else apkContentsSigners).orEmpty().map { hex(sha256(it.toByteArray())) }
        val now = mine.prints(false).toSet()
        return now.isNotEmpty() && other.signingInfo?.prints(true).orEmpty().containsAll(now)
    }

    /** Hands the file to Android, which asks the person once more before it does anything. */
    fun install(context: Context, file: File) {
        val installer = context.packageManager.packageInstaller
        val id = installer.createSession(PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL).apply { setAppPackageName(context.packageName) })
        installer.openSession(id).use { session ->
            session.openWrite("app", 0, file.length()).use { out -> file.inputStream().use { it.copyTo(out) }; session.fsync(out) }
            val answer = Intent(context, InstallAnswer::class.java).setPackage(context.packageName)
            session.commit(PendingIntent.getBroadcast(context, id, answer, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_MUTABLE).intentSender)
        }
    }

    companion object {
        /** The newest release that carries an APK with a higher number than this one. */
        fun newest(json: String, have: Int): New? {
            val list = JSONArray(json)
            return (0 until list.length()).asSequence().map { list.getJSONObject(it) }.filter { !it.optBoolean("draft") }.flatMap { r ->
                val files = r.getJSONArray("assets")
                (0 until files.length()).asSequence().map { files.getJSONObject(it) }.mapNotNull { a ->
                    val n = Regex("""Material-Hugging-Face-0\.1\.(\d{1,7})(?:\.(\d{1,2}))?\.apk""").matchEntire(a.getString("name"))?.groupValues?.let { it[1].toInt() * 100 + (it[2].toIntOrNull() ?: 0) } ?: return@mapNotNull null
                    val digest = a.optString("digest").removePrefix("sha256:")
                    val url = a.optString("browser_download_url")
                    if (n <= have || digest.length != 64 || !url.startsWith("https://github.com/")) null else New(n, a.getString("name"), a.optLong("size"), digest, url)
                }
            }.maxByOrNull { it.number }
        }
    }
}

/** Android's answer to a handed-over file. Only Android can send it: the receiver is closed to other apps. */
class InstallAnswer : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        when (intent.getIntExtra(PackageInstaller.EXTRA_STATUS, -1)) {
            PackageInstaller.STATUS_PENDING_USER_ACTION -> {
                @Suppress("DEPRECATION") val ask = intent.getParcelableExtra<Intent>(Intent.EXTRA_INTENT) ?: return
                runCatching { context.startActivity(ask.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
            }
            PackageInstaller.STATUS_SUCCESS, PackageInstaller.STATUS_FAILURE_ABORTED -> Unit
            else -> (context.applicationContext as PhoneApp).note(Say.version, intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE).orEmpty())
        }
    }
}
