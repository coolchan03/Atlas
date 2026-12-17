package ai.offgridmobile.windowinfo

import android.app.Activity
import androidx.core.content.ContextCompat
import androidx.core.util.Consumer
import androidx.window.java.layout.WindowInfoTrackerCallbackAdapter
import androidx.window.layout.FoldingFeature
import androidx.window.layout.WindowInfoTracker
import androidx.window.layout.WindowLayoutInfo
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.LifecycleEventListener
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.modules.core.DeviceEventManagerModule

/**
 * Reports display folds (foldables, dual screens) to the shell planner in src/design/shell.ts, using Jetpack WindowManager
 * rather than device model names. Each change is sent as the event "atlasWindowLayout" with
 * { folds: [{ state, orientation, isSeparating, bounds: { left, top, width, height } }] } in dp, relative to the app window.
 * A device without folds sends an empty list, so the app falls back to width-only layout.
 */
class AtlasWindowInfoModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext), LifecycleEventListener {

    override fun getName(): String = "AtlasWindowInfo"

    private var tracker: WindowInfoTrackerCallbackAdapter? = null
    private var attachedTo: Activity? = null
    private var last: List<Map<String, Any>> = emptyList()

    private val listener = Consumer<WindowLayoutInfo> { info -> publish(info) }

    init {
        reactContext.addLifecycleEventListener(this)
    }

    private fun foldsOf(info: WindowLayoutInfo): List<Map<String, Any>> {
        val density = reactContext.resources.displayMetrics.density.takeIf { it > 0f } ?: 1f
        return info.displayFeatures.mapNotNull { feature ->
            val fold = feature as? FoldingFeature ?: return@mapNotNull null
            val b = fold.bounds
            mapOf(
                "state" to (if (fold.state == FoldingFeature.State.HALF_OPENED) "halfOpened" else "flat"),
                "orientation" to (if (fold.orientation == FoldingFeature.Orientation.VERTICAL) "vertical" else "horizontal"),
                "isSeparating" to fold.isSeparating,
                "bounds" to mapOf(
                    "left" to (b.left / density).toDouble(),
                    "top" to (b.top / density).toDouble(),
                    "width" to (b.width() / density).toDouble(),
                    "height" to (b.height() / density).toDouble(),
                ),
            )
        }
    }

    private fun payload(folds: List<Map<String, Any>>) =
        Arguments.createMap().apply { putArray("folds", Arguments.makeNativeArray(folds)) }

    private fun publish(info: WindowLayoutInfo) {
        val folds = foldsOf(info)
        last = folds
        if (!reactContext.hasActiveReactInstance()) return
        reactContext.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
            .emit("atlasWindowLayout", payload(folds))
    }

    private fun attach() {
        val activity = reactContext.currentActivity ?: return
        if (attachedTo === activity) return
        detach()
        try {
            val adapter = WindowInfoTrackerCallbackAdapter(WindowInfoTracker.getOrCreate(activity))
            adapter.addWindowLayoutInfoListener(activity, ContextCompat.getMainExecutor(activity), listener)
            tracker = adapter
            attachedTo = activity
        } catch (e: Throwable) {
            // Older devices without WindowManager extensions: no folds, the app lays out by width alone.
            tracker = null
            attachedTo = null
        }
    }

    private fun detach() {
        try { tracker?.removeWindowLayoutInfoListener(listener) } catch (_: Throwable) {}
        tracker = null
        attachedTo = null
    }

    override fun onHostResume() = attach()
    override fun onHostPause() = detach()
    override fun onHostDestroy() = detach()

    /** The folds last reported (an empty list until the first report or on a device without folds). */
    @ReactMethod
    fun getCurrent(promise: Promise) {
        attach()
        promise.resolve(payload(last))
    }

    // Required by NativeEventEmitter.
    @ReactMethod fun addListener(eventName: String) {}
    @ReactMethod fun removeListeners(count: Int) {}

    override fun invalidate() {
        detach()
        reactContext.removeLifecycleEventListener(this)
        super.invalidate()
    }
}
