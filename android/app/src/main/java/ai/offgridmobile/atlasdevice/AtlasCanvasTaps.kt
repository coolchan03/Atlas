package ai.offgridmobile.atlasdevice

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraManager
import android.media.AudioManager
import android.net.Uri
import android.os.SystemClock
import android.provider.AlarmClock
import android.provider.ContactsContract
import android.provider.MediaStore
import android.provider.Settings
import android.view.KeyEvent

/**
 * What a tap on the canvas widget does. The kinds match src/widgets/canvas/canvasTaps.ts, which checks every target before
 * it is saved; anything else opens the Canvas widget page in Atlas. Torch, music and volume act in place through a broadcast
 * to the widget; the rest open an app or a settings page.
 */
object AtlasCanvasTaps {
    const val ACTION_SYSTEM = "ai.offgridmobile.atlas.CANVAS_SYSTEM"
    const val EXTRA_WHAT = "what"
    private const val TORCH_KEY = "torch_on"

    private val IN_PLACE = setOf("torch", "play_pause", "next_track", "previous_track", "volume_up", "volume_down", "mute")

    private val SETTINGS_PAGES = mapOf(
        "settings" to Settings.ACTION_SETTINGS,
        "wifi" to Settings.ACTION_WIFI_SETTINGS,
        "bluetooth" to Settings.ACTION_BLUETOOTH_SETTINGS,
        "display" to Settings.ACTION_DISPLAY_SETTINGS,
        "sound" to Settings.ACTION_SOUND_SETTINGS,
        "battery" to Intent.ACTION_POWER_USAGE_SUMMARY,
        "location" to Settings.ACTION_LOCATION_SOURCE_SETTINGS,
        "dnd" to "android.settings.ZEN_MODE_SETTINGS",
        "airplane" to Settings.ACTION_AIRPLANE_MODE_SETTINGS,
        "data" to Settings.ACTION_WIRELESS_SETTINGS,
        "apps" to Settings.ACTION_APPLICATION_SETTINGS,
    )

    private val PACKAGE = Regex("^[a-zA-Z][\\w]*(\\.[a-zA-Z_][\\w]*)+$")
    private val SETTINGS_INTENT = Regex("^android\\.settings\\.[A-Z_]{2,60}$")

    private fun atlasLink(context: Context, link: String): Intent =
        Intent(Intent.ACTION_VIEW, Uri.parse(link)).setPackage(context.packageName)

    private fun systemActivity(what: String): Intent? = when (what) {
        "camera" -> Intent(MediaStore.INTENT_ACTION_STILL_IMAGE_CAMERA)
        "alarms" -> Intent(AlarmClock.ACTION_SHOW_ALARMS)
        "dialer" -> Intent(Intent.ACTION_DIAL)
        "calendar" -> Intent(Intent.ACTION_VIEW, Uri.parse("content://com.android.calendar/time"))
        "contacts" -> Intent(Intent.ACTION_VIEW, ContactsContract.Contacts.CONTENT_URI)
        "maps" -> Intent(Intent.ACTION_VIEW, Uri.parse("geo:0,0"))
        else -> SETTINGS_PAGES[what]?.let { Intent(it) }
    }

    /** The screen a tap opens, or null when the tap acts in place or names an app that is not installed. */
    private fun activityFor(context: Context, target: String): Intent? = when {
        target.startsWith("https://") -> Intent(Intent.ACTION_VIEW, Uri.parse(target))
        target.startsWith("atlas://app/") -> atlasLink(context, target)
        target.startsWith("ask:") -> atlasLink(context, "atlas://app/ask?q=" + Uri.encode(target.removePrefix("ask:")))
        target.startsWith("run:") -> atlasLink(context, "atlas://app/run?task=" + Uri.encode(target.removePrefix("run:")))
        target.startsWith("app:") -> target.removePrefix("app:").takeIf { PACKAGE.matches(it) }
            ?.let { context.packageManager.getLaunchIntentForPackage(it) }
        target.startsWith("system:") -> systemActivity(target.removePrefix("system:"))
        target.startsWith("intent:") -> target.removePrefix("intent:").takeIf { SETTINGS_INTENT.matches(it) }?.let { Intent(it) }
        target.startsWith("tel:") -> Intent(Intent.ACTION_DIAL, Uri.parse(target))
        target.startsWith("geo:") -> Intent(Intent.ACTION_VIEW, Uri.parse(target))
        else -> null
    }

