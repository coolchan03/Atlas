package ai.offgridmobile.atlasdevice

import java.util.Date
import java.util.Locale
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.roundToLong

/**
 * The phone-state formula functions (bi, si, rm, nc, mi, ni), worked out from one reading of the phone. Mirrors functionsLive.ts
 * and the PhoneNow shape in values.ts, so the app's preview and the home-screen picture give the same answers. Plain Kotlin:
 * AtlasCanvasLive.kt fills a [Snap] from Android, and the tests fill one by hand.
 */
class CanvasPhone(private val s: Snap, private val now: () -> Date = { Date() }) : CanvasFormula.Phone {
    class Battery(val level: Double, val charging: Boolean, val temp: Double? = null, val volt: Double? = null, val source: String? = null)
    class Note(val app: String, val pkg: String, val title: String, val text: String)

    /** One reading of the phone. A missing part reads as empty, as in the app. */
    class Snap(
        val battery: Battery,
        val sys: Map<String, Any> = emptyMap(),
        val mem: Pair<Double, Double>? = null,
        val net: Map<String, Any> = emptyMap(),
        val media: Map<String, Any>? = null,
        val notes: List<Note> = emptyList(),
        val noteCount: Int = notes.size,
    )

    override fun read(name: String, args: List<Any>): Any {
        val first = CanvasFormula.text(args.getOrNull(0))
        return when (name) {
            "bi" -> battery(first.lowercase(Locale.ROOT))
            "si" -> system(first.ifEmpty { "dark" }, args)
            "rm" -> memory(first.lowercase(Locale.ROOT))
            "nc" -> pick(s.net, first.ifEmpty { "wifi" }, listOf("nc", "wifi", "type", "ssid", "wsig", "csig", "air", "bt"))
            "mi" -> media(first.lowercase(Locale.ROOT))
            "ni" -> notifications(first.ifEmpty { "count" }, args)
            else -> throw FormulaError("$name is not a phone function")
        }
    }

    private fun battery(kind: String): Any {
        val b = s.battery
        return when (kind.ifEmpty { "level" }) {
            "level" -> Math.round(b.level).toDouble()
            "charging" -> if (b.charging) "Charging" else ""
            "plugged" -> if (b.charging) 1.0 else 0.0
            "status" -> if (b.charging) (if (b.level >= 100) "Full" else "Charging") else "Discharging"
            "temp" -> b.temp ?: 0.0
            "volt" -> b.volt ?: 0.0
            "source" -> b.source ?: if (b.charging) "ac" else ""
            else -> throw FormulaError("bi takes level, charging, plugged, status, temp, volt or source")
        }
    }

    private fun system(kind: String, args: List<Any>): Any {
        val alarm = (s.sys["alarm"] as? Double)?.takeIf { it > 0 }
        return when (kind) {
            "alarm" -> alarm?.let { CanvasTime.format(CanvasFormula.text(args.getOrNull(1)).ifEmpty { "EEE HH:mm" }, it.toLong()) } ?: ""
            "alarmmin" -> alarm?.let { max(0.0, floor((it - now().time) / 6e4)) } ?: -1.0
            else -> pick(s.sys, kind, listOf("si", "dark", "ringer", "bright", "wpcolor"))
        }
    }

    private fun memory(kind: String): Any {
        val (free, total) = s.mem ?: return 0.0
        fun gb(n: Double) = (n / 1e8).roundToLong() / 10.0
        return when (kind) {
            "mfree", "" -> gb(free)
            "mtotal" -> gb(total)
            "mused" -> if (total > 0) ((total - free) / total * 100).let { floor(it + 0.5) } else 0.0
            else -> throw FormulaError("rm takes mfree, mtotal or mused")
        }
    }

    private fun media(kind: String): Any {
        val m = s.media
        val pos = (m?.get("pos") as? Double) ?: 0.0
        val len = (m?.get("len") as? Double) ?: 0.0
        return when (kind) {
            "pct" -> if (len > 0) floor(pos / len * 100 + 0.5) else 0.0
            "postext" -> CanvasTime.duration(pos)
            "lentext" -> CanvasTime.duration(len)
            else -> pick(m, kind.ifEmpty { "title" }, listOf("mi", "title", "artist", "album", "app", "state", "pos", "len", "color"))
        }
    }

    private fun notifications(kind: String, args: List<Any>): Any {
        if (kind == "count") {
            val pkg = CanvasFormula.text(args.getOrNull(1))
            return if (pkg.isNotEmpty()) s.notes.count { it.pkg == pkg }.toDouble() else s.noteCount.toDouble()
        }
        if (kind !in listOf("title", "text", "app", "pkg")) throw FormulaError("ni takes count, title, text, app or pkg")
        val at = CanvasFormula.num(args.getOrNull(1) ?: 0.0)
        val item = s.notes.getOrNull(floor(at + 0.5).toInt()) ?: return ""
        return when (kind) { "title" -> item.title; "text" -> item.text; "app" -> item.app; else -> item.pkg }
    }

    private fun pick(obj: Map<String, Any>?, key: String, names: List<String>): Any {
        val keys = names.drop(1)
        if (key !in keys) throw FormulaError("${names[0]} takes ${keys.joinToString(", ")}")
        return when (val v = obj?.get(key)) { is Double, is String -> v; is Number -> v.toDouble(); else -> "" }
    }
}
