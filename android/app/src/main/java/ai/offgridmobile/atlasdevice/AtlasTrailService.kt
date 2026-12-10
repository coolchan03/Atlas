package ai.offgridmobile.atlasdevice

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Build
import android.os.Bundle
import android.os.IBinder
import android.os.Looper
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import ai.offgridmobile.MainActivity
import ai.offgridmobile.R
import com.facebook.react.bridge.*
import org.json.JSONArray
import org.json.JSONObject

/** User-started foreground GPS recorder. Its private snapshot survives a JS reload. */
private object TrailJournal {
    private const val PREF = "atlas_native_trail"
    private const val KEY = "snapshot"
    @Volatile var requested = false
    private fun prefs(c: Context) = c.getSharedPreferences(PREF, Context.MODE_PRIVATE)
    @Synchronized fun read(c: Context): JSONObject? =
        prefs(c).getString(KEY, null)?.let { runCatching { JSONObject(it) }.getOrNull() }
    private fun save(c: Context, value: JSONObject) {
        prefs(c).edit().putString(KEY, value.toString()).apply()
    }
    @Synchronized fun begin(c: Context, id: String) {
        check(!requested) { "A trail is already recording." }
        check(read(c) == null) { "Recover the previous trail before starting a new one." }
        save(c, JSONObject().put("id", id).put("startedAt", System.currentTimeMillis()).put("points", JSONArray()))
        requested = true
    }
    @Synchronized fun finish(c: Context, expectedId: String? = null) {
        val s = read(c)
        if (expectedId != null && s?.optString("id") != expectedId) return
        requested = false
        if (s == null) return
        if (!s.has("endedAt")) save(c, s.put("endedAt", System.currentTimeMillis()))
    }
    @Synchronized fun snapshot(c: Context): String? {
        val s = read(c) ?: return null
        if (!requested && !s.has("endedAt")) {
            val points = s.getJSONArray("points")
            val last = if (points.length() > 0) points.getJSONObject(points.length()-1).getLong("t") else s.getLong("startedAt")
            s.put("endedAt", last)
            save(c, s)
        }
        return s.toString()
    }
    @Synchronized fun clear(c: Context, id: String) {
        if (!requested && read(c)?.optString("id") == id) prefs(c).edit().remove(KEY).apply()
    }
    @Synchronized fun add(c: Context, l: Location, expectedId: String?) {
        if (!requested || !l.hasAccuracy() || !l.accuracy.isFinite() || l.accuracy < 0 || l.accuracy > 40 ||
            !l.latitude.isFinite() || !l.longitude.isFinite() || kotlin.math.abs(l.latitude) > 90 ||
            kotlin.math.abs(l.longitude) > 180) return
        val s = read(c) ?: return
        if (expectedId == null || s.optString("id") != expectedId) return
        if (l.time < s.optLong("startedAt") || l.time > System.currentTimeMillis() + 60_000) return
        var points = s.getJSONArray("points")
        if (points.length() > 0) {
            val last = points.getJSONObject(points.length()-1)
            val distance = FloatArray(1)
            Location.distanceBetween(last.getDouble("lat"), last.getDouble("lon"), l.latitude, l.longitude, distance)
            if (l.time <= last.getLong("t") || distance[0] < 8) return
        }
        val point = JSONObject().put("lat", l.latitude).put("lon", l.longitude).put("t", l.time)
        if (l.hasAltitude() && l.altitude.isFinite() && l.altitude > -999) point.put("alt", l.altitude)
        points.put(point)
        if (points.length() > 4000) {
            val smaller = JSONArray()
            for (i in 0 until points.length()) if (i % 2 == 0 || i == points.length()-1) smaller.put(points.getJSONObject(i))
            points = smaller
        }
        save(c, s.put("points", points))
    }
}

class AtlasTrailModule(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
    override fun getName() = "AtlasTrail"
    @ReactMethod fun start(id: String, promise: Promise) {
        try {
            check(context.currentActivity != null) { "Open Atlas before starting a trail." }
            check(ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED) {
                "Precise location permission is required for recording."
            }
            val lm = context.getSystemService(Context.LOCATION_SERVICE) as LocationManager
            check(lm.isProviderEnabled(LocationManager.GPS_PROVIDER)) { "Turn on GPS before starting a trail." }
            TrailJournal.begin(context, id)
            try { ContextCompat.startForegroundService(context, Intent(context, AtlasTrailService::class.java)) }
            catch (e: Exception) { TrailJournal.finish(context); throw e }
            promise.resolve(true)
        } catch (e: Exception) { promise.reject("TRAIL_START", e.message, e) }
    }
    @ReactMethod fun snapshot(promise: Promise) { promise.resolve(TrailJournal.snapshot(context)) }
    @ReactMethod fun stop(promise: Promise) {
        TrailJournal.finish(context)
        context.stopService(Intent(context, AtlasTrailService::class.java))
        promise.resolve(TrailJournal.snapshot(context))
    }
    @ReactMethod fun clear(id: String, promise: Promise) { TrailJournal.clear(context, id); promise.resolve(true) }
}

class AtlasTrailService : Service(), LocationListener {
    private lateinit var manager: LocationManager
    private var owner: String? = null
    override fun onBind(intent: Intent?): IBinder? = null
    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == "stop") {
            TrailJournal.finish(this)
            stopSelf()
            return START_NOT_STICKY
        }
        if (!TrailJournal.requested) { stopSelf(); return START_NOT_STICKY }
        owner = TrailJournal.read(this)?.optString("id")
        try {
            val channel = "atlas_trail"
            if (Build.VERSION.SDK_INT >= 26) {
                getSystemService(NotificationManager::class.java).createNotificationChannel(
                    NotificationChannel(channel, "Trail recording", NotificationManager.IMPORTANCE_LOW))
            }
            val open = PendingIntent.getActivity(this, 8101, Intent(this, MainActivity::class.java),
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
            val stop = PendingIntent.getService(this, 8102, Intent(this, AtlasTrailService::class.java).setAction("stop"),
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
            val notification = NotificationCompat.Builder(this, channel).setSmallIcon(R.mipmap.ic_launcher)
                .setContentTitle("Atlas is recording your trail").setContentText("GPS recording continues with the screen off.")
                .setContentIntent(open).setOngoing(true).setOnlyAlertOnce(true).addAction(0, "Stop", stop).build()
            ServiceCompat.startForeground(this, 8100, notification,
                if (Build.VERSION.SDK_INT >= 29) ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION else 0)
            manager = getSystemService(Context.LOCATION_SERVICE) as LocationManager
            manager.removeUpdates(this)
            manager.requestLocationUpdates(LocationManager.GPS_PROVIDER, 5000L, 5f, this, Looper.getMainLooper())
        } catch (e: Exception) { owner?.let { TrailJournal.finish(this, it) }; stopSelf() }
        return START_NOT_STICKY
    }
    override fun onLocationChanged(location: Location) { TrailJournal.add(this, location, owner) }
    override fun onProviderDisabled(provider: String) { owner?.let { TrailJournal.finish(this, it) }; stopSelf() }
    override fun onProviderEnabled(provider: String) {}
    @Deprecated("Deprecated in Android") override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) {}
    override fun onDestroy() {
        if (::manager.isInitialized) manager.removeUpdates(this)
        owner?.let { TrailJournal.finish(this, it) }
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
        super.onDestroy()
    }
}
