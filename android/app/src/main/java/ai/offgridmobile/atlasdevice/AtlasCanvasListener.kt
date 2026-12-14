package ai.offgridmobile.atlasdevice

import android.app.Notification
import android.content.ComponentName
import android.content.Context
import android.media.MediaMetadata
import android.media.session.MediaController
import android.media.session.MediaSessionManager
import android.media.session.PlaybackState
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification

/**
 * Lets canvas widgets show what is playing and the notifications, and lets a tap shuffle a playlist. Android only runs this once
 * the person turns on notification access for Atlas in the phone's settings; until then mi() and ni() read as empty and a
 * shuffle tap just opens the playlist. Nothing is stored: the widget reads the current state at each redraw.
 */
class AtlasCanvasListener : NotificationListenerService() {
    private val main = Handler(Looper.getMainLooper())
    private var sessions: MediaSessionManager? = null
    private val watched = HashMap<MediaController, MediaController.Callback>()

    private val onSessions = MediaSessionManager.OnActiveSessionsChangedListener { list ->
        watch(list ?: emptyList())
        AtlasCanvasShuffle.sessionsChanged(this, list ?: emptyList())
        redraw("media")
    }

    override fun onListenerConnected() {
        instance = this
        val manager = getSystemService(Context.MEDIA_SESSION_SERVICE) as? MediaSessionManager
        sessions = manager
        runCatching {
            manager?.addOnActiveSessionsChangedListener(onSessions, ComponentName(this, AtlasCanvasListener::class.java), main)
            watch(manager?.getActiveSessions(ComponentName(this, AtlasCanvasListener::class.java)) ?: emptyList())
        }
        redraw("media")
    }

    override fun onListenerDisconnected() {
        runCatching { sessions?.removeOnActiveSessionsChangedListener(onSessions) }
        for ((c, cb) in watched) runCatching { c.unregisterCallback(cb) }
        watched.clear()
        if (instance === this) instance = null
    }

    override fun onNotificationPosted(sbn: StatusBarNotification?) { redraw("notif") }
    override fun onNotificationRemoved(sbn: StatusBarNotification?) { redraw("notif") }

    /** Redraws on a change of track or of playing and paused, not on every position tick. */
    private fun watch(list: List<MediaController>) {
        for ((c, cb) in watched) runCatching { c.unregisterCallback(cb) }
        watched.clear()
        for (c in list) {
            val cb = object : MediaController.Callback() {
                override fun onMetadataChanged(metadata: MediaMetadata?) { redraw("media") }
                override fun onPlaybackStateChanged(state: PlaybackState?) {
                    if (state?.state != lastState[c.packageName]) { lastState[c.packageName] = state?.state; redraw("media") }
                }
            }
            runCatching { c.registerCallback(cb, main); watched[c] = cb }
        }
    }

    private val lastState = HashMap<String, Int?>()

    /** Coalesces bursts (a new track changes several things at once) into one redraw a moment later. */
    private fun redraw(kind: String) {
        pending.add(kind)
        main.removeCallbacks(flush)
        main.postDelayed(flush, 700)
    }

    private val pending = HashSet<String>()
    private val flush = Runnable {
        val kinds = HashSet(pending)
        pending.clear()
        AtlasCanvasWidgetProvider.refreshUsing(applicationContext, kinds)
    }

    companion object {
        @Volatile private var instance: AtlasCanvasListener? = null

        /** Whether the person has turned on notification access for Atlas. */
        fun allowed(context: Context): Boolean {
            val flat = Settings.Secure.getString(context.contentResolver, "enabled_notification_listeners") ?: return false
            val me = ComponentName(context, AtlasCanvasListener::class.java)
            return flat.split(':').any { ComponentName.unflattenFromString(it) == me }
        }

        /** The active media sessions, most relevant first: one that is playing, then the rest. Empty without access. */
        fun controllers(context: Context): List<MediaController> {
            if (!allowed(context)) return emptyList()
            val manager = context.getSystemService(Context.MEDIA_SESSION_SERVICE) as? MediaSessionManager ?: return emptyList()
            val list = runCatching { manager.getActiveSessions(ComponentName(context, AtlasCanvasListener::class.java)) }.getOrNull() ?: return emptyList()
            return list.sortedBy { if (it.playbackState?.state == PlaybackState.STATE_PLAYING) 0 else 1 }
        }

        /** Notifications a person would count: not ongoing ones (music, downloads) and not group summaries. Empty without access. */
        fun notifications(): List<StatusBarNotification> {
            val service = instance ?: return emptyList()
            val all = runCatching { service.activeNotifications?.toList() }.getOrNull() ?: return emptyList()
            return all.filter { !it.isOngoing && (it.notification.flags and Notification.FLAG_GROUP_SUMMARY) == 0 }
                .sortedByDescending { it.postTime }
        }
    }
}
