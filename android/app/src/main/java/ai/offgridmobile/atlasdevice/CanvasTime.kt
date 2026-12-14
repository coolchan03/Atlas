package ai.offgridmobile.atlasdevice

import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import kotlin.math.abs
import kotlin.math.floor

/** Dates and times for canvas widget formulas: df's patterns, the moments tf counts to, and durations, as the app does them. */
object CanvasTime {
    private val FULL = Regex("^(\\d{4})-(\\d{2})-(\\d{2})(?:[ T](\\d{1,2}):(\\d{2}))?$")
    private val CLOCK = Regex("^(\\d{1,2}):(\\d{2})$")
    private val formats = HashMap<String, SimpleDateFormat>()

    fun format(pattern: String, at: Long): String = synchronized(formats) {
        val f = formats.getOrPut(pattern) {
            runCatching { SimpleDateFormat(pattern, Locale.getDefault()) }.getOrElse { throw FormulaError("\"$pattern\" is not a date pattern") }
        }
        f.format(Date(at))
    }

    /** Epoch ms, YYYY-MM-DD, YYYY-MM-DD HH:mm or HH:mm (today, or tomorrow once it has passed). */
    fun moment(v: Any, now: Date): Long {
        if (v is Double) return v.toLong()
        val s = v.toString().trim()
        if (Regex("^\\d{9,}$").matches(s)) return s.toLong()
        FULL.find(s)?.let { m ->
            val c = Calendar.getInstance()
            c.clear()
            c.set(m.groupValues[1].toInt(), m.groupValues[2].toInt() - 1, m.groupValues[3].toInt(), m.groupValues[4].ifEmpty { "0" }.toInt(), m.groupValues[5].ifEmpty { "0" }.toInt(), 0)
            return c.timeInMillis
        }
        CLOCK.find(s)?.let { m ->
            val c = Calendar.getInstance()
            c.time = now
            c.set(Calendar.HOUR_OF_DAY, m.groupValues[1].toInt())
            c.set(Calendar.MINUTE, m.groupValues[2].toInt())
            c.set(Calendar.SECOND, 0)
            c.set(Calendar.MILLISECOND, 0)
            return if (c.timeInMillis < now.time) c.timeInMillis + 86_400_000L else c.timeInMillis
        }
        throw FormulaError("\"$s\" is not a time like 2027-01-31, 2027-01-31 18:30 or 18:30")
    }

    /** Seconds as m:ss, or h:mm:ss from an hour up. */
    fun duration(seconds: Double): String {
        val s = floor(seconds).toLong().coerceAtLeast(0)
        val h = s / 3600
        val m = (s % 3600) / 60
        val sec = s % 60
        return if (h > 0) "%d:%02d:%02d".format(h, m, sec) else "%d:%02d".format(m, sec)
    }

    fun until(target: Long, now: Long, unit: String): Any {
        val ms = target - now
        val a = abs(ms)
        val sign = if (ms < 0) -1.0 else 1.0
        return when (unit) {
            "d" -> sign * (a / 86_400_000L)
            "h" -> sign * (a / 3_600_000L)
            "m" -> sign * (a / 60_000L)
            "s" -> sign * (a / 1000L)
            "hm" -> (if (ms < 0) "-" else "") + "%d:%02d".format(a / 3_600_000L, (a % 3_600_000L) / 60_000L)
            "auto", "" -> {
                val d = a / 86_400_000L
                val h = (a % 86_400_000L) / 3_600_000L
                val m = (a % 3_600_000L) / 60_000L
                val parts = when {
                    d > 0 -> listOf("${d}d", if (h > 0) "${h}h" else "")
                    h > 0 -> listOf("${h}h", if (m > 0) "${m}m" else "")
                    else -> listOf("${m}m")
                }
                parts.filter { it.isNotEmpty() }.joinToString(" ") + if (ms < 0) " ago" else ""
            }
            else -> throw FormulaError("tf takes d, h, m, s, hm or auto")
        }
    }
}
