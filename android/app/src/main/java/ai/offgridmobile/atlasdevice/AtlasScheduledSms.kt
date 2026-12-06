package ai.offgridmobile.atlasdevice

import android.Manifest
import android.app.Activity
import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Telephony
import android.telephony.PhoneNumberUtils
import android.telephony.SmsManager
import android.telephony.TelephonyManager
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import ai.offgridmobile.MainActivity
import ai.offgridmobile.R
import com.facebook.react.bridge.*
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID

/** Explicitly approved, one-shot SMS jobs. Never retry a possibly submitted message. */
internal object ScheduledSms {
    private const val STORE = "atlas_sms_jobs"
    private const val LATE_MS = 30 * 60_000L
    private const val WATCH_MS = 7 * 24 * 3600_000L
    const val SEND = "ai.offgridmobile.atlas.SMS_SEND"
    const val RESULT = "ai.offgridmobile.atlas.SMS_RESULT"
    private fun prefs(c: Context) = c.getSharedPreferences(STORE, Context.MODE_PRIVATE)
    private fun rows(c: Context): MutableList<JSONObject> {
        val arr = JSONArray(prefs(c).getString("jobs", "[]"))
        return MutableList(arr.length()) { arr.getJSONObject(it) }
    }
    private fun save(c: Context, jobs: List<JSONObject>) {
        val arr = JSONArray()
        jobs.forEach { arr.put(it) }
        check(prefs(c).edit().putString("jobs", arr.toString()).commit()) { "Could not persist SMS schedule." }
    }
    private fun pending(c: Context, id: String, action: String, part: Int = -1): PendingIntent {
        val i = Intent(c, AtlasSmsAlarmReceiver::class.java).setAction(action)
            .setData(Uri.parse("atlas-sms://job/$id/$part"))
            .putExtra("id", id).putExtra("part", part)
        return PendingIntent.getBroadcast(c, 0, i, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    }
    private fun alarm(c: Context, id: String, at: Long) {
        (c.getSystemService(Context.ALARM_SERVICE) as AlarmManager).setAndAllowWhileIdle(
            AlarmManager.RTC_WAKEUP, at, pending(c, id, SEND))
    }
    private fun permission(c: Context, permission: String) =
        ContextCompat.checkSelfPermission(c, permission) == PackageManager.PERMISSION_GRANTED
    @Synchronized fun add(c: Context, to: String, body: String, at: Long, watch: Boolean, watchOnly: Boolean): String {
        val now = System.currentTimeMillis()
        check(to.matches(Regex("\\+[1-9][0-9]{6,14}"))) { "Use an international phone number starting with +." }
        if (!watchOnly) {
            check(permission(c, Manifest.permission.SEND_SMS)) { "SMS sending permission is required." }
            check(body.isNotBlank() && body.length <= 1000 && at in (now + 30_000)..(now + 30L * 86400000L)) {
                "Choose a valid message and time within the next 30 days."
            }
        }
        if (watch || watchOnly) check(permission(c, Manifest.permission.RECEIVE_SMS)) { "Incoming SMS permission is required." }
        val jobs = rows(c)
        val active = jobs.filter { it.optString("status") in listOf("pending", "sending", "watching") ||
            it.optLong("watchUntil") > now && !it.has("repliedAt") }
        check(active.size < 40) { "Too many active message jobs. Cancel older jobs first." }
        val keep = jobs.filter { it in active }.toMutableList()
        keep.addAll(jobs.filter { it !in active }.takeLast((100 - keep.size - 1).coerceAtLeast(0)))
        val id = UUID.randomUUID().toString()
        val job = JSONObject().put("id", id).put("to", to).put("at", if(watchOnly) now else at)
            .put("status", if(watchOnly) "watching" else "pending").put("watch", watch || watchOnly)
        if (watchOnly) job.put("watchFrom", now).put("watchUntil", now + WATCH_MS) else job.put("body", body)
        keep.add(job)
        save(c, keep)
        try { if (!watchOnly) alarm(c, id, at) }
        catch (e: Exception) { job.put("status", "failed").remove("body"); save(c, keep); throw e }
        return id
    }
    @Synchronized fun list(c: Context): String {
        val now = System.currentTimeMillis()
        val jobs = rows(c)
        var changed = false
        for (j in jobs) {
            if (j.optString("status") == "watching" && j.optLong("watchUntil") <= now) {
                j.put("status", "expired"); changed = true
            }
            if (j.optString("status") == "sending" && now - j.optLong("submittedAt") > 3600000L) {
                j.put("status", "unknown"); changed = true
            }
            if (j.optString("status") == "pending" && now - j.optLong("at") > LATE_MS) {
                j.put("status", "expired").remove("body"); changed = true
            }
        }
        if (changed) save(c, jobs)
        val arr = JSONArray()
        jobs.asReversed().forEach { arr.put(it) }
        return arr.toString()
    }
    @Synchronized fun remove(c: Context, id: String) {
        val jobs = rows(c)
        val job = jobs.find { it.optString("id") == id } ?: return
        check(job.optString("status") != "sending") { "The message has already been submitted." }
        (c.getSystemService(Context.ALARM_SERVICE) as AlarmManager).cancel(pending(c, id, SEND))
        save(c, jobs.filter { it !== job })
    }
    @Synchronized fun rearm(c: Context) {
        val now = System.currentTimeMillis()
        val jobs = rows(c)
        for (j in jobs.filter { it.optString("status") == "pending" }) {
            val at = j.getLong("at")
            if (now - at > LATE_MS) j.put("status", "expired").remove("body")
            else alarm(c, j.getString("id"), maxOf(now + 1000, at))
        }
        save(c, jobs)
    }
    @Synchronized fun send(c: Context, id: String) {
        val jobs = rows(c)
        val job = jobs.find { it.optString("id") == id } ?: return
        if (job.optString("status") != "pending") return
        val now = System.currentTimeMillis()
        val at = job.getLong("at")
        if (now < at) { alarm(c, id, at); return }
        if (now - at > LATE_MS || !permission(c, Manifest.permission.SEND_SMS)) {
            job.put("status", if(now-at>LATE_MS) "expired" else "failed").remove("body")
            save(c, jobs); notify(c, id, "Scheduled SMS not sent"); return
        }
        val body = job.getString("body")
        try {
            @Suppress("DEPRECATION")
            val manager = (if (Build.VERSION.SDK_INT >= 31) c.getSystemService(SmsManager::class.java) else SmsManager.getDefault())
                ?: error("SMS service unavailable.")
            val parts = manager.divideMessage(body)
            check(parts.isNotEmpty() && parts.size <= 12) { "Message has too many SMS segments." }
            // Persist before calling the carrier. An ambiguous crash must never cause a duplicate send.
            job.put("status", "sending").put("submittedAt", now).put("remaining", parts.size).put("ack", JSONArray()).remove("body")
            if (job.optBoolean("watch")) job.put("watchFrom", now).put("watchUntil", now + WATCH_MS)
            save(c, jobs)
            val callbacks = ArrayList<PendingIntent>()
            parts.indices.forEach { callbacks.add(pending(c,id,RESULT,it)) }
            manager.sendMultipartTextMessage(job.getString("to"), null, parts, callbacks, null)
        } catch (_: Exception) {
            job.put("status", "failed").remove("body")
            job.remove("watchUntil")
            save(c, jobs); notify(c,id,"Scheduled SMS failed")
        }
    }
    @Synchronized fun result(c: Context, id: String, part: Int, ok: Boolean) {
        val jobs = rows(c)
        val j = jobs.find { it.optString("id") == id && it.optString("status") == "sending" } ?: return
        if (!ok) {
            j.put("status", "failed"); j.remove("watchUntil")
            save(c,jobs); notify(c,id,"Scheduled SMS failed or was only partially sent"); return
        }
        val ack = j.getJSONArray("ack")
        if (part !in 0 until j.getInt("remaining") || (0 until ack.length()).any { ack.getInt(it) == part }) return
        ack.put(part)
        if (ack.length() >= j.getInt("remaining")) {
            j.put("status","sent").put("sentAt",System.currentTimeMillis())
            save(c,jobs); notify(c,id,"Scheduled SMS sent")
        } else save(c,jobs)
    }
    @Synchronized fun incoming(c: Context, origin: String?, now: Long) {
        if (origin.isNullOrBlank()) return
        val country = runCatching { (c.getSystemService(Context.TELEPHONY_SERVICE) as TelephonyManager).networkCountryIso.uppercase(java.util.Locale.ROOT) }.getOrDefault("")
        val number = if (origin.startsWith("+")) PhoneNumberUtils.normalizeNumber(origin)
            else if (country.length == 2) PhoneNumberUtils.formatNumberToE164(origin,country) else null
        if (number == null) return
        val jobs = rows(c)
        val matched = jobs.filter { it.optBoolean("watch") && it.optString("to") == number &&
            !it.has("repliedAt") && now >= it.optLong("watchFrom",Long.MAX_VALUE) && now <= it.optLong("watchUntil",0) &&
            it.optString("status") in listOf("watching","sending","sent","unknown") }
        if (matched.isEmpty()) return
        for (j in matched) {
            j.put("repliedAt",now)
            if (j.optString("status") == "watching") j.put("status","reply received")
        }
        save(c,jobs)
        notify(c,matched.first().getString("id"),"Expected SMS sender replied")
    }
    private fun notify(c: Context, id: String, title: String) {
        runCatching {
            val channel = "atlas_sms_updates"
            val manager = c.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            if (Build.VERSION.SDK_INT >= 26) manager.createNotificationChannel(NotificationChannel(channel,"Scheduled SMS updates",NotificationManager.IMPORTANCE_DEFAULT))
            val open = Intent(Intent.ACTION_VIEW, Uri.parse("atlas://app/schedule"),c,MainActivity::class.java)
            val tap = PendingIntent.getActivity(c,0,open,PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
            manager.notify(id.hashCode(),NotificationCompat.Builder(c,channel).setSmallIcon(R.mipmap.ic_launcher)
                .setContentTitle(title).setContentText("Open Atlas for details.").setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
                .setContentIntent(tap).setAutoCancel(true).build())
        }
    }
}
class AtlasSmsAlarmReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val id = intent.getStringExtra("id") ?: return
        runCatching {
            when (intent.action) {
                ScheduledSms.SEND -> ScheduledSms.send(context,id)
                ScheduledSms.RESULT -> ScheduledSms.result(context,id,intent.getIntExtra("part",-1),resultCode == Activity.RESULT_OK)
            }
        }
    }
}
class AtlasIncomingSmsReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Telephony.Sms.Intents.SMS_RECEIVED_ACTION) return
        runCatching {
            Telephony.Sms.Intents.getMessagesFromIntent(intent).mapNotNull { it.originatingAddress }.distinct()
                .forEach { ScheduledSms.incoming(context,it,System.currentTimeMillis()) }
        }
    }
}
class AtlasScheduledSmsModule(private val context: ReactApplicationContext):ReactContextBaseJavaModule(context) {
    override fun getName() = "AtlasScheduledSms"
    @ReactMethod fun list(p: Promise) { try {p.resolve(ScheduledSms.list(context))} catch(e:Exception){p.reject("SMS_LIST",e.message,e)} }
    @ReactMethod fun schedule(to:String,body:String,at:Double,watch:Boolean,p:Promise) {
        try {p.resolve(ScheduledSms.add(context,to,body,at.toLong(),watch,false))} catch(e:Exception){p.reject("SMS_SCHEDULE",e.message,e)}
    }
    @ReactMethod fun watch(to:String,p:Promise) {
        try {p.resolve(ScheduledSms.add(context,to,"",0,true,true))} catch(e:Exception){p.reject("SMS_WATCH",e.message,e)}
    }
    @ReactMethod fun remove(id:String,p:Promise) {
        try {ScheduledSms.remove(context,id);p.resolve(true)} catch(e:Exception){p.reject("SMS_REMOVE",e.message,e)}
    }
}
