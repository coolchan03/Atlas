package ai.offgridmobile.atlasdevice

import android.Manifest
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Matrix
import android.os.SystemClock
import android.util.Size
import android.view.ViewGroup
import android.widget.FrameLayout
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageProxy
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.core.content.ContextCompat
import androidx.lifecycle.LifecycleOwner
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.LifecycleEventListener
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.uimanager.SimpleViewManager
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.annotations.ReactProp
import java.io.ByteArrayOutputStream
import java.io.File
import java.util.UUID
import java.util.concurrent.Executors

/** Only the latest image is held. No video recording, network or frame backlog. */
private object LiveFrames {
    data class Frame(val jpeg: ByteArray, val at: Long)
    private var owner: String? = null
    private var frame: Frame? = null
    private var error: String? = null
    @Synchronized fun open(id: String) { owner = id; frame = null; error = null }
    @Synchronized fun close(id: String) { if (owner == id) { owner = null; frame = null; error = null } }
    @Synchronized fun owns(id: String) = owner == id
    @Synchronized fun put(id: String, jpeg: ByteArray) {
        if (owner == id) { frame = Frame(jpeg, SystemClock.elapsedRealtime()); error = null }
    }
    @Synchronized fun fail(id: String, why: String) { if (owner == id) { error = why; frame = null } }
    @Synchronized fun latest(id: String): Frame? = frame?.takeIf {
        owner == id && SystemClock.elapsedRealtime() - it.at <= 4000L
    }
    @Synchronized fun status(id: String): String = if (owner != id) "stopped" else error ?: if (latest(id) != null) "ready" else "starting"
}

class AtlasLiveCameraModule(private val react: ReactApplicationContext) : ReactContextBaseJavaModule(react) {
    override fun getName() = "AtlasLiveCamera"
    private fun folder() = File(react.cacheDir, "atlas-live-camera").apply { mkdirs() }

    @ReactMethod fun status(session: String, promise: Promise) {
        promise.resolve(LiveFrames.status(session))
    }

    @ReactMethod fun capture(session: String, promise: Promise) {
        try {
            val frame = LiveFrames.latest(session)
            if (frame == null) { promise.resolve(null); return }
            val dir = folder()
            dir.listFiles()?.filter { it.name.startsWith("frame-") && System.currentTimeMillis() - it.lastModified() > 86400000L }?.forEach { it.delete() }
            val file = File(dir, "frame-${UUID.randomUUID()}.jpg")
            file.writeBytes(frame.jpeg)
            if (!LiveFrames.owns(session)) { file.delete(); promise.resolve(null); return }
            promise.resolve(Arguments.createMap().apply {
                putString("uri", android.net.Uri.fromFile(file).toString())
                putDouble("ageMs", (SystemClock.elapsedRealtime() - frame.at).toDouble())
            })
        } catch (e: Exception) { promise.reject("LIVE_CAMERA_CAPTURE", e.message, e) }
    }

    @ReactMethod fun release(uri: String, promise: Promise) {
        try {
            val file = File(android.net.Uri.parse(uri).path ?: "").canonicalFile
            if (file.parentFile != folder().canonicalFile || !file.name.matches(Regex("frame-[a-f0-9-]+\\.jpg"))) {
                promise.reject("LIVE_CAMERA_PATH", "Not a camera snapshot"); return
            }
            promise.resolve(!file.exists() || file.delete())
        } catch (e: Exception) { promise.reject("LIVE_CAMERA_RELEASE", e.message, e) }
    }
}

class AtlasLiveCameraView(private val react: ThemedReactContext) : FrameLayout(react), LifecycleEventListener {
    private val previewView = PreviewView(react).apply {
        implementationMode = PreviewView.ImplementationMode.COMPATIBLE
        scaleType = PreviewView.ScaleType.FILL_CENTER
    }
    private val executor = Executors.newSingleThreadExecutor()
    private var provider: ProcessCameraProvider? = null
    private var preview: Preview? = null
    private var analysis: ImageAnalysis? = null
    private var session = ""
    private var front = false
    private var enabled = false
    private var disposed = false
    @Volatile private var revision = 0
    private var bound = false
    private var resumed = true

