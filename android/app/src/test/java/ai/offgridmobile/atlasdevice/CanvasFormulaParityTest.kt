package ai.offgridmobile.atlasdevice

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Test
import java.io.File
import java.util.Date
import java.util.Locale
import java.util.TimeZone

/** The phone works each formula out as the app does: the answers come from __tests__/fixtures/canvas-formula-parity.json (canvasParity.test.ts). */
class CanvasFormulaParityTest {
    private fun fixture(): JSONObject {
        val candidates = listOf("../../__tests__/fixtures", "../__tests__/fixtures", "__tests__/fixtures")
        val file = candidates.map { File(it, "canvas-formula-parity.json") }.first { it.exists() }
        return JSONObject(file.readText())
    }

    /** How the app prints a value: "n:" and the number as JavaScript writes it, or "s:" and the text. */
    private fun shown(v: Any): String = if (v is Double) "n:" + (if (v == Math.floor(v) && Math.abs(v) < 1e15) v.toLong().toString() else v.toString()) else "s:$v"

    @Test
    fun matchesTheApp() {
        val f = fixture()
        TimeZone.setDefault(TimeZone.getTimeZone(f.optString("tz", "UTC")))
        Locale.setDefault(Locale.US)
        val globals = f.getJSONObject("globals").let { g -> g.keys().asSequence().associateWith { g.getString(it) } }
        val now = Date(f.getLong("now"))
        val ctx = CanvasFormula.Ctx(now, globals, CanvasPhone(snap(f), { now }))
        val cases = f.getJSONArray("cases")
        for (i in 0 until cases.length()) {
            val c = cases.getJSONObject(i)
            val got = runCatching { shown(CanvasFormula.evaluate(c.getString("src"), ctx)) }.getOrDefault("error")
            assertEquals(c.getString("src"), c.getString("want"), got)
        }
    }

    private fun map(o: JSONObject?): Map<String, Any> =
        o?.keys()?.asSequence()?.associateWith { k -> o.get(k).let { if (it is Number) it.toDouble() else it } } ?: emptyMap()

    /** The phone reading the app's cases use, from the fixture. */
    private fun snap(f: JSONObject): CanvasPhone.Snap {
        val b = f.getJSONObject("battery")
        val p = f.getJSONObject("phone")
        val mem = p.optJSONObject("mem")
        val items = p.getJSONObject("notif").getJSONArray("items")
        val notes = (0 until items.length()).map { items.getJSONObject(it) }
            .map { CanvasPhone.Note(it.getString("app"), it.getString("pkg"), it.getString("title"), it.getString("text")) }
        return CanvasPhone.Snap(
            battery = CanvasPhone.Battery(b.getDouble("level"), b.getBoolean("charging"), b.optDouble("temp"), b.optDouble("volt"), null),
            sys = map(p.optJSONObject("sys")),
            mem = mem?.let { Pair(it.getDouble("free"), it.getDouble("total")) },
            net = map(p.optJSONObject("net")),
            media = map(p.optJSONObject("media")),
            notes = notes,
            noteCount = p.getJSONObject("notif").getInt("count"),
        )
    }

    @Test
    fun fillsLiveMarkersOldAndNew() {
        val ctx = CanvasFormula.Ctx(Date(0), mapOf("page" to "2")) { name, _ -> if (name == "bi") 55.0 else "" }
        assertEquals("Page 2 at 55%", CanvasFormula.fill("Page \u0001x:gv(\"page\")\u0002 at \u0001bi:level\u0002%", ctx))
        assertEquals("[error]", CanvasFormula.fill("\u0001x:1 / 0\u0002", ctx))
        assertEquals(setOf("battery", "other"), CanvasFormula.uses("\u0001x:if(bi(\"level\") < 20, gv(\"a\"), \"b\")\u0002"))
    }
}
