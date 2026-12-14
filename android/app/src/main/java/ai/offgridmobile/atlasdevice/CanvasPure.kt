package ai.offgridmobile.atlasdevice

import java.util.Locale
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.ln
import kotlin.math.log10
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.sqrt

/**
 * The canvas formula functions that only work with the values they are given: sums, text and colors, matching
 * src/widgets/canvas/functionsPure.ts and colorMath.ts so a formula gives the same answer in the app and on the phone.
 */
object CanvasPure {
    private fun t(v: Any?) = CanvasFormula.text(v)
    private fun n(v: Any?) = CanvasFormula.num(v)
    private fun need(a: List<Any>, k: Int, name: String) = CanvasFormula.need(a, k, name)

    private fun roundTo(x: Double, places: Double): Double {
        val f = 10.0.pow(places.coerceIn(0.0, 6.0).let { floor(it + 0.5) })
        return floor(x * f + 0.5) / f
    }

    private val MATH: Map<String, (List<Double>) -> Double> = mapOf(
        "round" to { a -> roundTo(a[0], a.getOrElse(1) { 0.0 }) },
        "floor" to { a -> floor(a[0]) },
        "ceil" to { a -> ceil(a[0]) },
        "abs" to { a -> abs(a[0]) },
        "sqrt" to { a -> if (a[0] < 0) 0.0 else sqrt(a[0]) },
        "pow" to { a -> a[0].pow(a.getOrElse(1) { 1.0 }) },
        "min" to { a -> a.minOrNull() ?: 0.0 },
        "max" to { a -> a.maxOrNull() ?: 0.0 },
        "log" to { a -> if (a[0] > 0) log10(a[0]) else 0.0 },
        "ln" to { a -> if (a[0] > 0) ln(a[0]) else 0.0 },
        "sin" to { a -> roundTo(kotlin.math.sin(Math.toRadians(a[0])), 6.0) },
        "cos" to { a -> roundTo(kotlin.math.cos(Math.toRadians(a[0])), 6.0) },
        "tan" to { a -> roundTo(kotlin.math.tan(Math.toRadians(a[0])), 6.0) },
    )

    private fun regex(p: String): Regex {
        if (p.length > 200) throw FormulaError("a pattern may be up to 200 characters")
        return runCatching { Regex(p, RegexOption.IGNORE_CASE) }.getOrElse { throw FormulaError("\"$p\" is not a valid pattern") }
    }

    private fun cutText(s: String, k0: Double): String {
        val k = max(1, floor(k0 + 0.5).toInt())
        return if (s.length > k) s.substring(0, k - 1) + "…" else s
    }

    private fun textMode(mode: String, s: String, a: List<Any>): Any = when (mode) {
        "up", "low", "cap" -> CanvasFormula.changeCase(s, mode)
        "len" -> s.length.toDouble()
        "trim" -> s.trim()
        "rev" -> String(s.codePoints().toArray().reversedArray(), 0, s.codePointCount(0, s.length))
        "ell" -> cutText(s, n(a.getOrElse(0) { 10.0 }))
        "cut" -> {
            val start = floor(n(a.getOrElse(0) { 0.0 }) + 0.5).toInt()
            val from = (if (start < 0) max(0, s.length + start) else start).coerceAtMost(s.length)
            if (a.size < 2) s.substring(from) else s.substring(from, min(s.length, from + max(0, floor(n(a[1]) + 0.5).toInt())))
        }
        "reg" -> regex(t(a.getOrNull(0))).replace(s, t(a.getOrNull(1)))
        "split" -> s.split(t(a.getOrNull(0)).ifEmpty { "," }).getOrElse(floor(n(a.getOrElse(1) { 0.0 }) + 0.5).toInt()) { "" }
        "count" -> if (t(a.getOrNull(0)).isEmpty()) 0.0 else (s.split(t(a[0])).size - 1).toDouble()
        "utf" -> s.toIntOrNull(16)?.takeIf { it in 1..0x10FFFF }?.let { String(Character.toChars(it)) } ?: ""
        else -> throw FormulaError("tc takes up, low, cap, len, trim, rev, ell, cut, reg, split, count, utf")
    }

