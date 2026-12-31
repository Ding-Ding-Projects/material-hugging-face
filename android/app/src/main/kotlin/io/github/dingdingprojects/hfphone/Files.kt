package io.github.dingdingprojects.hfphone

import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.MediaStore
import android.webkit.MimeTypeMap
import android.webkit.URLUtil
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import java.io.InputStream
import java.io.OutputStream

/** Files from the page, fetched over the same checked connection and put into the phone's Downloads. */
class Files(private val app: PhoneApp) {
    class Saved(val name: String, val size: Long) {
        var done by mutableLongStateOf(0L)
        var uri by mutableStateOf<Uri?>(null)
        var failed by mutableStateOf(false)
        @Volatile var stop = false
        val running get() = uri == null && !failed
    }

    val list = mutableStateListOf<Saved>()

    fun safeName(name: String): String = name.substringAfterLast('/').substringAfterLast('\\').filter { !it.isISOControl() && it !in ":*?\"<>|" }.trim('.', ' ').take(120).ifEmpty { "file" }

    /** With no name from the page, the web app's own answer names the file. */
    fun fetch(server: Server, path: String, named: String, type: String, size: Long) = Thread {
        val answer = runCatching { open(server, path, app.session.of(server), 30_000).also { if (it.responseCode != 200) throw java.io.IOException("answer ${it.responseCode}") } }
        val c = answer.getOrNull()
        val name = named.ifEmpty { nameIn(c?.getHeaderField("Content-Disposition")) ?: URLUtil.guessFileName(server.origin.url + path, null, c?.contentType?.substringBefore(';')) }
        save(safeName(name), type.ifEmpty { c?.contentType.orEmpty() }, if (size > 0) size else c?.contentLengthLong ?: -1) { answer.getOrThrow().inputStream }
        c?.disconnect()
    }.start()

    /** Blocking. Adds the file only when all of it is there; half a file never stays. */
    fun save(name: String, type: String, size: Long, from: () -> InputStream): Uri? {
        val saved = Saved(name, size)
        app.onMain { list.add(0, saved) }
        val resolver = app.contentResolver
        val kind = type.substringBefore(';').ifEmpty { MimeTypeMap.getSingleton().getMimeTypeFromExtension(name.substringAfterLast('.', "").lowercase()) ?: "application/octet-stream" }
        val row = resolver.insert(
            MediaStore.Downloads.EXTERNAL_CONTENT_URI,
            ContentValues().apply {
                put(MediaStore.Downloads.DISPLAY_NAME, name)
                put(MediaStore.Downloads.MIME_TYPE, kind)
                put(MediaStore.Downloads.IS_PENDING, 1)
            },
        )
        try {
            val target = row ?: throw java.io.IOException("no place")
            from().use { input -> resolver.openOutputStream(target)!!.use { copy(input, it, saved) } }
            if (size > 0 && saved.done != size) throw java.io.IOException("cut off")
            resolver.update(target, ContentValues().apply { put(MediaStore.Downloads.IS_PENDING, 0) }, null, null)
            app.onMain { saved.uri = target }
            app.note(Say.savedOne(name), "")
            return target
        } catch (e: Exception) {
            row?.let { resolver.delete(it, null, null) }
            app.onMain { saved.failed = true }
            app.note(Say.notSaved(name), e.message.orEmpty())
            return null
        }
    }

    private fun copy(input: InputStream, output: OutputStream, saved: Saved) {
        val part = ByteArray(64 * 1024)
        var told = 0L
        while (true) {
            if (saved.stop) throw java.io.IOException("stopped")
            val n = input.read(part)
            if (n < 0) break
            output.write(part, 0, n)
            told += n
            app.onMain { saved.done = told }
        }
        Thread.yield()
        saved.done = told
    }

    fun open(context: Context, saved: Saved) {
        val uri = saved.uri ?: return
        val view = Intent(Intent.ACTION_VIEW).setDataAndType(uri, context.contentResolver.getType(uri)).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        runCatching { context.startActivity(Intent.createChooser(view, saved.name)) }
    }
}

/** The name in a Content-Disposition header, in both of its spellings. */
fun nameIn(header: String?): String? {
    if (header == null) return null
    Regex("""filename\*\s*=\s*UTF-8''([^;\s]+)""", RegexOption.IGNORE_CASE).find(header)?.let { m -> runCatching { java.net.URLDecoder.decode(m.groupValues[1].replace("+", "%2B"), "UTF-8") }.getOrNull()?.let { return it } }
    return (Regex("""filename\s*=\s*"([^"]+)"""", RegexOption.IGNORE_CASE).find(header) ?: Regex("""filename\s*=\s*([^;\s"]+)""", RegexOption.IGNORE_CASE).find(header))?.groupValues?.get(1)
}
