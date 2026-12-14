package ai.offgridmobile.atlasdevice

import android.app.PendingIntent
import android.content.ComponentName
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
 * What a tap on the canvas widget does. The kinds match src/widgets/canvas/canvasTaps.ts, which checks every target before it is
 * saved; the phone checks again here, and anything else opens the Canvas widget page in Atlas. Torch, music, volume, switches,
 * broadcasts and redraws act in place through a broadcast to the widget; the rest open an app, a link or a settings page.
 * Links into another app never reach Atlas's own screens, and never pass file or content addresses.
 */
object AtlasCanvasTaps {
    const val ACTION_SYSTEM = "ai.offgridmobile.atlas.CANVAS_SYSTEM"
    const val ACTION_GLOBAL = "ai.offgridmobile.atlas.CANVAS_GLOBAL"
    const val ACTION_BROADCAST = "ai.offgridmobile.atlas.CANVAS_BROADCAST"
    const val ACTION_NOTHING = "ai.offgridmobile.atlas.CANVAS_NOTHING"
    const val EXTRA_WHAT = "what"
    const val EXTRA_WIDGET = "widget"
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
    private val SETTINGS_INTENT = Regex("^intent:android\\.settings\\.[A-Z_]{2,60}$")
    private val ACTIVITY = Regex("^activity:([a-zA-Z][\\w.]*)/([\\w.$]+)$")
    private val BROADCAST = Regex("^broadcast:([a-zA-Z][\\w.]{2,150})$")
    private val GLOBAL_TAP = Regex("^(toggle|cycle):[a-zA-Z]\\w{0,23}$|^set:[a-zA-Z]\\w{0,23}=.{0,200}$")
    private val INTENT_URI = Regex("^intent://[^\\s\"'<>]*#Intent;[^\\s\"'<>]*end$")
    private val SCHEME = Regex("^([a-z][a-z0-9+.-]{1,30}):[^\\s\"'<>]{1,500}$")
    private val BLOCKED_SCHEMES = setOf("file", "content", "javascript", "data", "about", "atlas")
    private val OWN_SCHEMES = setOf("intent", "https", "http", "app", "system", "tel", "geo", "ask", "run", "activity", "broadcast", "shuffle", "toggle", "cycle", "set")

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

    /** True when an intent would reach Atlas itself or carry a file: those only go through atlas:// links. */
    private fun unsafe(context: Context, intent: Intent): Boolean {
        val own = context.packageName
        val scheme = intent.data?.scheme?.lowercase()
        return intent.`package` == own || intent.component?.packageName == own || scheme in BLOCKED_SCHEMES ||
            intent.clipData != null || intent.selector != null
    }

    /** An intent:// link with only what an outside link may carry: no reach into Atlas, no file grants, no picked-in extras that open files. */
    private fun intentLink(context: Context, target: String): Intent? {
        if (!INTENT_URI.matches(target) || target.length > 600) return null
        val intent = runCatching { Intent.parseUri(target, Intent.URI_INTENT_SCHEME) }.getOrNull() ?: return null
        intent.selector = null
        intent.flags = 0
        if (unsafe(context, intent)) return null
        return intent
    }

    /** Another app's screen, by package and class. Atlas's own screens are reached through atlas:// links only. */
    private fun activity(context: Context, target: String): Intent? {
        val m = ACTIVITY.matchEntire(target) ?: return null
        val (pkg, cls) = m.destructured
        if (pkg == context.packageName) return null
        val full = if (cls.startsWith(".")) pkg + cls else cls
        return Intent(Intent.ACTION_MAIN).setComponent(ComponentName(pkg, full))
    }

    private fun deepLink(context: Context, target: String): Intent? {
        val scheme = SCHEME.matchEntire(target)?.groupValues?.get(1) ?: return null
        if (scheme in BLOCKED_SCHEMES || scheme in OWN_SCHEMES) return null
        return Intent(Intent.ACTION_VIEW, Uri.parse(target)).takeUnless { unsafe(context, it) }
    }

