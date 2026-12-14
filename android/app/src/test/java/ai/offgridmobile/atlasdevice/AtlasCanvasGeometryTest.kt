package ai.offgridmobile.atlasdevice

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Test
import java.io.File

/** The phone draws shapes and charts as the app's preview does: the answers come from __tests__/fixtures/canvas-geometry-parity.json (canvasGeometryParity.test.ts). */
class AtlasCanvasGeometryTest {
    private fun fixture(): JSONObject {
        val candidates = listOf("../../__tests__/fixtures", "../__tests__/fixtures", "__tests__/fixtures")
        val file = candidates.map { File(it, "canvas-geometry-parity.json") }.first { it.exists() }
        return JSONObject(file.readText())
    }

    private fun doubles(a: JSONArray): List<Double> = (0 until a.length()).map { a.getDouble(it) }

    @Test
    fun shapesMatchTheApp() {
        val shapes = fixture().getJSONArray("shapes")
        for (i in 0 until shapes.length()) {
            val s = shapes.getJSONObject(i)
            val got = AtlasCanvasGeometry.shapePath(s.getString("shape"), s.getDouble("w"), s.getDouble("h"), s.getDouble("sides"), s.getDouble("inner"), s.getDouble("cut"))
            assertEquals("shape $i", s.getString("path"), got)
        }
    }

    @Test
    fun chartsMatchTheApp() {
        val charts = fixture().getJSONArray("charts")
        for (i in 0 until charts.length()) {
            val c = charts.getJSONObject(i)
            val values = doubles(c.getJSONArray("values"))
            val range = AtlasCanvasGeometry.chartRange(values, c.getString("min"), c.getString("max"))
            val want = c.getJSONObject("range")
            assertEquals("lo $i", want.getDouble("lo"), range.lo, 1e-9)
            assertEquals("hi $i", want.getDouble("hi"), range.hi, 1e-9)
            val bars = AtlasCanvasGeometry.barBoxes(values, c.getDouble("w"), c.getDouble("h"), c.getDouble("gap"), range)
            val wantBars = c.getJSONArray("bars")
            assertEquals("bar count $i", wantBars.length(), bars.size)
            bars.forEachIndexed { j, b ->
                val w = wantBars.getJSONObject(j)
                assertEquals(listOf(w.getDouble("x"), w.getDouble("y"), w.getDouble("w"), w.getDouble("h")), listOf(b.x, b.y, b.w, b.h))
            }
            val line = AtlasCanvasGeometry.linePoints(values, c.getDouble("w"), c.getDouble("h"), c.getDouble("thick"), range)
            val wantLine = c.getJSONArray("line")
            line.forEachIndexed { j, p ->
                val w = wantLine.getJSONArray(j)
                assertEquals(listOf(w.getDouble(0), w.getDouble(1)), listOf(p.first, p.second))
            }
        }
    }
}
