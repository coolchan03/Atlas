package ai.offgridmobile.atlasdevice

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.media.session.MediaController
import android.media.session.PlaybackState
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper

/**
 * A canvas widget's shuffle: tap. Opens the playlist in YouTube Music (or YouTube, or whatever opens the link), then, once that
 * app starts playing, turns shuffle on and skips to a random track. Turning shuffle on needs notification access for Atlas; without
 * it the playlist just opens. Has no screen of its own.
 */
class AtlasCanvasShuffle : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val link = intent?.data
        if (link != null && link.scheme == "https") start(this, link)
        finish()
    }

    companion object {
        private const val MUSIC = "com.google.android.apps.youtube.music"
        private const val YOUTUBE = "com.google.android.youtube"
        private const val WAIT_MS = 20_000L
        private val main = Handler(Looper.getMainLooper())
        private var pending: Pending? = null

        private class Pending(val packages: Set<String>, val before: Map<String, String?>, val until: Long)

        private fun installed(context: Context, pkg: String): Boolean =
            runCatching { context.packageManager.getPackageInfo(pkg, 0); true }.getOrDefault(false)

        private fun title(c: MediaController): String? = c.metadata?.getString(android.media.MediaMetadata.METADATA_KEY_TITLE)

        fun start(context: Context, link: Uri) {
            val open = Intent(Intent.ACTION_VIEW, link).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            val host = link.host.orEmpty()
            val pkg = when {
                host == "music.youtube.com" && installed(context, MUSIC) -> MUSIC
                (host.endsWith("youtube.com") || host == "youtu.be") && installed(context, YOUTUBE) -> YOUTUBE
                else -> null
            }
            pkg?.let { open.setPackage(it) }
            runCatching { context.startActivity(open) }.onFailure { open.setPackage(null); runCatching { context.startActivity(open) } }
            if (!AtlasCanvasListener.allowed(context)) return
            val packages = setOfNotNull(pkg, MUSIC, YOUTUBE)
            val before = AtlasCanvasListener.controllers(context).filter { it.packageName in packages }.associate { it.packageName to title(it) }
            pending = Pending(packages, before, System.currentTimeMillis() + WAIT_MS)
            val app = context.applicationContext
            main.removeCallbacksAndMessages(null)
            for (delay in 1..20) main.postDelayed({ check(app) }, delay * 1000L)
        }

        /** Called by the listener when the playing apps change, and once a second for a while after the tap. */
        fun sessionsChanged(context: Context, list: List<MediaController>) { if (pending != null) check(context, list) }

        private fun check(context: Context, list: List<MediaController> = AtlasCanvasListener.controllers(context)) {
            val p = pending ?: return
            if (System.currentTimeMillis() > p.until) { pending = null; return }
            val c = list.firstOrNull { it.packageName in p.packages && it.playbackState?.state == PlaybackState.STATE_PLAYING } ?: return
            if (p.before.containsKey(c.packageName) && p.before[c.packageName] == title(c)) return
            pending = null
            runCatching {
                // The framework has no shuffle call; this is the request the AndroidX media library sends and music apps answer.
                val args = Bundle().apply { putInt("android.support.v4.media.session.action.ARGUMENT_SHUFFLE_MODE", 1) }
                c.transportControls.sendCustomAction("android.support.v4.media.session.action.SET_SHUFFLE_MODE", args)
                c.transportControls.skipToNext()
            }
        }
    }
}