    /** The screen a tap opens, or null when the tap acts in place, is not allowed, or names an app that is not installed. */
    private fun activityFor(context: Context, target: String): Intent? = when {
        target.startsWith("https://") || target.startsWith("http://") -> Intent(Intent.ACTION_VIEW, Uri.parse(target))
        target.startsWith("atlas://app/") -> atlasLink(context, target)
        target.startsWith("ask:") -> atlasLink(context, "atlas://app/ask?q=" + Uri.encode(target.removePrefix("ask:")))
        target.startsWith("run:") -> atlasLink(context, "atlas://app/run?task=" + Uri.encode(target.removePrefix("run:")))
        target.startsWith("app:") -> target.removePrefix("app:").takeIf { PACKAGE.matches(it) && it != context.packageName }
            ?.let { context.packageManager.getLaunchIntentForPackage(it) }
        target.startsWith("system:") -> systemActivity(target.removePrefix("system:"))
        target.startsWith("intent://") -> intentLink(context, target)
        target.startsWith("intent:") -> target.takeIf { SETTINGS_INTENT.matches(it) }?.let { Intent(it.removePrefix("intent:")) }
        target.startsWith("tel:") -> Intent(Intent.ACTION_DIAL, Uri.parse(target))
        target.startsWith("geo:") -> Intent(Intent.ACTION_VIEW, Uri.parse(target))
        target.startsWith("activity:") -> activity(context, target)
        target.startsWith("shuffle:https://") -> Intent(context, AtlasCanvasShuffle::class.java).setData(Uri.parse(target.removePrefix("shuffle:")))
        else -> deepLink(context, target)
    }

    private fun toWidget(context: Context, action: String): Intent = Intent(context, AtlasCanvasTapReceiver::class.java).setAction(action)

    /** The PendingIntent for one tap area of one widget. refreshAction is the widget's own redraw broadcast. */
    fun pendingFor(context: Context, target: String?, requestCode: Int, widgetId: Int, refreshAction: String): PendingIntent {
        val flags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        val broadcast = when {
            target == "none" -> toWidget(context, ACTION_NOTHING)
            target == "refresh" || target == "update" -> toWidget(context, refreshAction).putExtra(EXTRA_WHAT, target).putExtra(EXTRA_WIDGET, widgetId)
            target != null && GLOBAL_TAP.matches(target) -> toWidget(context, ACTION_GLOBAL).putExtra(EXTRA_WHAT, target).putExtra(EXTRA_WIDGET, widgetId)
            target != null && BROADCAST.matches(target) -> toWidget(context, ACTION_BROADCAST).putExtra(EXTRA_WHAT, target.removePrefix("broadcast:"))
            target != null && target.startsWith("system:") && target.removePrefix("system:") in IN_PLACE ->
                toWidget(context, ACTION_SYSTEM).putExtra(EXTRA_WHAT, target.removePrefix("system:"))
            else -> null
        }
        if (broadcast != null) return PendingIntent.getBroadcast(context, requestCode, broadcast, flags)
        val open = target?.let { runCatching { activityFor(context, it) }.getOrNull() } ?: atlasLink(context, "atlas://app/canvas")
        open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        return PendingIntent.getActivity(context, requestCode, open, flags)
    }

    /** Sends a broadcast other apps (Tasker, MacroDroid) can catch: just the action, never to Atlas or a system action. */
    fun sendBroadcast(context: Context, action: String?) {
        if (action == null || !Regex("^[a-zA-Z][\\w.]{2,150}$").matches(action)) return
        if (action.startsWith("android.") || action.startsWith(context.packageName) || action.startsWith("com.android.")) return
        runCatching { context.sendBroadcast(Intent(action)) }
    }

    /** Works out a switch tap on a widget's own values: toggle flips 1 and 0, cycle steps through a list, set sets one. */
    fun applyGlobal(values: MutableMap<String, String>, lists: Map<String, List<String>>, tap: String) {
        val (kind, rest) = tap.split(":", limit = 2).let { Pair(it[0], it.getOrElse(1) { "" }) }
        when (kind) {
            "toggle" -> values[rest] = if (CanvasFormula.truthy(values[rest] ?: "")) "0" else "1"
            "cycle" -> {
                val options = lists[rest].orEmpty()
                if (options.isNotEmpty()) values[rest] = options[(options.indexOf(values[rest]) + 1) % options.size]
            }
            "set" -> {
                val (name, value) = rest.split("=", limit = 2).let { Pair(it[0], it.getOrElse(1) { "" }) }
                values[name] = value
            }
        }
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
        val prefs = context.getSharedPreferences(AtlasCanvasStore.PREFS, Context.MODE_PRIVATE)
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
