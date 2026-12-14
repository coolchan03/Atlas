package ai.offgridmobile.atlasdevice

import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sin
import kotlin.math.sqrt

/**
 * Shape outlines, chart scaling and value colors for the canvas widget, following src/widgets/canvas/canvasGeometry.ts so the
 * app's preview and the home-screen picture agree. Plain Kotlin with no Android parts, so it can be tested on its own. Outlines
 * are SVG path data in the layer's own box, from (0, 0) to (w, h), read by the renderer with PathParser.
 */
object AtlasCanvasGeometry {
    class Stop(val at: Double, val color: String)
    class Box(val x: Double, val y: Double, val w: Double, val h: Double)
    class Range(val lo: Double, val hi: Double)

    private fun r3(n: Double): Double = Math.round(n * 1000) / 1000.0
    private fun n(v: Double): String {
        val r = r3(v)
        if (r == floor(r) && abs(r) < 1e15) return r.toLong().toString()
        return java.math.BigDecimal.valueOf(r).stripTrailingZeros().toPlainString()
    }
    private fun pt(x: Double, y: Double): String = "${n(x)} ${n(y)}"

    /** Points around the box's oval, the first at 12 o'clock, alternating between the edge and `inner` of the way in. */
    private fun ring(w: Double, h: Double, count: Int, inner: Double = 1.0): String {
        val out = ArrayList<String>()
        for (i in 0 until count) {
            val a = -PI / 2 + i * 2 * PI / count
            val r = if (i % 2 == 1) inner else 1.0
            out.add((if (i == 0) "M" else "L") + pt(w / 2 + cos(a) * r * w / 2, h / 2 + sin(a) * r * h / 2))
        }
        return out.joinToString(" ") + " Z"
    }

    /** The oval with an equal oval cut out of its left side; `cut` is how much of the width is left lit, on the right. */
    private fun crescent(w: Double, h: Double, cut: Double): String {
        val d = 2 * min(0.95, max(0.05, cut))
        val x = 1 - d / 2
        val y = sqrt(max(0.0, 1 - d * d / 4))
        fun toBox(ux: Double, uy: Double) = pt((ux + 1) * w / 2, (uy + 1) * h / 2)
        val radii = pt(w / 2, h / 2)
        return "M${toBox(x - 1, -y)} A$radii 0 1 1 ${toBox(x - 1, y)} A$radii 0 0 0 ${toBox(x - 1, -y)} Z"
    }

    /** The outline of a triangle, polygon, star or crescent; empty for every other shape. */
    fun shapePath(shape: String, w: Double, h: Double, sides: Double, inner: Double, cut: Double): String = when (shape) {
        "triangle" -> "M${pt(w / 2, 0.0)} L${pt(w, h)} L${pt(0.0, h)} Z"
        "polygon" -> ring(w, h, max(3, min(12, sides.roundToInt())))
        "star" -> ring(w, h, 2 * max(3, min(12, sides.roundToInt())), max(0.1, min(0.9, inner)))
        "crescent" -> crescent(w, h, cut)
        else -> ""
    }

    /** The color for a value: the stop with the highest `at` the value reaches, or the fallback below every stop. */
    fun stopColor(stops: List<Stop>, value: Double, fallback: String): String {
        var out = fallback
        var best = Double.NEGATIVE_INFINITY
        for (s in stops) if (value >= s.at && s.at >= best) { best = s.at; out = s.color }
        return out
    }

    /** Numbers from a comma list; anything that is not a number counts as 0. At most 200. */
    fun chartValues(text: String): List<Double> {
        if (text.isBlank()) return emptyList()
        return text.split(',').take(200).map { v -> v.trim().toDoubleOrNull()?.takeIf { it.isFinite() } ?: 0.0 }
    }

    private fun given(s: String): Double? = if (s == "auto" || s.isBlank()) null else s.trim().toDoubleOrNull()?.takeIf { it.isFinite() }

    /** The chart's bottom and top: given numbers, or "auto" for 0 (or the lowest value below 0) and the highest value. */
    fun chartRange(values: List<Double>, minText: String, maxText: String): Range {
        val lowest = min(0.0, values.minOrNull() ?: 0.0)
        val lo = given(minText) ?: lowest
        val hiRaw = given(maxText) ?: max(values.maxOrNull() ?: Double.NEGATIVE_INFINITY, lo + 1)
        return Range(lo, if (hiRaw > lo) hiRaw else lo + 1)
    }

    private fun fraction(v: Double, range: Range): Double = max(0.0, min(1.0, (v - range.lo) / (range.hi - range.lo)))

    /** Each bar's box inside a chart w by h: equal slots, `gap` the empty share of each, heights from the bottom. */
    fun barBoxes(values: List<Double>, w: Double, h: Double, gap: Double, range: Range): List<Box> {
        val count = values.size
        if (count == 0) return emptyList()
        // Each bar sits in the middle of its own slot; gap is the share of the slot left empty, 0 to 0.9.
        val slot = w / count
        val bw = max(0.5, slot * (1 - max(0.0, min(0.9, gap))))
        return values.mapIndexed { i, v ->
            val f = fraction(v, range)
            Box(r3(i * slot + (slot - bw) / 2), r3(h - f * h), r3(bw), r3(f * h))
        }
    }

    /** The points of a line chart, spread evenly across w, inset by half the line width top and bottom. */
    fun linePoints(values: List<Double>, w: Double, h: Double, thick: Double, range: Range): List<Pair<Double, Double>> {
        val count = values.size
        val inset = thick / 2
        return values.mapIndexed { i, v ->
            val x = if (count == 1) w / 2 else i * w / (count - 1)
            Pair(r3(x), r3(h - inset - fraction(v, range) * (h - thick)))
        }
    }

    /** The oval an arc follows, inset by half the line width, as left, top, right, bottom. */
    fun arcOval(w: Double, h: Double, width: Double): DoubleArray {
        val rx = max(0.0, w / 2 - width / 2)
        val ry = max(0.0, h / 2 - width / 2)
        return doubleArrayOf(w / 2 - rx, h / 2 - ry, w / 2 + rx, h / 2 + ry)
    }

    /** An arc's sweep kept within one turn either way. */
    fun clampSweep(sweep: Double): Double = max(-360.0, min(360.0, sweep))

    /** Which value of a chart to mark, from a formula's text: a whole number, or -1 for none. */
    fun highlight(text: String?): Int {
        val v = text?.trim()?.toDoubleOrNull() ?: return -1
        return if (v.isFinite() && abs(v) < 1e6) floor(v + 0.5).toInt() else -1
    }
}
