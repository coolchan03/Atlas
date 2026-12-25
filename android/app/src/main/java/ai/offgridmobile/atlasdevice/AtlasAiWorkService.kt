package ai.offgridmobile.atlasdevice

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.app.ServiceCompat
import ai.offgridmobile.MainActivity
import ai.offgridmobile.R

/**
 * Keeps local AI inference alive while the app is backgrounded or the display turns off.
 * This service owns only the inference lifetime and a partial CPU wake lock while explicit AI work is active.
 * Durable job identity, status and progress live in AtlasWorkJobs (SharedPreferences) and the app's long-run
 * store, outside this service (audit AG-010). START_NOT_STICKY means Android does not restart inference after
 * process death; a saved job is shown as interrupted and resumes only from the durable state when the app opens.
 * Force stop, reboot, Doze and notification permission changes can stop work; the notification says when the
 * Stop button is hidden because notifications are off.
 */
class AtlasAiWorkService : Service() {
    companion object {
        const val ACTION_START = "ai.offgridmobile.atlas.AI_WORK_START"
        const val ACTION_UPDATE = "ai.offgridmobile.atlas.AI_WORK_UPDATE"
        const val ACTION_STOP = "ai.offgridmobile.atlas.AI_WORK_STOP"
        const val EXTRA_LABEL = "label"
        const val EXTRA_JOB_ID = "jobId"
        const val EXTRA_PROGRESS = "progress"
        const val EXTRA_STEP = "step"
        const val EXTRA_TOTAL_STEPS = "totalSteps"
        private const val CHANNEL_ID = "atlas_ai_work"
        private const val NOTIFICATION_ID = 8042

        /** True only while the foreground notification is showing; used to update it without starting a new service. */
        @Volatile var active: Boolean = false
    }

    private var wakeLock: PowerManager.WakeLock? = null
    private var activeJobId: String? = null
    private var activeLabel: String = "Local AI response in progress"
    private var activeProgress: String = ""
    private var activeStep: Int = 0
    private var activeTotalSteps: Int = 0

    override fun onCreate() {
        super.onCreate()
        createNotificationChannel()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        // Never start inference without an explicit start/update intent from the app.
        if (intent == null) {
            stopSelf()
            return START_NOT_STICKY
        }
        if (intent.action == ACTION_STOP) {
            stopAiWork("paused", "Stopped from the notification. Check the saved job before resuming.")
            return START_NOT_STICKY
        }
        if (intent?.action == ACTION_UPDATE && !active) {
            stopSelf()
            return START_NOT_STICKY
        }

        val saved = readSaved(intent)
        if (intent?.action != ACTION_UPDATE) {
            activeJobId = intent?.getStringExtra(EXTRA_JOB_ID)?.takeIf { it.isNotBlank() } ?: saved?.jobId
            activeLabel = intent?.getStringExtra(EXTRA_LABEL)?.takeIf { it.isNotBlank() }
                ?: saved?.title
                ?: "Local AI response in progress"
            activeProgress = intent?.getStringExtra(EXTRA_PROGRESS) ?: saved?.progress ?: ""
            activeStep = intent?.getIntExtra(EXTRA_STEP, 0)?.takeIf { it > 0 } ?: saved?.step ?: 0
            activeTotalSteps = intent?.getIntExtra(EXTRA_TOTAL_STEPS, 0)?.takeIf { it > 0 } ?: saved?.totalSteps ?: 0
        } else {
            updateFromIntent(intent, saved)
        }
        val notification = buildNotification()

        if (intent?.action == ACTION_UPDATE && active) {
            NotificationManagerCompat.from(this).notify(NOTIFICATION_ID, notification)
            return START_NOT_STICKY
        }

        if (Build.VERSION.SDK_INT >= 34) {
            ServiceCompat.startForeground(
                this,
                NOTIFICATION_ID,
                notification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE,
            )
        } else {
            startForeground(NOTIFICATION_ID, notification)
        }
        active = true
        acquireCpuWakeLock()
        return START_NOT_STICKY
    }

    private fun readSaved(intent: Intent?): AtlasWorkJobs.WorkJob? {
        val jobId = intent?.getStringExtra(EXTRA_JOB_ID)?.takeIf { it.isNotBlank() }
        return AtlasWorkJobs.find(this, jobId)
    }

