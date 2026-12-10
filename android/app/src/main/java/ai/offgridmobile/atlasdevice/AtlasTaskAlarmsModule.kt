package ai.offgridmobile.atlasdevice

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import ai.offgridmobile.MainActivity
import ai.offgridmobile.R
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

/** Lets the app hand over the notifications to show for scheduled tasks. */
class AtlasTaskAlarmsModule(private val ctx: ReactApplicationContext) : ReactContextBaseJavaModule(ctx) {
    override fun getName() = "AtlasTaskAlarms"

    /** Replaces all alarms with the JSON list [{id, at, title, body}]. */
    @ReactMethod
    fun setAlarms(json: String, promise: Promise) {
        try {
            TaskAlarms.apply(ctx, TaskAlarms.parse(json))
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("TASK_ALARMS", e)
        }
    }

    @ReactMethod
    fun notificationsEnabled(promise: Promise) {
        promise.resolve(NotificationManagerCompat.from(ctx).areNotificationsEnabled())
    }

    /** Shows a notification now (live alerts, such as a new pull request). Tapping it opens Atlas. */
    @ReactMethod
    fun postAlert(id: String, title: String, body: String, promise: Promise) {
        try {
            val manager = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            if (Build.VERSION.SDK_INT >= 26) {
                manager.createNotificationChannel(NotificationChannel(ALERT_CHANNEL_ID, "Live alerts", NotificationManager.IMPORTANCE_DEFAULT))
            }
            val open = Intent(ctx, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
            val tap = PendingIntent.getActivity(ctx, id.hashCode(), open, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
            val notification = NotificationCompat.Builder(ctx, ALERT_CHANNEL_ID)
                .setSmallIcon(R.mipmap.ic_launcher)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(NotificationCompat.BigTextStyle().bigText(body))
                .setContentIntent(tap)
                .setAutoCancel(true)
                .build()
            manager.notify(id.hashCode(), notification)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("ALERT", e)
        }
    }

    companion object {
        const val ALERT_CHANNEL_ID = "atlas_live_alerts"
    }
}
