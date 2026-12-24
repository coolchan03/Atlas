package ai.offgridmobile.atlasdevice

import android.app.Activity
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.PixelCopy
import android.graphics.Rect
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.util.Base64
import android.view.View
import android.view.ViewGroup
import android.webkit.WebView
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.WritableArray
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.Text
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import com.facebook.react.uimanager.UIManagerHelper
import java.io.ByteArrayOutputStream
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * Screenshot and word-locator support for the in-app browser's visual fallback. The Browser screen
 * passes the active WebView's React tag; capture returns a resized PNG in base64, and readLines
 * returns normalized OCR pieces for the shared locator. Nothing is uploaded or sent over the network.
 */
class AtlasBrowserVisualModule(private val ctx: ReactApplicationContext) : ReactContextBaseJavaModule(ctx) {
    override fun getName() = "AtlasBrowserVisual"

    @ReactMethod
    fun capture(tag: Double, promise: Promise) {
        val activity = currentActivity ?: run {
            promise.reject("unavailable", "The browser window is not open, so a screenshot is not available.")
            return
        }
        activity.runOnUiThread {
            try {
                val manager = UIManagerHelper.getUIManagerForReactTag(ctx, tag.toInt())
                val web = findWebView(manager?.resolveView(tag.toInt()))
                if (web == null) {
                    promise.reject("unavailable", "The browser page is not available for a screenshot.")
                    return@runOnUiThread
                }
                val width = web.width
                val height = web.height
                if (width < MIN_SIDE || height < MIN_SIDE) {
                    promise.reject("unavailable", "The browser page is hidden, so a screenshot is not available.")
                    return@runOnUiThread
                }
                captureBitmap(activity, web, promise)
            } catch (e: Exception) {
                promise.reject("capture_failed", e.message ?: "The browser page screenshot failed.", e)
            }
        }
    }

    @ReactMethod
    fun readLines(data: String, promise: Promise) {
        Thread {
            try {
                val encoded = data.substringAfter(",", data)
                val bytes = Base64.decode(encoded, Base64.DEFAULT)
                val bitmap = BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
                    ?: throw IllegalArgumentException("The browser screenshot could not be decoded.")
                val recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
                recognizer.process(InputImage.fromBitmap(bitmap, 0))
                    .addOnSuccessListener { found ->
                        val lines = Arguments.createArray()
                        for (block in found.textBlocks) for (line in block.lines) addLinePieces(line, bitmap.width, bitmap.height, lines)
                        val result = Arguments.createMap()
                        result.putInt("width", bitmap.width)
                        result.putInt("height", bitmap.height)
                        result.putArray("lines", lines)
                        bitmap.recycle()
                        recognizer.close()
                        promise.resolve(result)
                    }
                    .addOnFailureListener { e ->
                        bitmap.recycle()
                        recognizer.close()
                        promise.reject("read_failed", e.message ?: "The words in the screenshot could not be read.", e)
                    }
            } catch (e: Exception) {
                promise.reject("read_failed", e.message ?: "The words in the screenshot could not be read.", e)
            }
        }.start()
    }

