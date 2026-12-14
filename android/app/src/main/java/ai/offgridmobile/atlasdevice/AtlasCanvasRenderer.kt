package ai.offgridmobile.atlasdevice

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BlendMode
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.os.Build
import org.json.JSONArray
import org.json.JSONObject
import java.util.Date
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin

/**
 * Draws a canvas widget design into a picture. The app sends the design already worked out (src/widgets/canvas/resolveCanvas.ts,
 * render version 3): layers in canvas units, drawn first to last, groups holding their own layers. Texts, values, colors and
 * properties may hold live markers (\u0001x:formula\u0002) that CanvasFormula.kt works out at each redraw from the time, the
 * phone's state and the widget's own switches, so a clock keeps ticking and a switch flips while the app is closed.
 * Each layer is drawn on its own; one that fails is left out and the rest still draw.
 */
object AtlasCanvasRenderer {
    private val HEX = Regex("^#([0-9a-fA-F]{6}|[0-9a-fA-F]{8})$")

    /** What drawing needs: the formula context, and the music cover, read once per redraw only when a layer asks for it. */
    class Env(val context: Context, val ctx: CanvasFormula.Ctx, cover: () -> Bitmap?) {
        val cover: Bitmap? by lazy(cover)
        fun live(text: String): String = CanvasFormula.fill(text, ctx)
    }

    /** #RRGGBB or #AARRGGBB, with the layer's opacity on top; anything else is the fallback. */
    fun color(value: String?, fallback: Int, alpha: Double = 1.0): Int {
        val base = if (value != null && HEX.matches(value.trim())) Color.parseColor(value.trim()) else fallback
        val a = (Color.alpha(base) * alpha.coerceIn(0.0, 1.0)).toInt()
        return Color.argb(a, Color.red(base), Color.green(base), Color.blue(base))
    }

    /** Where the design sits in a picture of w by h pixels: its scale and offset, so it fits and is centered. */
    class Fit(val scale: Float, val ox: Float, val oy: Float, val dw: Float, val dh: Float)

    fun fit(design: JSONObject, w: Int, h: Int): Fit {
        val dw = design.optDouble("w", 400.0).coerceIn(50.0, 1000.0).toFloat()
        val dh = design.optDouble("h", 200.0).coerceIn(50.0, 1000.0).toFloat()
        val scale = min(w / dw, h / dh)
        return Fit(scale, (w - dw * scale) / 2f, (h - dh * scale) / 2f, dw, dh)
    }

    /** What the design reads from the phone, so a redraw reads only that. */
    fun kindsOf(design: JSONObject): Set<String> {
        val live = design.optJSONObject("live") ?: return setOf("battery", "media", "notif", "other")
        return listOf("clock", "battery", "media", "notif", "other").filter { live.optBoolean(it) }.toSet()
    }

    /** The drawing context for a widget: now, the phone as it is and the widget's own switch values. */
    fun env(context: Context, design: JSONObject, globals: Map<String, String>): Env {
        val phone = CanvasPhone(AtlasCanvasLive.read(context, kindsOf(design)))
        return Env(context, CanvasFormula.Ctx(Date(), globals, phone), { AtlasCanvasLive.cover(context) })
    }

    fun render(design: JSONObject, size: Pair<Int, Int>, env: Env): Bitmap {
        val (w, h) = size
        val bitmap = Bitmap.createBitmap(max(1, w), max(1, h), Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bitmap)
        val f = fit(design, w, h)
        canvas.translate(f.ox, f.oy)
        canvas.scale(f.scale, f.scale)
        val bg = design.optJSONObject("bg") ?: JSONObject()
        val radius = bg.optDouble("radius", 16.0).toFloat()
        val area = RectF(0f, 0f, f.dw, f.dh)
        runCatching { canvas.drawRoundRect(area, radius, radius, AtlasCanvasDraw.fillPaint(env, bg, area, bg.optDouble("opacity", 1.0))) }
        drawAll(canvas, design.optJSONArray("layers"), env)
        return bitmap
    }

    fun drawAll(canvas: Canvas, layers: JSONArray?, env: Env) {
        for (i in 0 until (layers?.length() ?: 0)) {
            val layer = layers?.optJSONObject(i) ?: continue
            val saved = canvas.saveCount
            runCatching { drawLayer(canvas, layer, env) }
            canvas.restoreToCount(saved)
        }
    }

    /** A layer with its live parts worked out: null when its visibility formula says hide, else with property formulas applied. */
    fun live(raw: JSONObject, env: Env): JSONObject? {
        raw.optString("vis").takeIf { it.isNotEmpty() }?.let { if (!CanvasFormula.truthy(env.live(it))) return null }
        val f = raw.optJSONObject("f") ?: return raw
        val l = JSONObject(raw.toString())
        for (key in f.keys()) {
            val v = env.live(f.optString(key))
            if (key == "fill.color") { l.put("fill", JSONObject().put("color", v)); continue }
            when (l.opt(key)) {
                is Number -> v.trim().toDoubleOrNull()?.takeIf { it.isFinite() }?.let { l.put(key, it) }
                is Boolean -> l.put(key, CanvasFormula.truthy(v))
                else -> l.put(key, v)
            }
        }
        return l
    }

