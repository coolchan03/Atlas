package ai.offgridmobile.atlasdevice

import android.Manifest
import android.app.ActivityManager
import android.app.AlarmManager
import android.app.Notification
import android.app.WallpaperManager
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.graphics.Bitmap
import android.media.AudioManager
import android.media.MediaMetadata
import android.media.session.PlaybackState
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.wifi.WifiManager
import android.os.BatteryManager
import android.os.Build
import android.provider.Settings
import android.telephony.TelephonyManager
import org.json.JSONArray
import org.json.JSONObject

/**
 * Reads the phone for the canvas widget's phone-state functions (see CanvasPhone.kt): battery, system state, memory, network,
 * what is playing and notifications. Only what needs no special permission is read, except: the Wi-Fi name needs location
 * access, and music and notifications need notification access. Without them those parts read as empty.
 */
object AtlasCanvasLive {
    private fun hex(color: Int): String = String.format("#%06X", color and 0xFFFFFF)

    private fun battery(context: Context): CanvasPhone.Battery {
        val app = context.applicationContext
        val manager = app.getSystemService(Context.BATTERY_SERVICE) as? BatteryManager
        val sticky = runCatching { app.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED)) }.getOrNull()
        val level = manager?.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY)?.takeIf { it in 0..100 }
            ?: sticky?.let { 100 * it.getIntExtra(BatteryManager.EXTRA_LEVEL, 0) / it.getIntExtra(BatteryManager.EXTRA_SCALE, 100).coerceAtLeast(1) } ?: 0
        val status = sticky?.getIntExtra(BatteryManager.EXTRA_STATUS, -1) ?: -1
        val charging = status == BatteryManager.BATTERY_STATUS_CHARGING || status == BatteryManager.BATTERY_STATUS_FULL
        val temp = sticky?.getIntExtra(BatteryManager.EXTRA_TEMPERATURE, Int.MIN_VALUE)?.takeIf { it != Int.MIN_VALUE }?.let { it / 10.0 }
        val volt = sticky?.getIntExtra(BatteryManager.EXTRA_VOLTAGE, Int.MIN_VALUE)?.takeIf { it > 0 }?.let { Math.round(it / 10.0) / 100.0 }
        val source = when (sticky?.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0) ?: 0) {
            BatteryManager.BATTERY_PLUGGED_AC -> "ac"
            BatteryManager.BATTERY_PLUGGED_USB -> "usb"
            BatteryManager.BATTERY_PLUGGED_WIRELESS -> "wireless"
            else -> ""
        }
        return CanvasPhone.Battery(level.toDouble(), charging, temp, volt, source)
    }

    private fun system(context: Context): Map<String, Any> {
        val out = HashMap<String, Any>()
        val night = context.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK
        out["dark"] = if (night == Configuration.UI_MODE_NIGHT_YES) 1.0 else 0.0
        val audio = context.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
        out["ringer"] = when (audio?.ringerMode) { AudioManager.RINGER_MODE_SILENT -> "silent"; AudioManager.RINGER_MODE_VIBRATE -> "vibrate"; else -> "normal" }
        runCatching { out["bright"] = Settings.System.getInt(context.contentResolver, Settings.System.SCREEN_BRIGHTNESS).toDouble() }
        val alarms = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager
        alarms?.nextAlarmClock?.triggerTime?.let { out["alarm"] = it.toDouble() }
        if (Build.VERSION.SDK_INT >= 27) runCatching {
            WallpaperManager.getInstance(context).getWallpaperColors(WallpaperManager.FLAG_SYSTEM)?.primaryColor?.toArgb()?.let { out["wpcolor"] = hex(it) }
        }
        return out
    }

    private fun memory(context: Context): Pair<Double, Double>? {
        val am = context.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager ?: return null
        val info = ActivityManager.MemoryInfo().also { am.getMemoryInfo(it) }
        return Pair(info.availMem.toDouble(), info.totalMem.toDouble())
    }

    private fun network(context: Context): Map<String, Any> {
        val out = HashMap<String, Any>()
        val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
        val caps = runCatching { cm?.getNetworkCapabilities(cm.activeNetwork) }.getOrNull()
        val wifi = caps?.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) == true
        out["wifi"] = if (wifi) 1.0 else 0.0
        out["type"] = when { caps == null -> "none"; wifi -> "wifi"; caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) -> "mobile"; else -> "other" }
        val wm = context.applicationContext.getSystemService(Context.WIFI_SERVICE) as? WifiManager
        @Suppress("DEPRECATION")
        val info = runCatching { wm?.connectionInfo }.getOrNull()
        out["wsig"] = if (wifi && info != null) WifiManager.calculateSignalLevel(info.rssi, 5).toDouble() else 0.0
        val located = context.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
        out["ssid"] = if (wifi && located) info?.ssid?.trim('"')?.takeIf { it != "<unknown ssid>" } ?: "" else ""
        if (Build.VERSION.SDK_INT >= 28) runCatching {
            (context.getSystemService(Context.TELEPHONY_SERVICE) as? TelephonyManager)?.signalStrength?.level?.let { out["csig"] = it.toDouble() }
        }
        out["air"] = Settings.Global.getInt(context.contentResolver, Settings.Global.AIRPLANE_MODE_ON, 0).toDouble()
        out["bt"] = Settings.Global.getInt(context.contentResolver, Settings.Global.BLUETOOTH_ON, 0).toDouble()
        return out
    }

    private fun appLabel(context: Context, pkg: String): String = runCatching {
        val pm = context.packageManager
        pm.getApplicationLabel(pm.getApplicationInfo(pkg, 0)).toString()
    }.getOrDefault(pkg)

    /** The average color of a picture, from a one-pixel copy. */
    private fun average(bitmap: Bitmap): String = runCatching {
        val one = Bitmap.createScaledBitmap(bitmap, 1, 1, true)
        hex(one.getPixel(0, 0)).also { if (one !== bitmap) one.recycle() }
    }.getOrDefault("")

    private fun media(context: Context): Map<String, Any>? {
        val c = AtlasCanvasListener.controllers(context).firstOrNull() ?: return null
        val meta = c.metadata
        val state = c.playbackState
        val out = HashMap<String, Any>()
        out["title"] = meta?.getString(MediaMetadata.METADATA_KEY_TITLE) ?: ""
        out["artist"] = meta?.getString(MediaMetadata.METADATA_KEY_ARTIST) ?: meta?.getString(MediaMetadata.METADATA_KEY_ALBUM_ARTIST) ?: ""
        out["album"] = meta?.getString(MediaMetadata.METADATA_KEY_ALBUM) ?: ""
        out["app"] = appLabel(context, c.packageName)
        out["state"] = when (state?.state) { PlaybackState.STATE_PLAYING, PlaybackState.STATE_BUFFERING -> "playing"; PlaybackState.STATE_PAUSED -> "paused"; else -> "stopped" }
        out["pos"] = ((state?.position ?: 0L) / 1000).toDouble()
        out["len"] = ((meta?.getLong(MediaMetadata.METADATA_KEY_DURATION) ?: 0L) / 1000).coerceAtLeast(0).toDouble()
        cover(context)?.let { out["color"] = average(it) }
        return out
    }

    /** The cover of what is playing, or null. */
    fun cover(context: Context): Bitmap? {
        val meta = AtlasCanvasListener.controllers(context).firstOrNull()?.metadata ?: return null
        return meta.getBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART) ?: meta.getBitmap(MediaMetadata.METADATA_KEY_ART)
    }

    private fun notes(context: Context): List<CanvasPhone.Note> = AtlasCanvasListener.notifications().take(20).map {
        val extras = it.notification.extras
        CanvasPhone.Note(
            appLabel(context, it.packageName), it.packageName,
            extras?.getCharSequence(Notification.EXTRA_TITLE)?.toString() ?: "",
            extras?.getCharSequence(Notification.EXTRA_TEXT)?.toString() ?: "",
        )
    }

    /** One reading of the phone, for one redraw. Only the parts named in `kinds` (clock, battery, media, notif, other) are read. */
    fun read(context: Context, kinds: Set<String> = setOf("battery", "media", "notif", "other")): CanvasPhone.Snap {
        val notes = if ("notif" in kinds) notes(context) else emptyList()
        return CanvasPhone.Snap(
            battery = battery(context),
            sys = if ("other" in kinds) system(context) else emptyMap(),
            mem = if ("other" in kinds) memory(context) else null,
            net = if ("other" in kinds) network(context) else emptyMap(),
            media = if ("media" in kinds) media(context) else null,
            notes = notes,
            noteCount = if ("notif" in kinds) AtlasCanvasListener.notifications().size else 0,
        )
    }

    private fun obj(map: Map<String, Any>?): JSONObject? = map?.let { m -> JSONObject().also { o -> m.forEach { (k, v) -> o.put(k, v) } } }

    /** The reading as JSON in the app's PhoneNow shape, for the designer's preview, with what each permission allows. */
    fun snapshot(context: Context): String {
        val s = read(context)
        val out = JSONObject()
        obj(s.sys)?.let { out.put("sys", it) }
        s.mem?.let { out.put("mem", JSONObject().put("free", it.first).put("total", it.second)) }
        obj(s.net)?.let { out.put("net", it) }
        obj(s.media)?.let { out.put("media", it) }
        val items = JSONArray()
        for (n in s.notes) items.put(JSONObject().put("app", n.app).put("pkg", n.pkg).put("title", n.title).put("text", n.text))
        out.put("notif", JSONObject().put("count", s.noteCount).put("items", items))
        out.put("access", JSONObject().put("notifications", AtlasCanvasListener.allowed(context)))
        return out.toString()
    }
}