    private fun captureBitmap(activity: Activity, web: WebView, promise: Promise) {
        val width = web.width
        val height = web.height
        val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val location = IntArray(2)
            web.getLocationInWindow(location)
            val rect = Rect(location[0], location[1], location[0] + width, location[1] + height)
            try {
                PixelCopy.request(activity.window, rect, bitmap, { result ->
                    if (result == PixelCopy.SUCCESS) resolveBitmap(bitmap, promise) else {
                        bitmap.recycle()
                        drawFallback(web, promise)
                    }
                }, Handler(Looper.getMainLooper()))
                return
            } catch (e: Exception) {
                bitmap.recycle()
            }
        }
        drawFallback(web, promise)
    }

    /** Draws the WebView offscreen when window PixelCopy is unavailable (API 24-25 or hidden region). */
    private fun drawFallback(web: WebView, promise: Promise) {
        try {
            val width = web.width
            val height = web.height
            val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
            val canvas = Canvas(bitmap)
            val picture = web.capturePicture()
            if (picture != null) picture.draw(canvas) else web.draw(canvas)
            resolveBitmap(bitmap, promise)
        } catch (e: Exception) {
            promise.reject("capture_failed", e.message ?: "The browser page screenshot failed.", e)
        }
    }

    private fun resolveBitmap(source: Bitmap, promise: Promise) {
        try {
            val bitmap = shrink(source, MAX_CAPTURE_SIDE)
            val out = ByteArrayOutputStream()
            bitmap.compress(Bitmap.CompressFormat.PNG, 100, out)
            val result = Arguments.createMap()
            result.putInt("width", bitmap.width)
            result.putInt("height", bitmap.height)
            result.putString("data", Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP))
            if (bitmap !== source) source.recycle()
            bitmap.recycle()
            promise.resolve(result)
        } catch (e: Exception) {
            promise.reject("capture_failed", e.message ?: "The browser page screenshot failed.", e)
        }
    }

    private fun findWebView(view: View?): WebView? = findWebView(view, 0)

    private fun findWebView(view: View?, depth: Int): WebView? {
        if (view == null || depth > 4) return null
        if (view is WebView) return view
        if (view is ViewGroup) {
            for (i in 0 until view.childCount) {
                val found = findWebView(view.getChildAt(i), depth + 1)
                if (found != null) return found
            }
        }
        return null
    }

    /**
     * Splits a line into pieces at wide gaps, like the Windows reader: a row of buttons or a table row
     * then gives each control its own box, instead of one box centered between separate controls.
     */
    private fun addLinePieces(line: Text.Line, width: Int, height: Int, lines: WritableArray) {
        val words = line.elements.filter { it.boundingBox != null && it.text.isNotBlank() }
        if (words.isEmpty()) {
            val rect = line.boundingBox ?: return
            pushPiece(line.text, rect, width, height, lines)
            return
        }
        val tall = words.map { it.boundingBox!!.height() }.sorted()[words.size / 2].coerceAtLeast(1)
        val run = ArrayList<Text.Element>()
        fun flush() {
            if (run.isEmpty()) return
            val left = run.minOf { it.boundingBox!!.left }
            val top = run.minOf { it.boundingBox!!.top }
            val right = run.maxOf { it.boundingBox!!.right }
            val bottom = run.maxOf { it.boundingBox!!.bottom }
            pushPiece(run.joinToString(" ") { it.text }, Rect(left, top, right, bottom), width, height, lines)
            run.clear()
        }
        for (word in words.sortedBy { it.boundingBox!!.left }) {
            val previous = run.lastOrNull()?.boundingBox
            val box = word.boundingBox!!
            if (previous != null && box.left - previous.right > tall * 1.1) flush()
            run.add(word)
        }
        flush()
    }

    private fun pushPiece(text: String, rect: Rect, width: Int, height: Int, lines: WritableArray) {
        if (text.isBlank() || rect.width() <= 0 || rect.height() <= 0) return
        val item = Arguments.createMap()
        item.putString("text", text)
        item.putDouble("left", rect.left.toDouble() / width)
        item.putDouble("top", rect.top.toDouble() / height)
        item.putDouble("width", rect.width().toDouble() / width)
        item.putDouble("height", rect.height().toDouble() / height)
        lines.pushMap(item)
    }

    private fun shrink(bitmap: Bitmap, longest: Int): Bitmap {
        val side = max(bitmap.width, bitmap.height)
        if (side <= longest) return bitmap
        val scale = longest.toDouble() / side
        return Bitmap.createScaledBitmap(bitmap, max(1, (bitmap.width * scale).roundToInt()), max(1, (bitmap.height * scale).roundToInt()), true)
    }

    private companion object {
        const val MIN_SIDE = 32
        const val MAX_CAPTURE_SIDE = 1920
    }
}