    /** The PendingIntent for one tap area. refreshAction is the widget's own redraw broadcast. */
    fun pendingFor(context: Context, target: String?, requestCode: Int, refreshAction: String): PendingIntent {
        val flags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        if (target == "refresh") {
            val refresh = Intent(context, AtlasCanvasWidgetProvider::class.java).setAction(refreshAction)
            return PendingIntent.getBroadcast(context, requestCode, refresh, flags)
        }
        val what = target?.removePrefix("system:")
        if (target != null && target.startsWith("system:") && what in IN_PLACE) {
            val act = Intent(context, AtlasCanvasWidgetProvider::class.java).setAction(ACTION_SYSTEM).putExtra(EXTRA_WHAT, what)
            return PendingIntent.getBroadcast(context, requestCode, act, flags)
        }
        val open = target?.let { runCatching { activityFor(context, it) }.getOrNull() } ?: atlasLink(context, "atlas://app/canvas")
        open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        return PendingIntent.getActivity(context, requestCode, open, flags)
    }

    /** Does a torch, music or volume action now (from the widget's broadcast). */
    fun actInPlace(context: Context, what: String?) {
        val audio = context.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
        when (what) {
            "torch" -> toggleTorch(context)
            "play_pause" -> mediaKey(audio, KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE)
            "next_track" -> mediaKey(audio, KeyEvent.KEYCODE_MEDIA_NEXT)
            "previous_track" -> mediaKey(audio, KeyEvent.KEYCODE_MEDIA_PREVIOUS)
            "volume_up" -> audio?.adjustStreamVolume(AudioManager.STREAM_MUSIC, AudioManager.ADJUST_RAISE, AudioManager.FLAG_SHOW_UI)
            "volume_down" -> audio?.adjustStreamVolume(AudioManager.STREAM_MUSIC, AudioManager.ADJUST_LOWER, AudioManager.FLAG_SHOW_UI)
            "mute" -> audio?.adjustStreamVolume(AudioManager.STREAM_MUSIC, AudioManager.ADJUST_TOGGLE_MUTE, AudioManager.FLAG_SHOW_UI)
        }
    }

    private fun mediaKey(audio: AudioManager?, code: Int) {
        if (audio == null) return
        val now = SystemClock.uptimeMillis()
        audio.dispatchMediaKeyEvent(KeyEvent(now, now, KeyEvent.ACTION_DOWN, code, 0))
        audio.dispatchMediaKeyEvent(KeyEvent(now, now, KeyEvent.ACTION_UP, code, 0))
    }

    /** Turns the torch on or off. The last state set from the widget is kept, so a torch turned off elsewhere needs two taps. */
    private fun toggleTorch(context: Context) {
        val camera = context.getSystemService(Context.CAMERA_SERVICE) as? CameraManager ?: return
        if (!context.packageManager.hasSystemFeature(PackageManager.FEATURE_CAMERA_FLASH)) return
        val id = runCatching {
            camera.cameraIdList.firstOrNull { camera.getCameraCharacteristics(it).get(CameraCharacteristics.FLASH_INFO_AVAILABLE) == true }
        }.getOrNull() ?: return
        val prefs = context.getSharedPreferences(AtlasCanvasWidgetProvider.PREFS, Context.MODE_PRIVATE)
        val on = !prefs.getBoolean(TORCH_KEY, false)
        runCatching { camera.setTorchMode(id, on) }.onSuccess { prefs.edit().putBoolean(TORCH_KEY, on).apply() }
    }

    /** Apps with a launcher icon, as JSON [{"label","package"}], sorted by name, for picking an app: tap. */
    fun launchableApps(context: Context): String {
        val pm = context.packageManager
        val main = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
        val apps = pm.queryIntentActivities(main, 0)
            .map { Pair(it.loadLabel(pm).toString(), it.activityInfo.packageName) }
            .distinctBy { it.second }
            .sortedBy { it.first.lowercase() }
        val out = org.json.JSONArray()
        for ((label, pkg) in apps) out.put(org.json.JSONObject().put("label", label).put("package", pkg))
        return out.toString()
    }
}
