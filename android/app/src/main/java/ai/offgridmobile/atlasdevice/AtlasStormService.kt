package ai.offgridmobile.atlasdevice

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import ai.offgridmobile.MainActivity
import ai.offgridmobile.R
import com.facebook.react.bridge.*
import org.json.JSONArray
import org.json.JSONObject

private object StormHistory {
    const val HOUR = 3600000L
    private const val SAMPLE_MS = 600000L
    @Volatile var running = false
    private fun prefs(c: Context) = c.getSharedPreferences("atlas_storm", Context.MODE_PRIVATE)
    @Synchronized fun samples(c: Context): JSONArray =
        runCatching { JSONArray(prefs(c).getString("samples", "[]")) }.getOrDefault(JSONArray())
    @Synchronized fun clear(c: Context) {
        prefs(c).edit().remove("samples").remove("lastAlert").apply()
    }
    @Synchronized fun record(c: Context, at: Long, pressure: Double): Boolean {
        if (!running || !pressure.isFinite() || pressure !in 300.0..1100.0) return false
        val old = samples(c)
        val latest = old.optJSONObject(old.length()-1)
        if (latest != null && at - latest.optLong("at") in 0 until SAMPLE_MS) return false
        val kept = JSONArray()
        var baseline: JSONObject? = null
        for (i in 0 until old.length()) {
            val item = old.getJSONObject(i)
            val time = item.getLong("at")
            if (time in (at - 72 * HOUR)..at) kept.put(item)
            if (time in (at - HOUR)..(at - 40 * 60000L) && baseline == null) baseline = item
        }
        kept.put(JSONObject().put("at", at).put("hpa", pressure))
        val store = prefs(c)
        val edit = store.edit().putString("samples", kept.toString())
        // A falling raw pressure is only a signal: altitude changes can cause it too.
        val prior = baseline
        val alert = prior != null && kept.length() >= 4 &&
            prior.getDouble("hpa") - pressure >= 2.5 &&
            at - store.getLong("lastAlert", 0L) >= HOUR
        if (alert) edit.putLong("lastAlert", at)
        edit.apply()
        return alert
    }
}

class AtlasStormModule(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
    override fun getName() = "AtlasStorm"
    @ReactMethod fun start(promise: Promise) {
        try {
            check(context.currentActivity != null) { "Open Atlas to enable pressure monitoring." }
            val sensors = context.getSystemService(Context.SENSOR_SERVICE) as SensorManager
            check(sensors.getDefaultSensor(Sensor.TYPE_PRESSURE) != null) { "This phone has no barometer." }
            StormHistory.running = true
            try { ContextCompat.startForegroundService(context, Intent(context, AtlasStormService::class.java)) }
            catch (e: Exception) { StormHistory.running = false; throw e }
            promise.resolve(true)
        } catch (e: Exception) { promise.reject("STORM_START", e.message, e) }
    }
    @ReactMethod fun stop(promise: Promise) {
        StormHistory.running = false
        context.stopService(Intent(context, AtlasStormService::class.java))
        promise.resolve(true)
    }
    @ReactMethod fun snapshot(promise: Promise) {
        promise.resolve(JSONObject().put("running", StormHistory.running).put("samples", StormHistory.samples(context)).toString())
    }
    @ReactMethod fun clear(promise: Promise) { StormHistory.clear(context); promise.resolve(true) }
}

class AtlasStormService : Service(), SensorEventListener {
    private lateinit var sensors: SensorManager
    private var wake: PowerManager.WakeLock? = null
    private val monitorChannel = "atlas_storm_monitor"
    private val alertChannel = "atlas_storm_alerts"
    override fun onBind(intent: Intent?): IBinder? = null
    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == "stop" || !StormHistory.running) {
            StormHistory.running = false
            stopSelf()
            return START_NOT_STICKY
        }
        try {
            if (Build.VERSION.SDK_INT >= 26) {
                val nm = getSystemService(NotificationManager::class.java)
                nm.createNotificationChannel(NotificationChannel(monitorChannel, "Pressure monitoring", NotificationManager.IMPORTANCE_LOW))
                nm.createNotificationChannel(NotificationChannel(alertChannel, "Pressure change alerts", NotificationManager.IMPORTANCE_HIGH))
            }
            val open = PendingIntent.getActivity(this, 8110, Intent(this, MainActivity::class.java),
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
            val stop = PendingIntent.getService(this, 8111, Intent(this, AtlasStormService::class.java).setAction("stop"),
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
            val ongoing = NotificationCompat.Builder(this, monitorChannel).setSmallIcon(R.mipmap.ic_launcher)
                .setContentTitle("Atlas pressure monitoring").setContentText("Barometer recording is active. Stop when no longer needed.")
                .setContentIntent(open).setOngoing(true).setSilent(true).addAction(0, "Stop", stop).build()
            ServiceCompat.startForeground(this, 8112, ongoing,
                if (Build.VERSION.SDK_INT >= 34) ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE else 0)
            sensors = getSystemService(Context.SENSOR_SERVICE) as SensorManager
            sensors.unregisterListener(this)
            val sensor = sensors.getDefaultSensor(Sensor.TYPE_PRESSURE) ?: error("No barometer")
            check(sensors.registerListener(this, sensor, 10000000)) { "Barometer unavailable." }
            if (wake?.isHeld != true) {
                wake = (getSystemService(Context.POWER_SERVICE) as PowerManager)
                    .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "Atlas:PressureMonitoring")
                    .apply { setReferenceCounted(false); acquire() }
            }
        } catch (e: Exception) { StormHistory.running = false; stopSelf() }
        return START_NOT_STICKY
    }
    override fun onSensorChanged(event: SensorEvent) {
        if (!StormHistory.record(this, System.currentTimeMillis(), event.values.firstOrNull()?.toDouble() ?: return)) return
        val alert = NotificationCompat.Builder(this, alertChannel).setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle("Rapid pressure drop detected")
            .setContentText("Elevation changes can also cause this. Check official weather alerts.")
            .setStyle(NotificationCompat.BigTextStyle().bigText("Your barometer recorded a rapid drop. This may reflect weather or a change in altitude. Check official weather alerts; do not rely on this as a forecast."))
            .setAutoCancel(true).build()
        runCatching { getSystemService(NotificationManager::class.java).notify(8113, alert) }
    }
    override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) {}
    override fun onDestroy() {
        StormHistory.running = false
        if (::sensors.isInitialized) sensors.unregisterListener(this)
        wake?.let { if (it.isHeld) it.release() }
        wake = null
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
        super.onDestroy()
    }
}
