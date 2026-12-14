package ai.offgridmobile.pdf

import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.Arguments
import ai.offgridmobile.SafePromise
import io.legere.pdfiumandroid.PdfDocument
import io.legere.pdfiumandroid.PdfiumCore
import android.os.ParcelFileDescriptor
import java.io.File
import java.io.FileOutputStream
import android.graphics.Bitmap
import android.graphics.Color

class PDFExtractorModule(reactContext: ReactApplicationContext) : ReactContextBaseJavaModule(reactContext) {

    companion object {
        private const val NAME = "PDFExtractorModule"
    }

    private fun safeReject(promise: Promise, code: String, message: String, throwable: Throwable? = null) =
        SafePromise(promise, NAME).reject(code, message, throwable)

    private fun safeResolve(promise: Promise, value: Any?) =
        SafePromise(promise, NAME).resolve(value)

    override fun getName(): String = NAME

    private fun extractPageText(doc: PdfDocument, pageIndex: Int, sb: StringBuilder) {
        val page = doc.openPage(pageIndex)
        val textPage = page.openTextPage()
        val charCount = textPage.textPageCountChars()
        if (charCount > 0) {
            val text = textPage.textPageGetText(0, charCount)
            if (text != null) sb.append(text).append("\n\n")
        }
        textPage.close()
        page.close()
    }