    fun call(name: String, a: List<Any>): Any = when (name) {
        "if" -> { need(a, 2, "if"); if (CanvasFormula.truthy(a[0])) a[1] else a.getOrElse(2) { "" } }
        in MATH.keys -> { need(a, 1, name); MATH.getValue(name)(a.map { n(it) }) }
        "num" -> { need(a, 1, "num"); n(a[0]) }
        "fix" -> { need(a, 1, "fix"); "%.${floor(n(a.getOrElse(1) { 0.0 }) + 0.5).toInt().coerceIn(0, 6)}f".format(Locale.ROOT, n(a[0])) }
        "up", "low", "cap" -> CanvasFormula.changeCase(t(a.getOrNull(0)), name)
        "len" -> t(a.getOrNull(0)).length.toDouble()
        "trim" -> t(a.getOrNull(0)).trim()
        "cut" -> { need(a, 2, "cut"); cutText(t(a[0]), n(a[1])) }
        "nl" -> "\n"
        "str" -> t(a.getOrNull(0))
        "dur" -> { need(a, 1, "dur"); CanvasTime.duration(n(a[0])) }
        "mu" -> {
            need(a, 2, "mu")
            val f = MATH[t(a[0]).lowercase(Locale.ROOT)] ?: throw FormulaError("mu takes ${MATH.keys.joinToString(", ")}")
            f(a.drop(1).map { n(it) })
        }
        "tc" -> { need(a, 2, "tc"); textMode(t(a[0]).lowercase(Locale.ROOT), t(a[1]), a.drop(2)) }
        "ce" -> { need(a, 2, "ce"); CanvasColor.edit(t(a[0]), t(a[1]).lowercase(Locale.ROOT), n(a.getOrElse(2) { 0.0 }), a.getOrNull(3)?.let { t(it) }) }
        "rgb" -> { need(a, 3, "rgb"); CanvasColor.rgb(n(a[0]), n(a[1]), n(a[2]), if (a.size > 3) n(a[3]) else 100.0) }
        "hsv" -> { need(a, 3, "hsv"); CanvasColor.hsv(n(a[0]), n(a[1]), n(a[2]), if (a.size > 3) n(a[3]) else 100.0) }
        "cm" -> { need(a, 4, "cm"); CanvasColor.rgb(n(a[1]), n(a[2]), n(a[3]), n(a[0])) }
        else -> throw FormulaError("there is no function named $name")
    }
}

/** Color sums for formulas: colors are #RGB, #RRGGBB or #AARRGGBB, and come out as #RRGGBB, or #AARRGGBB when see-through. */
object CanvasColor {
    class Rgba(val r: Double, val g: Double, val b: Double, val a: Double)

    private fun round(v: Double) = floor(v + 0.5)
    private fun hex2(v: Double) = "%02X".format(round(v.coerceIn(0.0, 255.0)).toInt())

    fun parse(s: String): Rgba {
        val x = s.trim()
        Regex("^#([0-9a-fA-F])([0-9a-fA-F])([0-9a-fA-F])$").find(x)?.let { m ->
            val c = m.groupValues.drop(1).map { (it + it).toInt(16).toDouble() }
            return Rgba(c[0], c[1], c[2], 255.0)
        }
        val m = Regex("^#([0-9a-fA-F]{2})?([0-9a-fA-F]{2})([0-9a-fA-F]{2})([0-9a-fA-F]{2})$").find(x) ?: throw FormulaError("\"$s\" is not a color like #RRGGBB")
        val a = if (m.groupValues[1].isEmpty()) 255.0 else m.groupValues[1].toInt(16).toDouble()
        return Rgba(m.groupValues[2].toInt(16).toDouble(), m.groupValues[3].toInt(16).toDouble(), m.groupValues[4].toInt(16).toDouble(), a)
    }

    fun format(c: Rgba): String {
        val a = round(c.a.coerceIn(0.0, 255.0))
        return "#" + (if (a == 255.0) "" else hex2(a)) + hex2(c.r) + hex2(c.g) + hex2(c.b)
    }