    init {
        addView(previewView, LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        react.addLifecycleEventListener(this)
    }

    fun configureSession(id: String) { if (session != id) { stop(); session = id; start() } }
    fun configureFront(value: Boolean) { if (front != value) { stop(); front = value; start() } }
    fun configureEnabled(value: Boolean) { if (enabled != value) { enabled = value; if (value) start() else stop() } }
    override fun onAttachedToWindow() { super.onAttachedToWindow(); start() }
    override fun onDetachedFromWindow() { stop(); super.onDetachedFromWindow() }
    override fun onHostResume() { resumed = true; start() }
    override fun onHostPause() { resumed = false; stop() }
    override fun onHostDestroy() { resumed = false; stop() }

    private fun stop() {
        revision++
        bound = false
        if (session.isNotEmpty()) LiveFrames.close(session)
        analysis?.clearAnalyzer()
        preview?.let { provider?.unbind(it) }
        analysis?.let { provider?.unbind(it) }
        preview = null
        analysis = null
    }

    private fun start() {
        if (disposed || bound || !enabled || !resumed || !isAttachedToWindow || session.isEmpty()) return
        val id = session
        val token = ++revision
        bound = true
        LiveFrames.open(id)
        val owner = react.currentActivity as? LifecycleOwner
        if (owner == null || ContextCompat.checkSelfPermission(react, Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            LiveFrames.fail(id, "Camera permission or activity unavailable"); bound = false; return
        }
        val future = ProcessCameraProvider.getInstance(react)
        future.addListener({
            if (disposed || token != revision || !enabled || !isAttachedToWindow) return@addListener
            try {
                val p = future.get()
                provider = p
                val shown = Preview.Builder().build().also { it.setSurfaceProvider(previewView.surfaceProvider) }
                val frames = ImageAnalysis.Builder().setTargetResolution(Size(640, 480))
                    .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST).build()
                preview = shown
                analysis = frames
                var last = -1000L
                frames.setAnalyzer(executor) { image ->
                    val now = SystemClock.elapsedRealtime()
                    try {
                        if (token == revision && LiveFrames.owns(id) && now - last >= 1000L) {
                            last = now
                            val jpeg = encodeFrame(image)
                            if (token == revision) LiveFrames.put(id, jpeg)
                        }
                    } catch (e: Exception) {
                        if (token == revision) LiveFrames.fail(id, "Camera frame unavailable")
                    } finally { image.close() }
                }
                p.bindToLifecycle(owner, if (front) CameraSelector.DEFAULT_FRONT_CAMERA else CameraSelector.DEFAULT_BACK_CAMERA, shown, frames)
            } catch (e: Exception) {
                stop()
                LiveFrames.open(id)
                LiveFrames.fail(id, e.message ?: "Camera could not start")
            }
        }, ContextCompat.getMainExecutor(react))
    }

    private fun encodeFrame(image: ImageProxy): ByteArray {
        val original = image.toBitmap()
        var rotated: Bitmap = original
        var small: Bitmap = original
        try {
            val angle = image.imageInfo.rotationDegrees
            if (angle != 0) rotated = Bitmap.createBitmap(original, 0, 0, original.width, original.height, Matrix().apply { postRotate(angle.toFloat()) }, true)
            val scale = minOf(1f, 640f / maxOf(rotated.width, rotated.height))
            small = if (scale < 1f) Bitmap.createScaledBitmap(rotated, maxOf(1, (rotated.width * scale).toInt()), maxOf(1, (rotated.height * scale).toInt()), true) else rotated
            return ByteArrayOutputStream().use { out ->
                check(small.compress(Bitmap.CompressFormat.JPEG, 75, out))
                out.toByteArray()
            }
        } finally {
            if (small !== original && small !== rotated) small.recycle()
            if (rotated !== original) rotated.recycle()
            original.recycle()
        }
    }

    fun dispose() {
        disposed = true
        stop()
        react.removeLifecycleEventListener(this)
        executor.shutdown()
    }
}

class AtlasLiveCameraViewManager : SimpleViewManager<AtlasLiveCameraView>() {
    override fun getName() = "AtlasLiveCameraView"
    override fun createViewInstance(context: ThemedReactContext) = AtlasLiveCameraView(context)
    @ReactProp(name = "sessionId") fun session(view: AtlasLiveCameraView, value: String?) = view.configureSession(value ?: "")
    @ReactProp(name = "front", defaultBoolean = false) fun front(view: AtlasLiveCameraView, value: Boolean) = view.configureFront(value)
    @ReactProp(name = "enabled", defaultBoolean = false) fun enabled(view: AtlasLiveCameraView, value: Boolean) = view.configureEnabled(value)
    override fun onDropViewInstance(view: AtlasLiveCameraView) { view.dispose(); super.onDropViewInstance(view) }
}
