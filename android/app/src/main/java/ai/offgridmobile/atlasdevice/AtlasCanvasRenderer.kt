package ai.offgridmobile.atlasdevice

import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Path
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.Shader
import android.graphics.Typeface
import android.os.BatteryManager
import android.text.Layout
import android.text.StaticLayout
import android.text.TextPaint
import android.text.TextUtils
import org.json.JSONObject
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin

/**
 * Draws a canvas widget design into a picture. The app sends the design already worked out (see the TypeScript
 * src/widgets/canvas/resolveCanvas.ts): layers in canvas units, drawn first to last. Text and progress values may hold live
 * markers (\u0001df:HH:mm\u0002 for the time, \u0001bi:level\u0002 for the battery) that are filled in here at each redraw,
 * so a clock keeps ticking while the app is closed. Every value is checked; a bad one falls back to a default.
 */
object AtlasCanvasRenderer {
    private val HEX = Regex("^#[0-9a-fA-F]{6}$")
    private val MARKER = Regex("\u0001([a-z]+):([^\u0001\u0002|]*)((?:\\|[a-z]+)*)\u0002")
    private val iconFonts = HashMap<String, Typeface>()

    class Battery(val level: Int, val charging: Boolean)

    fun battery(context: Context): Battery {
        val app = context.applicationContext
        val manager = app.getSystemService(Context.BATTERY_SERVICE) as? BatteryManager
        val level = manager?.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY) ?: 0
        val sticky = runCatching { app.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED)) }.getOrNull()
        val status = sticky?.getIntExtra(BatteryManager.EXTRA_STATUS, -1) ?: -1
        return Battery(level, status == BatteryManager.BATTERY_STATUS_CHARGING || status == BatteryManager.BATTERY_STATUS_FULL)
    }

    fun color(value: String?, fallback: Int, alpha: Double = 1.0): Int {
        val base = if (value != null && HEX.matches(value)) Color.parseColor(value) else fallback
        return Color.argb((alpha.coerceIn(0.0, 1.0) * 255).toInt(), Color.red(base), Color.green(base), Color.blue(base))
    }

    private fun changeCase(text: String, mod: String): String = when (mod) {
        "up" -> text.uppercase(Locale.getDefault())
        "low" -> text.lowercase(Locale.getDefault())
        "cap" -> text.split(" ").joinToString(" ") { w -> w.replaceFirstChar { it.titlecase(Locale.getDefault()) } }
        else -> text
    }

    /** Replaces the live markers with the time and battery now. */
    fun fillLive(text: String, battery: Battery, now: Date = Date()): String = MARKER.replace(text) { m ->
        val (kind, arg, mods) = m.destructured
        var value = when (kind) {
            "df" -> runCatching { SimpleDateFormat(arg, Locale.getDefault()).format(now) }.getOrDefault(arg)
            "bi" -> if (arg == "charging") (if (battery.charging) "Charging" else "") else battery.level.toString()
            else -> ""
        }
        for (mod in mods.split("|").filter { it.isNotEmpty() }) value = changeCase(value, mod)
        value
    }

    /** Where the design sits in a picture of w by h pixels: its scale and offset, so it fits and is centered. */
    class Fit(val scale: Float, val ox: Float, val oy: Float, val dw: Float, val dh: Float)

    fun fit(design: JSONObject, w: Int, h: Int): Fit {
        val dw = design.optDouble("w", 400.0).coerceIn(50.0, 1000.0).toFloat()
        val dh = design.optDouble("h", 200.0).coerceIn(50.0, 1000.0).toFloat()
        val scale = min(w / dw, h / dh)
        return Fit(scale, (w - dw * scale) / 2f, (h - dh * scale) / 2f, dw, dh)
    }

    fun render(context: Context, design: JSONObject, w: Int, h: Int): Bitmap {
        val bitmap = Bitmap.createBitmap(max(1, w), max(1, h), Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bitmap)
        val f = fit(design, w, h)
        canvas.translate(f.ox, f.oy)
        canvas.scale(f.scale, f.scale)
        val bg = design.optJSONObject("bg") ?: JSONObject()
        val radius = bg.optDouble("radius", 16.0).toFloat()
        val area = RectF(0f, 0f, f.dw, f.dh)
        canvas.drawRoundRect(area, radius, radius, fillPaint(bg, area, bg.optDouble("opacity", 1.0)))
        val battery = battery(context)
        val layers = design.optJSONArray("layers")
        for (i in 0 until (layers?.length() ?: 0)) {
            val layer = layers?.optJSONObject(i) ?: continue
            runCatching { drawLayer(context, canvas, layer, battery) }
        }
        return bitmap
    }

    private fun box(l: JSONObject): RectF {
        val x = l.optDouble("x", 0.0).toFloat()
        val y = l.optDouble("y", 0.0).toFloat()
        return RectF(x, y, x + l.optDouble("w", 10.0).toFloat(), y + l.optDouble("h", 10.0).toFloat())
    }

    private fun drawLayer(context: Context, canvas: Canvas, l: JSONObject, battery: Battery) {
        val r = box(l)
        val opacity = l.optDouble("op", 1.0).coerceIn(0.0, 1.0)
        canvas.save()
        canvas.rotate(l.optDouble("rot", 0.0).toFloat(), r.centerX(), r.centerY())
        when (l.optString("k")) {
            "shape" -> drawShape(canvas, l, r, opacity)
            "text" -> drawText(canvas, l, r, opacity, fillLive(l.optString("text"), battery))
            "icon" -> drawIcon(context, canvas, l, r, opacity)
            "image" -> drawImage(canvas, l, r, opacity)
            "progress" -> drawProgress(canvas, l, r, opacity, fillLive(l.optString("value"), battery))
        }
        canvas.restore()
    }

    /** A solid color or a linear gradient: angle 0 runs left to right, 90 top to bottom. */
    private fun fillPaint(fill: JSONObject?, r: RectF, opacity: Double): Paint {
        val paint = Paint(Paint.ANTI_ALIAS_FLAG)
        paint.color = color(fill?.optString("color"), Color.BLACK)
        val gradient = fill?.optJSONObject("gradient")
        val list = gradient?.optJSONArray("colors")
        if (list != null && list.length() >= 2) {
            val colors = IntArray(list.length()) { color(list.optString(it), Color.BLACK) }
            val a = Math.toRadians(gradient.optDouble("angle", 90.0))
            val dx = (cos(a) * r.width() / 2).toFloat()
            val dy = (sin(a) * r.height() / 2).toFloat()
            paint.shader = LinearGradient(r.centerX() - dx, r.centerY() - dy, r.centerX() + dx, r.centerY() + dy, colors, null, Shader.TileMode.CLAMP)
        }
        paint.alpha = (opacity.coerceIn(0.0, 1.0) * 255).toInt()
        return paint
    }

    private fun shadow(paint: Paint, l: JSONObject) {
        val s = l.optJSONObject("shadow") ?: return
        val blur = s.optDouble("blur", 4.0).toFloat().coerceAtLeast(0.1f)
        paint.setShadowLayer(blur, s.optDouble("dx", 0.0).toFloat(), s.optDouble("dy", 2.0).toFloat(), color(s.optString("color"), Color.BLACK, 0.6))
    }

    private fun drawShape(canvas: Canvas, l: JSONObject, r: RectF, opacity: Double) {
        val paint = fillPaint(l.optJSONObject("fill"), r, opacity)
        shadow(paint, l)
        val radius = l.optDouble("radius", 0.0).toFloat()
        when (l.optString("shape")) {
            "oval" -> canvas.drawOval(r, paint)
            "line" -> {
                paint.style = Paint.Style.STROKE
                paint.strokeWidth = r.height()
                paint.strokeCap = Paint.Cap.ROUND
                canvas.drawLine(r.left, r.centerY(), r.right, r.centerY(), paint)
            }
            else -> canvas.drawRoundRect(r, radius, radius, paint)
        }
        val stroke = l.optJSONObject("stroke") ?: return
        val outline = Paint(Paint.ANTI_ALIAS_FLAG)
        outline.style = Paint.Style.STROKE
        outline.strokeWidth = stroke.optDouble("width", 2.0).toFloat()
        outline.color = color(stroke.optString("color"), Color.WHITE, opacity)
        if (l.optString("shape") == "oval") canvas.drawOval(r, outline) else canvas.drawRoundRect(r, radius, radius, outline)
    }

    private fun typeface(l: JSONObject): Typeface {
        val style = when {
            l.optBoolean("bold") && l.optBoolean("italic") -> Typeface.BOLD_ITALIC
            l.optBoolean("bold") -> Typeface.BOLD
            l.optBoolean("italic") -> Typeface.ITALIC
            else -> Typeface.NORMAL
        }
        val file = l.optString("fontFile")
        if (file.isNotEmpty()) runCatching { return Typeface.create(Typeface.createFromFile(File(file)), style) }
        val family = when (l.optString("font")) {
            "serif" -> "serif"
            "mono" -> "monospace"
            "condensed" -> "sans-serif-condensed"
            "rounded" -> "sans-serif-medium"
            else -> "sans-serif"
        }
        return Typeface.create(family, style)
    }

    private fun drawText(canvas: Canvas, l: JSONObject, r: RectF, opacity: Double, text: String) {
        val paint = TextPaint(Paint.ANTI_ALIAS_FLAG)
        paint.color = color(l.optString("color"), Color.WHITE, opacity)
        paint.textSize = l.optDouble("size", 18.0).toFloat()
        paint.typeface = typeface(l)
        shadow(paint, l)
        val align = when (l.optString("align")) {
            "center" -> Layout.Alignment.ALIGN_CENTER
            "right" -> Layout.Alignment.ALIGN_OPPOSITE
            else -> Layout.Alignment.ALIGN_NORMAL
        }
        val layout = StaticLayout.Builder.obtain(text, 0, text.length, paint, max(1, r.width().toInt()))
            .setAlignment(align)
            .setMaxLines(l.optInt("lines", 1).coerceIn(1, 20))
            .setEllipsize(TextUtils.TruncateAt.END)
            .setIncludePad(false)
            .build()
        canvas.translate(r.left, r.top)
        layout.draw(canvas)
    }

    private fun drawIcon(context: Context, canvas: Canvas, l: JSONObject, r: RectF, opacity: Double) {
        val asset = l.optString("fontAsset")
        val face = iconFonts.getOrPut(asset) { Typeface.createFromAsset(context.applicationContext.assets, asset) }
        val paint = Paint(Paint.ANTI_ALIAS_FLAG)
        paint.typeface = face
        paint.color = color(l.optString("color"), Color.WHITE, opacity)
        paint.textSize = min(r.width(), r.height())
        paint.textAlign = Paint.Align.CENTER
        val glyph = String(Character.toChars(l.optInt("glyph", 0x20)))
        val fm = paint.fontMetrics
        canvas.drawText(glyph, r.centerX(), r.centerY() - (fm.ascent + fm.descent) / 2f, paint)
    }

    /** A picture from the phone, read at a size close to what is drawn so a large photo never runs the widget out of memory. */
    private fun drawImage(canvas: Canvas, l: JSONObject, r: RectF, opacity: Double) {
        val path = l.optString("path")
        if (!path.startsWith("/") || path.split("/").contains("..")) return
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeFile(path, bounds)
        if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return
        var sample = 1
        while (bounds.outWidth / (sample * 2) >= 1024 || bounds.outHeight / (sample * 2) >= 1024) sample *= 2
        val image = BitmapFactory.decodeFile(path, BitmapFactory.Options().apply { inSampleSize = sample }) ?: return
        val iw = image.width.toFloat()
        val ih = image.height.toFloat()
        val cover = l.optString("fit") != "contain"
        val scale = if (cover) max(r.width() / iw, r.height() / ih) else min(r.width() / iw, r.height() / ih)
        val src = if (cover) {
            val sw = r.width() / scale
            val sh = r.height() / scale
            Rect(((iw - sw) / 2).toInt(), ((ih - sh) / 2).toInt(), ((iw + sw) / 2).toInt(), ((ih + sh) / 2).toInt())
        } else Rect(0, 0, image.width, image.height)
        val dst = if (cover) r else RectF(r.centerX() - iw * scale / 2, r.centerY() - ih * scale / 2, r.centerX() + iw * scale / 2, r.centerY() + ih * scale / 2)
        val radius = l.optDouble("radius", 0.0).toFloat()
        val clip = Path().apply { addRoundRect(dst, radius, radius, Path.Direction.CW) }
        canvas.clipPath(clip)
        val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
        paint.alpha = (opacity * 255).toInt()
        canvas.drawBitmap(image, src, dst, paint)
        image.recycle()
    }

    private fun drawProgress(canvas: Canvas, l: JSONObject, r: RectF, opacity: Double, value: String) {
        val max = l.optDouble("max", 100.0).coerceAtLeast(0.0001)
        val fraction = ((value.trim().toDoubleOrNull() ?: 0.0) / max).coerceIn(0.0, 1.0).toFloat()
        val thick = l.optDouble("thick", 8.0).toFloat()
        val track = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = color(l.optString("track"), Color.DKGRAY, opacity) }
        val bar = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = color(l.optString("color"), Color.GREEN, opacity) }
        if (l.optString("style") == "bar") {
            val radius = r.height() / 2
            canvas.drawRoundRect(r, radius, radius, track)
            if (fraction > 0f) canvas.drawRoundRect(RectF(r.left, r.top, r.left + r.width() * fraction, r.bottom), radius, radius, bar)
            return
        }
        for (p in listOf(track, bar)) { p.style = Paint.Style.STROKE; p.strokeWidth = thick; p.strokeCap = Paint.Cap.ROUND }
        val ring = RectF(r.left + thick / 2, r.top + thick / 2, r.right - thick / 2, r.bottom - thick / 2)
        canvas.drawArc(ring, 0f, 360f, false, track)
        if (fraction > 0f) canvas.drawArc(ring, l.optDouble("start", -90.0).toFloat(), 360f * fraction, false, bar)
    }

    /** What a tap at (px, py) in a w by h widget opens: the top layer under it that has a tap, else the design's own tap. */
    fun tapAt(design: JSONObject, w: Int, h: Int, px: Float, py: Float): String? {
        val f = fit(design, w, h)
        val x = (px - f.ox) / f.scale
        val y = (py - f.oy) / f.scale
        val layers = design.optJSONArray("layers")
        for (i in (layers?.length() ?: 0) - 1 downTo 0) {
            val l = layers?.optJSONObject(i) ?: continue
            val tap = l.optString("tap")
            if (tap.isEmpty()) continue
            val r = box(l)
            // Turn the point back by the layer's rotation, so a turned layer is hit where it is drawn.
            val a = Math.toRadians(-l.optDouble("rot", 0.0))
            val dx = x - r.centerX()
            val dy = y - r.centerY()
            val rx = (dx * cos(a) - dy * sin(a)).toFloat() + r.centerX()
            val ry = (dx * sin(a) + dy * cos(a)).toFloat() + r.centerY()
            if (r.contains(rx, ry)) return tap
        }
        return design.optString("tap").ifEmpty { null }
    }
}