    private fun toHsl(c: Rgba): DoubleArray {
        val x = c.r / 255; val y = c.g / 255; val z = c.b / 255
        val mx = maxOf(x, y, z); val mn = minOf(x, y, z)
        val l = (mx + mn) / 2
        if (mx == mn) return doubleArrayOf(0.0, 0.0, l)
        val d = mx - mn
        val s = if (l > 0.5) d / (2 - mx - mn) else d / (mx + mn)
        val h = when (mx) { x -> (y - z) / d + (if (y < z) 6 else 0); y -> (z - x) / d + 2; else -> (x - y) / d + 4 } * 60
        return doubleArrayOf(h, s, l)
    }

    private fun channel(p: Double, q: Double, t0: Double): Double {
        var t = t0
        if (t < 0) t += 1.0
        if (t > 1) t -= 1.0
        return when {
            t < 1.0 / 6 -> p + (q - p) * 6 * t
            t < 1.0 / 2 -> q
            t < 2.0 / 3 -> p + (q - p) * (2.0 / 3 - t) * 6
            else -> p
        }
    }

    private fun fromHsl(h0: Double, s: Double, l: Double, a: Double): Rgba {
        val h = (((h0 % 360) + 360) % 360) / 360
        if (s == 0.0) return Rgba(l * 255, l * 255, l * 255, a)
        val q = if (l < 0.5) l * (1 + s) else l + s - l * s
        val p = 2 * l - q
        return Rgba(channel(p, q, h + 1.0 / 3) * 255, channel(p, q, h) * 255, channel(p, q, h - 1.0 / 3) * 255, a)
    }

    fun hsv(h0: Double, s0: Double, v0: Double, alpha: Double): String {
        val h = (((h0 % 360) + 360) % 360) / 60
        val s = s0.coerceIn(0.0, 100.0) / 100
        val v = v0.coerceIn(0.0, 100.0) / 100
        val c = v * s
        val x = c * (1 - abs((h % 2) - 1))
        val (r, g, b) = when { h < 1 -> Triple(c, x, 0.0); h < 2 -> Triple(x, c, 0.0); h < 3 -> Triple(0.0, c, x); h < 4 -> Triple(0.0, x, c); h < 5 -> Triple(x, 0.0, c); else -> Triple(c, 0.0, x) }
        val m = v - c
        return format(Rgba((r + m) * 255, (g + m) * 255, (b + m) * 255, alpha.coerceIn(0.0, 100.0) / 100 * 255))
    }

    fun rgb(r: Double, g: Double, b: Double, alpha: Double): String = format(Rgba(r, g, b, alpha.coerceIn(0.0, 100.0) / 100 * 255))

    fun edit(color: String, mode: String, amount: Double, other: String?): String {
        val c = parse(color)
        when (mode) {
            "alpha" -> return format(Rgba(c.r, c.g, c.b, amount.coerceIn(0.0, 100.0) / 100 * 255))
            "invert" -> return format(Rgba(255 - c.r, 255 - c.g, 255 - c.b, c.a))
            "contrast" -> return if ((0.299 * c.r + 0.587 * c.g + 0.114 * c.b) / 255 > 0.5) "#000000" else "#FFFFFF"
            "mix" -> {
                val o = parse(other ?: "#000000")
                val k = amount.coerceIn(0.0, 100.0) / 100
                return format(Rgba(c.r + (o.r - c.r) * k, c.g + (o.g - c.g) * k, c.b + (o.b - c.b) * k, c.a + (o.a - c.a) * k))
            }
        }
        val (h, s, l) = toHsl(c).let { Triple(it[0], it[1], it[2]) }
        return when (mode) {
            "lum" -> format(fromHsl(h, s, (l + amount / 100).coerceIn(0.0, 1.0), c.a))
            "sat" -> format(fromHsl(h, (s + amount / 100).coerceIn(0.0, 1.0), l, c.a))
            "hue" -> format(fromHsl(h + amount, s, l, c.a))
            else -> throw FormulaError("ce takes alpha, lum, sat, hue, invert, contrast or mix")
        }
    }
}
