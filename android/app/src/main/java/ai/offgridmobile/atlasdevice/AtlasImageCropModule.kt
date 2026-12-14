package ai.offgridmobile.atlasdevice

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableMap
import java.io.File
import java.io.FileOutputStream
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * Cuts the part of a picture the person boxed for "Look up part of a picture". The box comes in fractions of the
 * picture (0 to 1), so the screen never needs the picture's real size. The result is a JPEG in the app's cache, at
 * most 1024 pixels on its longest side, which is what the chat's image attachments use.
 */
class AtlasImageCropModule(private val ctx: ReactApplicationContext) : ReactContextBaseJavaModule(ctx) {
    override fun getName() = "AtlasImageCrop"

    @ReactMethod
    fun crop(uri: String, box: ReadableMap, promise: Promise) {
        Thread {
            try {
                val source = decode(Uri.parse(uri)) ?: throw IllegalArgumentException("That picture could not be opened.")
                val left = (fraction(box, "left") * source.width).roundToInt()
                val top = (fraction(box, "top") * source.height).roundToInt()
                val width = max(1, min(source.width - left, (fraction(box, "width") * source.width).roundToInt()))
                val height = max(1, min(source.height - top, (fraction(box, "height") * source.height).roundToInt()))
                val cut = Bitmap.createBitmap(source, left, top, width, height)
                val scaled = shrink(cut, 1024)
                val out = File(ctx.cacheDir, "lookup-${System.currentTimeMillis()}.jpg")
                FileOutputStream(out).use { scaled.compress(Bitmap.CompressFormat.JPEG, 90, it) }
                val result = Arguments.createMap()
                result.putString("uri", Uri.fromFile(out).toString())
                result.putInt("width", scaled.width)
                result.putInt("height", scaled.height)
                promise.resolve(result)
            } catch (e: Exception) {
                promise.reject("crop_failed", e.message ?: "That picture could not be cut.", e)
            }
        }.start()
    }

    private fun fraction(box: ReadableMap, key: String): Double =
        if (box.hasKey(key)) box.getDouble(key).coerceIn(0.0, 1.0) else 0.0

    private fun decode(uri: Uri): Bitmap? {
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        ctx.contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, bounds) }
        var sample = 1
        while (bounds.outWidth / (sample * 2) >= 2048 || bounds.outHeight / (sample * 2) >= 2048) sample *= 2
        val options = BitmapFactory.Options().apply { inSampleSize = sample }
        return ctx.contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, options) }
    }

    private fun shrink(bitmap: Bitmap, longest: Int): Bitmap {
        val side = max(bitmap.width, bitmap.height)
        if (side <= longest) return bitmap
        val scale = longest.toDouble() / side
        return Bitmap.createScaledBitmap(bitmap, max(1, (bitmap.width * scale).roundToInt()), max(1, (bitmap.height * scale).roundToInt()), true)
    }
}
