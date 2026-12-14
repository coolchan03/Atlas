package ai.offgridmobile.atlasdevice

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.media.ExifInterface
import android.net.Uri
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.bridge.WritableMap
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import java.io.File
import java.io.FileOutputStream
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * "Look up part of a picture": the picture's upright size, the part the person boxed cut to a JPEG, and the words in the
 * picture with where each line sits, so they can be selected and copied. Boxes go both ways in fractions of the upright
 * picture (0 to 1), so the screen never needs the picture's real size. A photo's EXIF turn is applied first, because
 * the screen shows photos upright. Words are read on the phone by ML Kit's bundled Latin model, with no network.
 */
class AtlasImageCropModule(private val ctx: ReactApplicationContext) : ReactContextBaseJavaModule(ctx) {
    override fun getName() = "AtlasImageCrop"

    @ReactMethod
    fun size(uri: String, promise: Promise) {
        Thread {
            try {
                val picture = upright(Uri.parse(uri))
                promise.resolve(sizeOf(picture))
            } catch (e: Exception) {
                promise.reject("open_failed", e.message ?: "That picture could not be opened.", e)
            }
        }.start()
    }

    @ReactMethod
    fun crop(uri: String, box: ReadableMap, promise: Promise) {
        Thread {
            try {
                val source = upright(Uri.parse(uri))
                val left = min(source.width - 1, (fraction(box, "left") * source.width).roundToInt())
                val top = min(source.height - 1, (fraction(box, "top") * source.height).roundToInt())
                val width = max(1, min(source.width - left, (fraction(box, "width") * source.width).roundToInt()))
                val height = max(1, min(source.height - top, (fraction(box, "height") * source.height).roundToInt()))
                val scaled = shrink(Bitmap.createBitmap(source, left, top, width, height), 1024)
                // Kept with the chat's other saved attachments, so the picture still shows when the chat is opened later.
                val folder = File(ctx.filesDir, "attachments").apply { mkdirs() }
                val out = File(folder, "lookup-${System.currentTimeMillis()}.jpg")
                FileOutputStream(out).use { scaled.compress(Bitmap.CompressFormat.JPEG, 90, it) }
                val result = sizeOf(scaled)
                result.putString("uri", Uri.fromFile(out).toString())
                promise.resolve(result)
            } catch (e: Exception) {
                promise.reject("crop_failed", e.message ?: "That picture could not be cut.", e)
            }
        }.start()
    }

    @ReactMethod
    fun readText(uri: String, promise: Promise) {
        Thread {
            try {
                val picture = upright(Uri.parse(uri))
                val recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
                recognizer.process(InputImage.fromBitmap(picture, 0))
                    .addOnSuccessListener { found ->
                        val lines = Arguments.createArray()
                        for (block in found.textBlocks) for (line in block.lines) {
                            val rect = line.boundingBox ?: continue
                            val item = Arguments.createMap()
                            item.putString("text", line.text)
                            item.putDouble("left", rect.left.toDouble() / picture.width)
                            item.putDouble("top", rect.top.toDouble() / picture.height)
                            item.putDouble("width", rect.width().toDouble() / picture.width)
                            item.putDouble("height", rect.height().toDouble() / picture.height)
                            lines.pushMap(item)
                        }
                        val result = sizeOf(picture)
                        result.putArray("lines", lines)
                        recognizer.close()
                        promise.resolve(result)
                    }
                    .addOnFailureListener { e ->
                        recognizer.close()
                        promise.reject("read_failed", e.message ?: "The words in that picture could not be read.", e)
                    }
            } catch (e: Exception) {
                promise.reject("read_failed", e.message ?: "The words in that picture could not be read.", e)
            }
        }.start()
    }

    private fun sizeOf(bitmap: Bitmap): WritableMap {
        val map = Arguments.createMap()
        map.putInt("width", bitmap.width)
        map.putInt("height", bitmap.height)
        return map
    }

    private fun fraction(box: ReadableMap, key: String): Double =
        if (box.hasKey(key)) box.getDouble(key).coerceIn(0.0, 1.0) else 0.0

    /** The picture decoded at most about 2048 pixels a side, turned the way its EXIF says, as the screen shows it. */
    private fun upright(uri: Uri): Bitmap {
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        ctx.contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, bounds) }
        var sample = 1
        while (bounds.outWidth / (sample * 2) >= 2048 || bounds.outHeight / (sample * 2) >= 2048) sample *= 2
        val options = BitmapFactory.Options().apply { inSampleSize = sample }
        val bitmap = ctx.contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, options) }
            ?: throw IllegalArgumentException("That picture could not be opened.")
        val degrees = turnOf(uri)
        if (degrees == 0) return bitmap
        val matrix = Matrix().apply { postRotate(degrees.toFloat()) }
        return Bitmap.createBitmap(bitmap, 0, 0, bitmap.width, bitmap.height, matrix, true)
    }

    private fun turnOf(uri: Uri): Int = try {
        ctx.contentResolver.openInputStream(uri)?.use {
            when (ExifInterface(it).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)) {
                ExifInterface.ORIENTATION_ROTATE_90 -> 90
                ExifInterface.ORIENTATION_ROTATE_180 -> 180
                ExifInterface.ORIENTATION_ROTATE_270 -> 270
                else -> 0
            }
        } ?: 0
    } catch (e: Exception) {
        0
    }

    private fun shrink(bitmap: Bitmap, longest: Int): Bitmap {
        val side = max(bitmap.width, bitmap.height)
        if (side <= longest) return bitmap
        val scale = longest.toDouble() / side
        return Bitmap.createScaledBitmap(bitmap, max(1, (bitmap.width * scale).roundToInt()), max(1, (bitmap.height * scale).roundToInt()), true)
    }
}