    @ReactMethod
    fun extractText(filePath: String, maxChars: Double, promise: Promise) {
        Thread {
            try {
                val file = File(filePath)
                if (!file.exists()) {
                    safeReject(promise, "PDF_ERROR", "File not found: $filePath")
                    return@Thread
                }

                val limit = maxChars.toInt()
                val core = PdfiumCore(reactApplicationContext)
                val fd = ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY)
                val doc = core.newDocument(fd)
                val pageCount = doc.getPageCount()
                val sb = StringBuilder()

                for (i in 0 until pageCount) {
                    extractPageText(doc, i, sb)

                    if (sb.length >= limit) {
                        sb.setLength(limit)
                        sb.append("\n\n... [Extracted ${i + 1} of $pageCount pages]")
                        break
                    }
                }

                doc.close()
                fd.close()
                safeResolve(promise, sb.toString())
            } catch (e: Exception) {
                safeReject(promise, "PDF_ERROR", "Failed to extract text: ${e.message}", e)
            }
        }.start()
    }

    /** How many pages the PDF has. */
    @ReactMethod
    fun pageCount(filePath: String, promise: Promise) {
        Thread {
            try {
                val file = File(filePath)
                if (!file.exists()) { safeReject(promise, "PDF_ERROR", "File not found: $filePath"); return@Thread }
                val core = PdfiumCore(reactApplicationContext)
                val fd = ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY)
                val doc = core.newDocument(fd)
                val count = doc.getPageCount()
                doc.close()
                fd.close()
                safeResolve(promise, count)
            } catch (e: Exception) {
                safeReject(promise, "PDF_ERROR", "Failed to read the page count: ${e.message}", e)
            }
        }.start()
    }

    /**
     * The text of `count` pages starting at the 0-based `start`, one string per page, in order (an empty string for a page with no
     * text, for example a scan). Keeps page boundaries, which extractText loses, so a finding can cite its page.
     */
    @ReactMethod
    fun extractPages(filePath: String, start: Double, count: Double, promise: Promise) {
        Thread {
            try {
                val file = File(filePath)
                if (!file.exists()) { safeReject(promise, "PDF_ERROR", "File not found: $filePath"); return@Thread }
                val core = PdfiumCore(reactApplicationContext)
                val fd = ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY)
                val doc = core.newDocument(fd)
                val total = doc.getPageCount()
                val from = start.toInt().coerceAtLeast(0)
                val to = (from + count.toInt()).coerceAtMost(total)
                val result = Arguments.createArray()
                for (i in from until to) {
                    val sb = StringBuilder()
                    extractPageText(doc, i, sb)
                    result.pushString(sb.toString().trimEnd())
                }
                doc.close()
                fd.close()
                safeResolve(promise, result)
            } catch (e: Exception) {
                safeReject(promise, "PDF_ERROR", "Failed to extract pages: ${e.message}", e)
            }
        }.start()
    }

    /**
     * Where `text` is on one page (0-based): one box per place it appears, in PDF points with the origin at the bottom left, plus the
     * font size there. Used to cover old words and write new ones over them. A box of a match that runs onto a second line spans both.
     */
    @ReactMethod
    fun findText(filePath: String, pageIndex: Double, text: String, promise: Promise) {
        Thread {
            try {
                val file = File(filePath)
                if (!file.exists()) { safeReject(promise, "PDF_ERROR", "File not found: $filePath"); return@Thread }
                val core = PdfiumCore(reactApplicationContext)
                val fd = ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY)
                val doc = core.newDocument(fd)
                val result = Arguments.createArray()
                val index = pageIndex.toInt()
                if (text.isNotEmpty() && index >= 0 && index < doc.getPageCount()) {
                    val page = doc.openPage(index)
                    val textPage = page.openTextPage()
                    val count = textPage.textPageCountChars()
                    val all = if (count > 0) textPage.textPageGetText(0, count) ?: "" else ""
                    var at = all.indexOf(text)
                    while (at >= 0) {
                        var left = Float.MAX_VALUE; var right = -Float.MAX_VALUE
                        var bottom = Float.MAX_VALUE; var top = -Float.MAX_VALUE
                        for (i in at until minOf(at + text.length, count)) {
                            val box = textPage.textPageGetCharBox(i) ?: continue
                            if (box.right <= box.left && box.top <= box.bottom) continue
                            left = minOf(left, box.left); right = maxOf(right, box.right)
                            bottom = minOf(bottom, box.bottom); top = maxOf(top, box.top)
                        }
                        if (left < right) {
                            val m = Arguments.createMap()
                            m.putDouble("left", left.toDouble()); m.putDouble("right", right.toDouble())
                            m.putDouble("bottom", bottom.toDouble()); m.putDouble("top", top.toDouble())
                            m.putDouble("fontSize", textPage.getFontSize(at))
                            result.pushMap(m)
                        }
                        at = all.indexOf(text, at + text.length)
                    }
                    textPage.close()
                    page.close()
                }
                doc.close()
                fd.close()
                safeResolve(promise, result)
            } catch (e: Exception) {
                safeReject(promise, "PDF_ERROR", "Failed to find the text: ${e.message}", e)
            }
        }.start()
    }

    /**
     * Draws one page (0-based) as a PNG in the app cache, `maxWidth` pixels wide at most, and resolves its path. Used to read a
     * scanned page with the vision model.
     */
    @ReactMethod
    fun renderPage(filePath: String, pageIndex: Double, maxWidth: Double, promise: Promise) {
        Thread {
            try {
                val file = File(filePath)
                if (!file.exists()) { safeReject(promise, "PDF_ERROR", "File not found: $filePath"); return@Thread }
                val core = PdfiumCore(reactApplicationContext)
                val fd = ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY)
                val doc = core.newDocument(fd)
                val page = doc.openPage(pageIndex.toInt())
                val wPt = page.getPageWidthPoint().toDouble().coerceAtLeast(1.0)
                val hPt = page.getPageHeightPoint().toDouble().coerceAtLeast(1.0)
                val w = maxWidth.toInt().coerceIn(200, 2000)
                val h = (w * hPt / wPt).toInt().coerceAtLeast(1)
                val bitmap = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
                bitmap.eraseColor(Color.WHITE)
                page.renderPageBitmap(bitmap, 0, 0, w, h)
                val out = File(reactApplicationContext.cacheDir, "pdf-page-${file.name.hashCode()}-${pageIndex.toInt()}.png")
                FileOutputStream(out).use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
                bitmap.recycle()
                page.close()
                doc.close()
                fd.close()
                safeResolve(promise, out.absolutePath)
            } catch (e: Exception) {
                safeReject(promise, "PDF_ERROR", "Failed to draw the page: ${e.message}", e)
            }
        }.start()
    }
}
