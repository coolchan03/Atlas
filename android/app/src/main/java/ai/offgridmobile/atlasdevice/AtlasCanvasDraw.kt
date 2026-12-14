package ai.offgridmobile.atlasdevice

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.BlurMaskFilter
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.ColorMatrix
import android.graphics.ColorMatrixColorFilter
import android.graphics.LinearGradient
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PathMeasure
import android.graphics.RadialGradient
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.Shader
import android.graphics.Typeface
import android.text.Layout
import android.text.StaticLayout
import android.text.TextPaint
import android.text.TextUtils
import androidx.core.graphics.PathParser
import org.json.JSONObject
import java.io.File
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin

/**
 * Draws one layer of a canvas widget in its own box, from (0, 0) to (w, h), with its live values already worked out. Shapes, charts
 * and value colors follow AtlasCanvasGeometry.kt, which matches the app's preview.
 */
object AtlasCanvasDraw {
    private val iconFonts = HashMap<String, Typeface>()
    private val fontFiles = HashMap<String, Typeface>()
    private val paths = object : LinkedHashMap<String, Path>(32, 0.75f, true) {
        override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, Path>?) = size > 64
    }

    fun box(l: JSONObject): RectF {
        val x = l.optDouble("x", 0.0).toFloat()
        val y = l.optDouble("y", 0.0).toFloat()
        return RectF(x, y, x + l.optDouble("w", 10.0).toFloat(), y + l.optDouble("h", 10.0).toFloat())
    }

    private fun size(l: JSONObject) = Pair(l.optDouble("w", 10.0), l.optDouble("h", 10.0))

    fun kind(canvas: Canvas, l: JSONObject, env: AtlasCanvasRenderer.Env, opacity: Double, blur: Float) {
        when (l.optString("k")) {
            "shape" -> shape(canvas, l, env, opacity, blur)
            "text" -> text(canvas, l, env, opacity, blur)
            "icon" -> icon(canvas, l, env, opacity, blur)
            "image" -> image(canvas, l, env, opacity)
            "progress" -> progress(canvas, l, env, opacity, blur)
            "chart" -> chart(canvas, l, env, opacity, blur)
            "group" -> AtlasCanvasRenderer.drawGroup(canvas, l, env, opacity)
        }
    }

    private fun c(value: String?, fallback: Int, opacity: Double) = AtlasCanvasRenderer.color(value, fallback, opacity)

    /** A solid color, or a gradient: linear (angle 0 runs left to right, 90 top to bottom) or radial from the middle. */
    fun fillPaint(env: AtlasCanvasRenderer.Env, fill: JSONObject?, r: RectF, opacity: Double): Paint {
        val paint = Paint(Paint.ANTI_ALIAS_FLAG)
        paint.color = c(fill?.optString("color")?.let { env.live(it) }, Color.BLACK, 1.0)
        val gradient = fill?.optJSONObject("gradient")
        val list = gradient?.optJSONArray("colors")
        if (list != null && list.length() >= 2) {
            val colors = IntArray(list.length()) { c(env.live(list.optString(it)), Color.BLACK, 1.0) }
            paint.shader = if (gradient.optBoolean("radial")) {
                RadialGradient(r.centerX(), r.centerY(), max(1f, max(r.width(), r.height()) / 2), colors, null, Shader.TileMode.CLAMP)
            } else {
                val a = Math.toRadians(gradient.optDouble("angle", 90.0))
                val dx = (cos(a) * r.width() / 2).toFloat()
                val dy = (sin(a) * r.height() / 2).toFloat()
                LinearGradient(r.centerX() - dx, r.centerY() - dy, r.centerX() + dx, r.centerY() + dy, colors, null, Shader.TileMode.CLAMP)
            }
        }
        paint.alpha = (Color.alpha(paint.color) * opacity.coerceIn(0.0, 1.0)).toInt()
        return paint
    }

    /** The layer's shadow and softening on a paint. */
    private fun effects(paint: Paint, l: JSONObject, env: AtlasCanvasRenderer.Env, blur: Float) {
        if (blur > 0f) paint.maskFilter = BlurMaskFilter(blur, BlurMaskFilter.Blur.NORMAL)
        val s = l.optJSONObject("shadow") ?: return
        val radius = s.optDouble("blur", 4.0).toFloat().coerceIn(0.1f, 25f)
        paint.setShadowLayer(radius, s.optDouble("dx", 0.0).toFloat(), s.optDouble("dy", 2.0).toFloat(), c(env.live(s.optString("color")), Color.BLACK, 0.6))
    }

    private fun parsed(d: String): Path? = synchronized(paths) {
        paths[d]?.let { return Path(it) }
        val p = runCatching { PathParser.createPathFromPathData(d) }.getOrNull() ?: return null
        paths[d] = p
        Path(p)
    }

    private fun outline(l: JSONObject, w: Float, h: Float): Path? {
        val (dw, dh) = size(l)
        return when (val shape = l.optString("shape")) {
            "path" -> parsed(l.optString("d"))?.also { p ->
                val m = Matrix()
                m.setScale(w / l.optDouble("vw", 100.0).toFloat().coerceAtLeast(0.01f), h / l.optDouble("vh", 100.0).toFloat().coerceAtLeast(0.01f))
                p.transform(m)
            }
            "triangle", "polygon", "star", "crescent" ->
                parsed(AtlasCanvasGeometry.shapePath(shape, dw, dh, l.optDouble("sides", 6.0), l.optDouble("inner", 0.5), l.optDouble("cut", 0.5)))
            else -> null
        }
    }

    private fun shape(canvas: Canvas, l: JSONObject, env: AtlasCanvasRenderer.Env, opacity: Double, blur: Float) {
        val (dw, dh) = size(l)
        val w = dw.toFloat()
        val h = dh.toFloat()
        val r = RectF(0f, 0f, w, h)
        val paint = fillPaint(env, l.optJSONObject("fill"), r, opacity)
        effects(paint, l, env, blur)
        val radius = l.optDouble("radius", 0.0).toFloat()
        val stroke = l.optJSONObject("stroke")
        when (val shape = l.optString("shape")) {
            "oval" -> canvas.drawOval(r, paint)
            "line" -> {
                paint.style = Paint.Style.STROKE; paint.strokeWidth = h; paint.strokeCap = Paint.Cap.ROUND
                canvas.drawLine(0f, h / 2, w, h / 2, paint)
                return
            }
            "arc" -> {
                val width = stroke?.optDouble("width", 0.0)?.takeIf { it > 0 } ?: 6.0
                val o = AtlasCanvasGeometry.arcOval(dw, dh, width)
                paint.style = Paint.Style.STROKE; paint.strokeWidth = width.toFloat(); paint.strokeCap = Paint.Cap.ROUND
                val sweep = AtlasCanvasGeometry.clampSweep(l.optDouble("sweep", 270.0)).toFloat()
                canvas.drawArc(RectF(o[0].toFloat(), o[1].toFloat(), o[2].toFloat(), o[3].toFloat()), l.optDouble("start", 0.0).toFloat(), sweep, false, paint)
                return
            }
            "rect" -> canvas.drawRoundRect(r, radius, radius, paint)
            else -> outline(l, w, h)?.let { canvas.drawPath(it, paint) } ?: if (shape.isEmpty()) canvas.drawRoundRect(r, radius, radius, paint) else Unit
        }
        if (stroke == null) return
        val line = Paint(Paint.ANTI_ALIAS_FLAG)
        line.style = Paint.Style.STROKE
        line.strokeWidth = stroke.optDouble("width", 2.0).toFloat()
        line.color = c(env.live(stroke.optString("color")), Color.WHITE, opacity)
        when (l.optString("shape")) {
            "oval" -> canvas.drawOval(r, line)
            "rect", "" -> canvas.drawRoundRect(r, radius, radius, line)
            else -> outline(l, w, h)?.let { canvas.drawPath(it, line) }
        }
    }

    private fun typeface(l: JSONObject): Typeface {
        val style = when {
            l.optBoolean("bold") && l.optBoolean("italic") -> Typeface.BOLD_ITALIC
            l.optBoolean("bold") -> Typeface.BOLD
            l.optBoolean("italic") -> Typeface.ITALIC
            else -> Typeface.NORMAL
        }
        val file = l.optString("fontFile")
        if (file.startsWith("/") && !file.split("/").contains("..")) {
            val face = synchronized(fontFiles) { fontFiles[file] ?: runCatching { Typeface.createFromFile(File(file)) }.getOrNull()?.also { fontFiles[file] = it } }
            if (face != null) return Typeface.create(face, style)
        }
        val family = when (l.optString("font")) {
            "serif" -> "serif"; "mono" -> "monospace"; "condensed" -> "sans-serif-condensed"; "rounded" -> "sans-serif-medium"; else -> "sans-serif"
        }
        return Typeface.create(family, style)
    }

    private fun textPaint(l: JSONObject, env: AtlasCanvasRenderer.Env, opacity: Double, blur: Float): TextPaint {
        val paint = TextPaint(Paint.ANTI_ALIAS_FLAG)
        paint.color = c(env.live(l.optString("color")), Color.WHITE, opacity)
        paint.textSize = l.optDouble("size", 18.0).toFloat().coerceIn(1f, 300f)
        paint.typeface = typeface(l)
        paint.letterSpacing = l.optDouble("spacing", 0.0).toFloat().coerceIn(-0.5f, 2f)
        paint.textSkewX = -0.5f * l.optDouble("skew", 0.0).toFloat().coerceIn(-1f, 1f)
        effects(paint, l, env, blur)
        return paint
    }

    /** The outline is drawn under the letters, so a thick one does not eat into them. */
    private fun withOutline(l: JSONObject, env: AtlasCanvasRenderer.Env, paint: TextPaint, opacity: Double, draw: (TextPaint) -> Unit) {
        val o = l.optJSONObject("outline")
        if (o != null) {
            val edge = TextPaint(paint)
            edge.style = Paint.Style.STROKE
            edge.strokeWidth = o.optDouble("width", 2.0).toFloat().coerceIn(0f, 30f) * 2
            edge.strokeJoin = Paint.Join.ROUND
            edge.color = c(env.live(o.optString("color")), Color.BLACK, opacity)
            edge.clearShadowLayer()
            draw(edge)
        }
        draw(paint)
    }

    private fun text(canvas: Canvas, l: JSONObject, env: AtlasCanvasRenderer.Env, opacity: Double, blur: Float) {
        val (dw, dh) = size(l)
        val text = env.live(l.optString("text"))
        val paint = textPaint(l, env, opacity, blur)
        val curve = l.optDouble("curve", 0.0)
        if (curve != 0.0) {
            val r = max(dw / 2, dw * 180 / (PI * kotlin.math.abs(curve)))
            val d = if (curve > 0) "M0 $dh A$r $r 0 0 1 $dw $dh" else "M0 ${paint.textSize} A$r $r 0 0 0 $dw ${paint.textSize}"
            val path = parsed(d) ?: return
            paint.textAlign = Paint.Align.CENTER
            val length = PathMeasure(path, false).length
            withOutline(l, env, paint, opacity) { p -> canvas.drawTextOnPath(text.lineSequence().firstOrNull() ?: "", path, length / 2, 0f, p) }
            return
        }
        val align = when (l.optString("align")) {
            "center" -> Layout.Alignment.ALIGN_CENTER
            "right" -> Layout.Alignment.ALIGN_OPPOSITE
            else -> Layout.Alignment.ALIGN_NORMAL
        }
        val lines = l.optInt("lines", 1).coerceIn(1, 20)
        withOutline(l, env, paint, opacity) { p ->
            val layout = StaticLayout.Builder.obtain(text, 0, text.length, p, max(1, dw.toInt()))
                .setAlignment(align).setMaxLines(lines).setEllipsize(TextUtils.TruncateAt.END).setIncludePad(false).build()
            canvas.save()
            canvas.clipRect(-dw.toFloat(), -dh.toFloat(), dw.toFloat() * 2, dh.toFloat() * 2)
            layout.draw(canvas)
            canvas.restore()
        }
    }

    private fun icon(canvas: Canvas, l: JSONObject, env: AtlasCanvasRenderer.Env, opacity: Double, blur: Float) {
        val (dw, dh) = size(l)
        val glyph = if (l.has("icon")) {
            l.optJSONObject("glyphs")?.optInt(env.live(l.optString("icon")).trim(), 0) ?: 0
        } else l.optInt("glyph", 0)
        if (glyph <= 0x20) return
        val asset = l.optString("fontAsset")
        val face = synchronized(iconFonts) { iconFonts.getOrPut(asset) { Typeface.createFromAsset(env.context.applicationContext.assets, asset) } }
        val paint = Paint(Paint.ANTI_ALIAS_FLAG)
        paint.typeface = face
        paint.color = c(env.live(l.optString("color")), Color.WHITE, opacity)
        paint.textSize = min(dw, dh).toFloat()
        paint.textAlign = Paint.Align.CENTER
        effects(paint, l, env, blur)
        val fm = paint.fontMetrics
        canvas.drawText(String(Character.toChars(glyph)), dw.toFloat() / 2, dh.toFloat() / 2 - (fm.ascent + fm.descent) / 2f, paint)
    }

    /** A picture from the phone, read at a size close to what is drawn so a large photo never runs the widget out of memory. */
    private fun load(path: String): Bitmap? {
        if (!path.startsWith("/") || path.split("/").contains("..")) return null
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeFile(path, bounds)
        if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null
        var sample = 1
        while (bounds.outWidth / (sample * 2) >= 1024 || bounds.outHeight / (sample * 2) >= 1024) sample *= 2
        return BitmapFactory.decodeFile(path, BitmapFactory.Options().apply { inSampleSize = sample })
    }

    /** Saturation (0 grey, 1 as it is, 2 extra), then a tint over the grey shading when one is set. */
    private fun filter(l: JSONObject, env: AtlasCanvasRenderer.Env): ColorMatrixColorFilter? {
        val tint = l.optString("tint").takeIf { it.isNotEmpty() }?.let { c(env.live(it), Color.WHITE, 1.0) }
        val sat = l.optDouble("sat", 1.0).toFloat().coerceIn(0f, 2f)
        if (tint == null && sat == 1f) return null
        val m = ColorMatrix().apply { setSaturation(if (tint != null) 0f else sat) }
        if (tint != null) m.postConcat(ColorMatrix().apply { setScale(Color.red(tint) / 255f, Color.green(tint) / 255f, Color.blue(tint) / 255f, 1f) })
        return ColorMatrixColorFilter(m)
    }

    private fun image(canvas: Canvas, l: JSONObject, env: AtlasCanvasRenderer.Env, opacity: Double) {
        val (dw, dh) = size(l)
        val r = RectF(0f, 0f, dw.toFloat(), dh.toFloat())
        val path = env.live(l.optString("path"))
        val cover = path == "mi:cover"
        val picture = (if (cover) env.cover else load(path)) ?: return
        val iw = picture.width.toFloat()
        val ih = picture.height.toFloat()
        val fill = l.optString("fit") != "contain"
        val scale = if (fill) max(r.width() / iw, r.height() / ih) else min(r.width() / iw, r.height() / ih)
        val src = if (fill) {
            val sw = r.width() / scale
            val sh = r.height() / scale
            Rect(((iw - sw) / 2).toInt(), ((ih - sh) / 2).toInt(), ((iw + sw) / 2).toInt(), ((ih + sh) / 2).toInt())
        } else Rect(0, 0, picture.width, picture.height)
        val dst = if (fill) r else RectF(r.centerX() - iw * scale / 2, r.centerY() - ih * scale / 2, r.centerX() + iw * scale / 2, r.centerY() + ih * scale / 2)
        val radius = l.optDouble("radius", 0.0).toFloat()
        canvas.save()
        canvas.clipPath(Path().apply { addRoundRect(dst, radius, radius, Path.Direction.CW) })
        val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
        paint.alpha = (opacity * 255).toInt()
        paint.colorFilter = filter(l, env)
        canvas.drawBitmap(picture, src, dst, paint)
        canvas.restore()
        if (!cover) picture.recycle()
    }

    private fun stops(l: JSONObject): List<AtlasCanvasGeometry.Stop> {
        val list = l.optJSONArray("stops") ?: return emptyList()
        return (0 until list.length()).mapNotNull { list.optJSONObject(it) }.map { AtlasCanvasGeometry.Stop(it.optDouble("at", 0.0), it.optString("color")) }
    }

    private fun stroked(color: Int, width: Float, blur: Float): Paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        this.color = color; style = Paint.Style.STROKE; strokeWidth = width; strokeCap = Paint.Cap.ROUND; strokeJoin = Paint.Join.ROUND
        if (blur > 0f) maskFilter = BlurMaskFilter(blur, BlurMaskFilter.Blur.NORMAL)
    }

    private fun progress(canvas: Canvas, l: JSONObject, env: AtlasCanvasRenderer.Env, opacity: Double, blur: Float) {
        val (dw, dh) = size(l)
        val value = env.live(l.optString("value")).trim().toDoubleOrNull()?.takeIf { it.isFinite() } ?: 0.0
        val fraction = (value / l.optDouble("max", 100.0).let { if (it == 0.0) 1.0 else it }).coerceIn(0.0, 1.0).toFloat()
        val fg = c(AtlasCanvasGeometry.stopColor(stops(l), value, env.live(l.optString("color"))), Color.GREEN, opacity)
        val track = c(env.live(l.optString("track")), Color.DKGRAY, opacity)
        if (l.optString("style") == "bar") {
            val r = RectF(0f, 0f, dw.toFloat(), dh.toFloat())
            val radius = r.height() / 2
            canvas.drawRoundRect(r, radius, radius, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = track })
            if (fraction > 0f) canvas.drawRoundRect(RectF(0f, 0f, r.width() * fraction, r.height()), radius, radius, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = fg })
            return
        }
        val thick = l.optDouble("thick", 8.0)
        val o = AtlasCanvasGeometry.arcOval(dw, dh, thick)
        val oval = RectF(o[0].toFloat(), o[1].toFloat(), o[2].toFloat(), o[3].toFloat())
        val start = l.optDouble("start", -90.0).toFloat()
        val sweep = AtlasCanvasGeometry.clampSweep(l.optDouble("sweep", 360.0)).toFloat()
        canvas.drawArc(oval, start, sweep, false, stroked(track, thick.toFloat(), blur))
        if (fraction > 0f) canvas.drawArc(oval, start, sweep * fraction, false, stroked(fg, thick.toFloat(), blur))
    }

    private fun chart(canvas: Canvas, l: JSONObject, env: AtlasCanvasRenderer.Env, opacity: Double, blur: Float) {
        val (dw, dh) = size(l)
        val values = AtlasCanvasGeometry.chartValues(env.live(l.optString("values")))
        if (values.isEmpty()) return
        val range = AtlasCanvasGeometry.chartRange(values, env.live(l.optString("min", "auto")), env.live(l.optString("max", "auto")))
        val hl = if (l.has("hl")) AtlasCanvasGeometry.highlight(env.live(l.optString("hl"))) else -1
        val color = env.live(l.optString("color"))
        val hlColor = c(env.live(l.optString("hlColor")), Color.WHITE, opacity)
        val stops = stops(l)
        val thick = l.optDouble("thick", 3.0)
        if (l.optString("style", "bars") == "bars") {
            val track = Paint(Paint.ANTI_ALIAS_FLAG).apply { this.color = c(env.live(l.optString("track")), Color.TRANSPARENT, opacity) }
            AtlasCanvasGeometry.barBoxes(values, dw, dh, l.optDouble("gap", 0.25), range).forEachIndexed { i, b ->
                val rx = min(b.w / 2, 3.0).toFloat()
                canvas.drawRoundRect(RectF(b.x.toFloat(), 0f, (b.x + b.w).toFloat(), dh.toFloat()), rx, rx, track)
                val fill = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                    this.color = if (i == hl) hlColor else c(AtlasCanvasGeometry.stopColor(stops, values[i], color), Color.WHITE, opacity)
                    if (blur > 0f) maskFilter = BlurMaskFilter(blur, BlurMaskFilter.Blur.NORMAL)
                }
                if (b.h > 0) canvas.drawRoundRect(RectF(b.x.toFloat(), b.y.toFloat(), (b.x + b.w).toFloat(), (b.y + b.h).toFloat()), rx, rx, fill)
            }
            return
        }
        val pts = AtlasCanvasGeometry.linePoints(values, dw, dh, thick, range)
        val lineColor = c(AtlasCanvasGeometry.stopColor(stops, values.maxOrNull() ?: 0.0, color), Color.WHITE, opacity)
        val line = Path()
        pts.forEachIndexed { i, (x, y) -> if (i == 0) line.moveTo(x.toFloat(), y.toFloat()) else line.lineTo(x.toFloat(), y.toFloat()) }
        if (l.optString("style") == "area") {
            val area = Path(line)
            area.lineTo(dw.toFloat(), dh.toFloat()); area.lineTo(0f, dh.toFloat()); area.close()
            val under = Paint(Paint.ANTI_ALIAS_FLAG).apply { this.color = lineColor; alpha = (Color.alpha(lineColor) * 0.35).toInt() }
            canvas.drawPath(area, under)
        }
        canvas.drawPath(line, stroked(lineColor, thick.toFloat(), blur))
        pts.getOrNull(hl)?.let { (x, y) -> canvas.drawCircle(x.toFloat(), y.toFloat(), (thick * 1.5).toFloat(), Paint(Paint.ANTI_ALIAS_FLAG).apply { this.color = hlColor }) }
    }
}
