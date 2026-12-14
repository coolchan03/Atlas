package ai.offgridmobile.atlasdevice

import android.content.Context
import android.os.Handler
import android.os.Looper
import android.os.UserManager
import androidx.work.Constraints
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import com.facebook.react.ReactApplication
import com.facebook.react.bridge.Arguments
import com.facebook.react.common.LifecycleState
import com.facebook.react.jstasks.HeadlessJsTaskConfig
import com.facebook.react.jstasks.HeadlessJsTaskContext
import com.facebook.react.jstasks.HeadlessJsTaskEventListener
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/**
 * Keeps canvas widgets' read-in data (weather, the UV hours, calendar, web pages) current while Atlas is closed: about once an
 * hour while a canvas widget is placed, and right away on an update: tap, the app's own code reads the data again and sends new
 * designs (the AtlasCanvasRefresh task in index.js). The phone's own values need none of this; they redraw on their own.
 */
object AtlasCanvasRefresh {
    private const val PERIODIC = "atlas-canvas-refresh"
    private const val NOW = "atlas-canvas-refresh-now"
    private fun constraints() = Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).setRequiresBatteryNotLow(true).build()

    fun schedule(context: Context) {
        if (AtlasCanvasWidgetProvider.ids(context).isEmpty()) return
        WorkManager.getInstance(context).enqueueUniquePeriodicWork(
            PERIODIC, ExistingPeriodicWorkPolicy.KEEP,
            PeriodicWorkRequestBuilder<AtlasCanvasRefreshWorker>(60, TimeUnit.MINUTES).setConstraints(constraints()).build(),
        )
    }

    fun now(context: Context) {
        WorkManager.getInstance(context).enqueueUniqueWork(
            NOW, ExistingWorkPolicy.REPLACE,
            OneTimeWorkRequestBuilder<AtlasCanvasRefreshWorker>().setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()).build(),
        )
    }

    fun cancel(context: Context) {
        WorkManager.getInstance(context).cancelUniqueWork(PERIODIC)
    }
}

class AtlasCanvasRefreshWorker(context: Context, params: WorkerParameters) : Worker(context, params) {
    override fun doWork(): Result {
        val c = applicationContext
        if (AtlasCanvasWidgetProvider.ids(c).isEmpty()) return Result.success()
        if (!c.getSystemService(UserManager::class.java).isUserUnlocked) return Result.success()
        val host = (c as ReactApplication).reactHost ?: return Result.success()
        // While the app is open it keeps the widgets current itself.
        if (host.lifecycleState == LifecycleState.RESUMED) return Result.success()
        val done = CountDownLatch(1)
        val main = Handler(Looper.getMainLooper())
        return try {
            val start = host.start()
            if (!start.waitForCompletion(60, TimeUnit.SECONDS) || start.isFaulted() || start.isCancelled()) return Result.retry()
            val react = host.currentReactContext ?: return Result.retry()
            main.post {
                try {
                    val tasks = HeadlessJsTaskContext.getInstance(react)
                    var id = 0
                    tasks.addTaskEventListener(object : HeadlessJsTaskEventListener {
                        override fun onHeadlessJsTaskStart(taskId: Int) {}
                        override fun onHeadlessJsTaskFinish(taskId: Int) { if (taskId == id) { done.countDown(); tasks.removeTaskEventListener(this) } }
                    })
                    id = tasks.startTask(HeadlessJsTaskConfig("AtlasCanvasRefresh", Arguments.createMap(), 90_000L, true))
                } catch (_: Exception) { done.countDown() }
            }
            done.await(100, TimeUnit.SECONDS)
            AtlasCanvasWidgetProvider.refreshAll(c)
            Result.success()
        } catch (_: Exception) {
            Result.retry()
        }
    }
}