    private val BLENDS = mapOf(
        "multiply" to "MULTIPLY", "screen" to "SCREEN", "overlay" to "OVERLAY", "darken" to "DARKEN",
        "lighten" to "LIGHTEN", "add" to "PLUS", "difference" to "DIFFERENCE",
    )

    /** Moves to the layer's box, turns and sizes it around its middle; a softened or blended layer is drawn on its own first. */
    private fun drawLayer(canvas: Canvas, raw: JSONObject, env: Env) {
        val l = live(raw, env) ?: return
        val r = AtlasCanvasDraw.box(l)
        val opacity = l.optDouble("op", 1.0).coerceIn(0.0, 1.0)
        if (opacity <= 0.0 || r.width() <= 0f || r.height() <= 0f) return
        canvas.translate(r.left, r.top)
        val w = r.width()
        val h = r.height()
        canvas.rotate(l.optDouble("rot", 0.0).toFloat(), w / 2, h / 2)
        val sc = l.optDouble("sc", 1.0).toFloat().coerceIn(0.05f, 10f)
        if (sc != 1f) canvas.scale(sc, sc, w / 2, h / 2)
        val blur = l.optDouble("blur", 0.0).toFloat().coerceIn(0f, 25f)
        val blend = BLENDS[l.optString("blend")]
        if (blend != null && Build.VERSION.SDK_INT >= 29) {
            val paint = Paint().apply { blendMode = BlendMode.valueOf(blend) }
            canvas.saveLayer(RectF(-blur * 3, -blur * 3, w + blur * 3, h + blur * 3), paint)
        }
        AtlasCanvasDraw.kind(canvas, l, env, opacity, blur)
    }

    /** A group: its fill, then its layers in its own box, cut to its shape when it clips. */
    fun drawGroup(canvas: Canvas, l: JSONObject, env: Env, opacity: Double) {
        val area = RectF(0f, 0f, l.optDouble("w", 10.0).toFloat(), l.optDouble("h", 10.0).toFloat())
        val radius = l.optDouble("radius", 0.0).toFloat()
        val clip = l.optString("clip")
        val saved = canvas.saveCount
        if (opacity < 1.0) canvas.saveLayerAlpha(RectF(-area.width(), -area.height(), area.width() * 2, area.height() * 2), (opacity * 255).toInt())
        when (clip) {
            "rect" -> canvas.clipPath(Path().apply { addRoundRect(area, radius, radius, Path.Direction.CW) })
            "oval" -> canvas.clipPath(Path().apply { addOval(area, Path.Direction.CW) })
        }
        l.optJSONObject("fill")?.let { canvas.drawRoundRect(area, radius, radius, AtlasCanvasDraw.fillPaint(env, it, area, 1.0)) }
        drawAll(canvas, l.optJSONArray("children"), env)
        canvas.restoreToCount(saved)
    }

    /** Turns a point back into a layer's own box, undoing its place, turn and size. */
    private fun local(l: JSONObject, x: Float, y: Float): Pair<Float, Float> {
        val r = AtlasCanvasDraw.box(l)
        val cx = r.width() / 2
        val cy = r.height() / 2
        val dx = x - r.left - cx
        val dy = y - r.top - cy
        val a = Math.toRadians(-l.optDouble("rot", 0.0))
        val sc = l.optDouble("sc", 1.0).toFloat().coerceIn(0.05f, 10f)
        val rx = (dx * cos(a) - dy * sin(a)).toFloat() / sc
        val ry = (dx * sin(a) + dy * cos(a)).toFloat() / sc
        return Pair(rx + cx, ry + cy)
    }

    /** The top tap under a point among these layers (in their parent's units), looking inside groups. */
    private fun tapIn(layers: JSONArray?, x: Float, y: Float, env: Env): String? {
        for (i in (layers?.length() ?: 0) - 1 downTo 0) {
            val l = layers?.optJSONObject(i)?.let { live(it, env) } ?: continue
            if (l.optDouble("op", 1.0) <= 0.0) continue
            val (lx, ly) = local(l, x, y)
            if (lx < 0 || ly < 0 || lx > l.optDouble("w", 0.0) || ly > l.optDouble("h", 0.0)) continue
            if (l.optString("k") == "group") tapIn(l.optJSONArray("children"), lx, ly, env)?.let { return it }
            l.optString("tap").takeIf { it.isNotEmpty() }?.let { return env.live(it) }
        }
        return null
    }

    /** What a tap at a point of a w by h widget does: the top layer under it that has a tap, else the design's own tap. */
    fun tapAt(design: JSONObject, size: Pair<Int, Int>, point: Pair<Float, Float>, env: Env): String? {
        val f = fit(design, size.first, size.second)
        val x = (point.first - f.ox) / f.scale
        val y = (point.second - f.oy) / f.scale
        return tapIn(design.optJSONArray("layers"), x, y, env) ?: design.optString("tap").ifEmpty { null }
    }
}