    private fun updateFromIntent(intent: Intent, saved: AtlasWorkJobs.WorkJob?) {
        val jobId = intent.getStringExtra(EXTRA_JOB_ID)?.takeIf { it.isNotBlank() }
        val current = if (jobId != null) AtlasWorkJobs.find(this, jobId) else saved
        if (jobId != null) activeJobId = jobId
        activeLabel = intent.getStringExtra(EXTRA_LABEL)?.takeIf { it.isNotBlank() } ?: current?.title ?: activeLabel
        activeProgress = intent.getStringExtra(EXTRA_PROGRESS) ?: current?.progress ?: activeProgress
        activeStep = intent.getIntExtra(EXTRA_STEP, 0).takeIf { it > 0 } ?: current?.step ?: activeStep
        activeTotalSteps = intent.getIntExtra(EXTRA_TOTAL_STEPS, 0).takeIf { it > 0 } ?: current?.totalSteps ?: activeTotalSteps
    }

    override fun onTaskRemoved(rootIntent: Intent?) {
        // Swiping Atlas away can stop this process at any moment. Keep the saved job and mark it interrupted;
        // never claim inference continued or resume an uncertain step automatically.
        markActiveJob("interrupted", "The app was removed while inference was active. Check the saved job before resuming.")
        stopForegroundAndLock()
        stopSelf()
        super.onTaskRemoved(rootIntent)
    }

    override fun onDestroy() {
        if (activeJobId != null) {
            val job = AtlasWorkJobs.find(this, activeJobId)
            if (job?.status == "running") {
                AtlasWorkJobs.markStatus(
                    this,
                    activeJobId,
                    "interrupted",
                    "Inference stopped. Check the saved job before resuming.",
                )
            }
        }
        active = false
        releaseCpuWakeLock()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    private fun markActiveJob(status: String, note: String) {
        val jobId = activeJobId ?: return
        if (AtlasWorkJobs.find(this, jobId) != null) AtlasWorkJobs.markStatus(this, jobId, status, note)
    }

    private fun stopForegroundAndLock() {
        active = false
        releaseCpuWakeLock()
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
    }

    private fun stopAiWork(status: String, note: String) {
        markActiveJob(status, note)
        stopForegroundAndLock()
        stopSelf()
    }

    private fun acquireCpuWakeLock() {
        if (wakeLock?.isHeld == true) return
        val power = getSystemService(Context.POWER_SERVICE) as PowerManager
        wakeLock = power.newWakeLock(
            PowerManager.PARTIAL_WAKE_LOCK,
            "Atlas:LocalAiInference",
        ).apply {
            setReferenceCounted(false)
            acquire()
        }
    }

    private fun releaseCpuWakeLock() {
        wakeLock?.let {
            if (it.isHeld) it.release()
        }
        wakeLock = null
    }

    private fun progressLine(): String {
        if (activeProgress.isNotBlank()) {
            return if (activeTotalSteps > 0) {
                "${activeStep.coerceAtMost(activeTotalSteps)} of $activeTotalSteps done · $activeProgress"
            } else {
                activeProgress
            }
        }
        return if (activeTotalSteps > 0) "${activeStep.coerceAtMost(activeTotalSteps)} of $activeTotalSteps done" else ""
    }

    private fun buildNotification(): android.app.Notification {
        val openApp = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            if (!activeJobId.isNullOrBlank()) putExtra(EXTRA_JOB_ID, activeJobId)
        }
        val pending = PendingIntent.getActivity(
            this,
            0,
            openApp,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val stopIntent = Intent(this, AtlasAiWorkService::class.java).apply {
            action = ACTION_STOP
            if (!activeJobId.isNullOrBlank()) putExtra(EXTRA_JOB_ID, activeJobId)
        }
        val stopPending = PendingIntent.getService(
            this,
            NOTIFICATION_ID + 1,
            stopIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val notificationsOn = NotificationManagerCompat.from(this).areNotificationsEnabled()
        val lines = ArrayList<String>()
        lines.add("Atlas is working")
        val progress = progressLine()
        if (progress.isNotBlank()) lines.add(progress)
        if (!activeJobId.isNullOrBlank()) lines.add("Job ${activeJobId.take(12)}")
        if (!notificationsOn) lines.add("Notifications are off, so the Stop button is hidden")
        val body = lines.joinToString(" · ")
        val title = activeLabel.take(80).ifBlank { "Atlas is working" }
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setContentIntent(pending)
            .addAction(android.R.drawable.ic_menu_close_clear_cancel, "Stop", stopPending)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .build()
    }

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val channel = NotificationChannel(
            CHANNEL_ID,
            "Local AI activity",
            NotificationManager.IMPORTANCE_LOW,
        ).apply {
            description = "Keeps an on-device AI response running when Atlas is in the background. Stop pauses the saved job for you to check and resume in the app."
            setShowBadge(false)
        }
        getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
    }
}
