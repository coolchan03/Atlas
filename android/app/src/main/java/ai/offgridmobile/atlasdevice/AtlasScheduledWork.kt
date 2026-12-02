package ai.offgridmobile.atlasdevice

import android.content.Context
import android.os.BatteryManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.os.UserManager
import androidx.work.Constraints
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import com.facebook.react.ReactApplication
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.common.LifecycleState
import com.facebook.react.jstasks.HeadlessJsTaskConfig
import com.facebook.react.jstasks.HeadlessJsTaskContext
import java.util.UUID
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger

/** Opt-in, bounded WorkManager execution. No background activity launch or exact-alarm privilege. */
internal object ScheduledAiWork {
    private const val PERIODIC = "atlas-background-periodic"
    private const val IMMEDIATE = "atlas-background-due"
    private fun prefs(context: Context) = context.getSharedPreferences("atlas_background_jobs", Context.MODE_PRIVATE)
    fun enabled(context: Context, kind: String): Boolean = prefs(context).getBoolean(kind, false)
    private fun constraints() = Constraints.Builder().setRequiresBatteryNotLow(true).setRequiresStorageNotLow(true).build()
    private var running: String? = null
    private var signal: CountDownLatch? = null
    @Synchronized fun claim(token: String, done: CountDownLatch): Boolean {
        if (running != null) return false
        running = token; signal = done; return true
    }
    @Synchronized fun valid(token: String) = running == token
    @Synchronized fun finish(token: String) {
        if (running == token) { running = null; signal?.countDown(); signal = null }
    }
    fun configure(c: Context, kind: String, on: Boolean) {
        require(kind == "tasks" || kind == "backup") { "Unknown background job type." }
        check(prefs(c).edit().putBoolean(kind, on).commit()) { "Could not save background preference." }
        val manager = WorkManager.getInstance(c)
        if (enabled(c, "tasks") || enabled(c, "backup")) {
            manager.enqueueUniquePeriodicWork(PERIODIC, ExistingPeriodicWorkPolicy.KEEP,
                PeriodicWorkRequestBuilder<AtlasScheduledWorker>(15, TimeUnit.MINUTES).setConstraints(constraints()).build())
        } else {
            manager.cancelUniqueWork(PERIODIC); manager.cancelUniqueWork(IMMEDIATE)
        }
    }
    fun due(c: Context) {
        if (!enabled(c, "tasks")) return
        WorkManager.getInstance(c).enqueueUniqueWork(IMMEDIATE, ExistingWorkPolicy.KEEP,
            OneTimeWorkRequestBuilder<AtlasScheduledWorker>().setConstraints(constraints()).build())
    }
}
class AtlasScheduledWorker(context: Context, params: WorkerParameters) : Worker(context, params) {
    private val token = UUID.randomUUID().toString()
    override fun doWork(): Result {
        val c = applicationContext
        if ((!ScheduledAiWork.enabled(c, "tasks") && !ScheduledAiWork.enabled(c, "backup")) ||
            !c.getSystemService(UserManager::class.java).isUserUnlocked) return Result.success()
        val host = (c as ReactApplication).reactHost ?: return Result.failure()
        if (host.lifecycleState == LifecycleState.RESUMED) return Result.success()
        val done = CountDownLatch(1)
        if (!ScheduledAiWork.claim(token, done)) return Result.success()
        val taskId = AtomicInteger(0)
        var taskContext: HeadlessJsTaskContext? = null
        val main = Handler(Looper.getMainLooper())
        var completed = false
        try {
            val start = host.start()
            if (!start.waitForCompletion(60, TimeUnit.SECONDS) || start.isFaulted() || start.isCancelled()) return Result.retry()
            val context = host.currentReactContext ?: return Result.retry()
            main.post {
                if (!ScheduledAiWork.valid(token) || isStopped) { done.countDown(); return@post }
                try {
                    val battery = c.getSystemService(BatteryManager::class.java)
                    val power = c.getSystemService(PowerManager::class.java)
                    val data = Arguments.createMap().apply {
                        putString("token", token)
                        putBoolean("tasks", ScheduledAiWork.enabled(c, "tasks"))
                        putBoolean("backup", ScheduledAiWork.enabled(c, "backup"))
                        putInt("battery", battery.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY))
                        putBoolean("charging", battery.isCharging)
                        putBoolean("hot", Build.VERSION.SDK_INT >= 29 && power.currentThermalStatus >= PowerManager.THERMAL_STATUS_SEVERE)
                    }
                    val tasks = HeadlessJsTaskContext.getInstance(context)
                    taskContext = tasks
                    taskId.set(tasks.startTask(HeadlessJsTaskConfig("AtlasScheduledWork", data, 480_000L, true)))
                } catch (_: Exception) { done.countDown() }
            }
            completed = done.await(8, TimeUnit.MINUTES)
            return if (completed && !isStopped) Result.success() else Result.retry()
        } catch (_: InterruptedException) { return Result.retry() }
        catch (_: Exception) { return Result.retry() }
        finally {
            ScheduledAiWork.finish(token)
            if (!completed || isStopped) main.post {
                val id = taskId.get()
                if (id > 0) taskContext?.let { if (it.isTaskRunning(id)) it.finishTask(id) }
            }
        }
    }
    override fun onStopped() {
        ScheduledAiWork.finish(token)
        super.onStopped()
    }
}
class AtlasBackgroundSchedulerModule(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
    override fun getName() = "AtlasBackgroundScheduler"
    @ReactMethod fun configure(kind: String, on: Boolean, promise: Promise) {
        try { ScheduledAiWork.configure(context, kind, on); promise.resolve(true) }
        catch (e: Exception) { promise.reject("BACKGROUND_CONFIG", e.message, e) }
    }
    @ReactMethod fun enabled(kind: String, promise: Promise) { promise.resolve(ScheduledAiWork.enabled(context, kind)) }
    @ReactMethod fun valid(token: String, kind: String, promise: Promise) {
        promise.resolve(ScheduledAiWork.valid(token) && ScheduledAiWork.enabled(context, kind))
    }
    @ReactMethod fun complete(token: String, promise: Promise) { ScheduledAiWork.finish(token); promise.resolve(true) }
}
