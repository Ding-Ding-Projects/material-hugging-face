package io.github.dingdingprojects.hfphone

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.graphics.drawable.Icon

/** Everything that Android shows for this app outside of it. */
class Notices(private val context: Context) {
    private val manager = context.getSystemService(NotificationManager::class.java)

    fun channels(lang: Lang) {
        fun channel(id: String, name: W, level: Int) = NotificationChannel(id, name.one(lang), level)
        manager.createNotificationChannels(
            listOf(
                channel(ASK, Say.tAsk, NotificationManager.IMPORTANCE_HIGH),
                channel(DONE, Say.tDone, NotificationManager.IMPORTANCE_LOW),
                channel(FAILED, Say.tFailed, NotificationManager.IMPORTANCE_DEFAULT),
                channel(DOWNLOAD, Say.tDownload, NotificationManager.IMPORTANCE_LOW),
                channel(LINE, Say.listening, NotificationManager.IMPORTANCE_MIN).apply { setShowBadge(false) },
            ),
        )
    }

    fun allowed() = manager.areNotificationsEnabled()

    private fun opens(server: Server?, to: String?, code: Int): PendingIntent = PendingIntent.getActivity(
        context, code,
        Intent(context, MainActivity::class.java).setAction("open-$code").putExtra("server", server?.id).putExtra("to", to)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP),
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )

    private fun base(channel: String) = Notification.Builder(context, channel).setSmallIcon(R.drawable.notice).setColor(0xFF2155CD.toInt())

    fun line(lines: List<Pair<Server, String?>>, lang: Lang): Notification = base(LINE)
        .setContentTitle(Say.alertsOn(lines.joinToString { it.first.name }).one(lang))
        .apply { lines.firstOrNull { it.second != null }?.let { setContentText("${it.first.name}: ${it.second}") } }
        .setOngoing(true)
        .setShowWhen(false)
        .setForegroundServiceBehavior31()
        .setContentIntent(opens(null, null, 1))
        .build()

    private fun Notification.Builder.setForegroundServiceBehavior31() = apply {
        if (android.os.Build.VERSION.SDK_INT >= 31) setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE)
    }

    fun tell(server: Server, alert: Alert, settings: Settings) {
        val channel = when (alert.kind) {
            AlertKind.ASK -> if (settings.asks) ASK else return
            AlertKind.DONE -> if (settings.done) DONE else return
            AlertKind.FAILED -> if (settings.failed) FAILED else return
            AlertKind.DOWNLOAD -> if (settings.downloads) DOWNLOAD else return
        }
        val tool = alert.tool.ifEmpty { alert.computer.ifEmpty { server.name } }
        val title = when (alert.kind) {
            AlertKind.ASK -> Say.nAsk(tool)
            AlertKind.DONE -> Say.nDone(tool)
            AlertKind.FAILED -> Say.nFailed(tool)
            AlertKind.DOWNLOAD -> Say.tDownload
        }.one(settings.lang)
        val text = listOf(alert.title, alert.text).filter { it.isNotEmpty() }.joinToString("\n")
        val code = (server.id + alert.id).hashCode()
        val open = opens(server, alert.to, code)
        val shown = base(channel)
            .setContentTitle(title)
            .setContentText(alert.text.ifEmpty { alert.title })
            .setStyle(Notification.BigTextStyle().bigText(text))
            .setSubText(listOf(server.name, alert.computer).filter { it.isNotEmpty() }.distinct().joinToString(", "))
            .setContentIntent(open)
            .setAutoCancel(true)
            .setCategory(if (alert.kind == AlertKind.ASK) Notification.CATEGORY_REMINDER else Notification.CATEGORY_STATUS)
            .addAction(Notification.Action.Builder(null as Icon?, Say.seeIt.one(settings.lang), open).build())
        if (alert.at > 0) shown.setWhen(alert.at).setShowWhen(true)
        if (settings.hideWords) {
            shown.setVisibility(Notification.VISIBILITY_PRIVATE)
                .setPublicVersion(base(channel).setContentTitle(Say.nWaits.one(settings.lang)).setSubText(server.name).build())
        } else {
            shown.setVisibility(Notification.VISIBILITY_PUBLIC)
        }
        manager.notify(server.id, alert.id.hashCode(), shown.build())
    }

    fun gone(server: Server, alertId: String) = manager.cancel(server.id, alertId.hashCode())
    fun update(note: Notification) = manager.notify(NUMBER, note)
    fun clear() = manager.cancelAll()

    companion object {
        const val NUMBER = 7
        const val ASK = "ask"
        const val DONE = "done"
        const val FAILED = "failed"
        const val DOWNLOAD = "download"
        const val LINE = "line"
    }
}
