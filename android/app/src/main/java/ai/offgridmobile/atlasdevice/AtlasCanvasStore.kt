package ai.offgridmobile.atlasdevice

import android.content.Context
import android.content.SharedPreferences
import org.json.JSONObject

/**
 * Where the canvas widgets keep what they draw. Each design the app sends is kept under its own id; each placed widget shows the
 * design it was given (or the newest one until it is given one) and keeps its own switch and list values, so two copies of the
 * same design can be on different pages.
 */
object AtlasCanvasStore {
    const val PREFS = "atlas_canvas_widget"
    private const val CURRENT = "content"
    private const val MAX_DESIGNS = 40
    private val ID = Regex("^[A-Za-z0-9_-]{1,64}$")

    private fun prefs(context: Context): SharedPreferences = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    /** Keeps a worked-out design (resolveCanvas.ts) under its id, and as the newest one. Returns the id. */
    fun save(context: Context, json: String): String {
        val design = JSONObject(json)
        val id = design.optString("id").takeIf { ID.matches(it) } ?: "default"
        val p = prefs(context)
        val designs = p.all.keys.filter { it.startsWith("design_") }
        val edit = p.edit().putString("design_$id", design.toString()).putString(CURRENT, design.toString())
        // A bounded number of designs: the oldest unassigned ones go first when there are too many.
        if (designs.size >= MAX_DESIGNS) {
            val used = p.all.filterKeys { it.startsWith("assign_") }.values.toSet()
            designs.firstOrNull { it.removePrefix("design_") !in used && it != "design_$id" }?.let { edit.remove(it) }
        }
        edit.apply()
        return id
    }

    /** Removes a design the app deleted. Widgets that showed it fall back to the newest design. */
    fun remove(context: Context, id: String) { prefs(context).edit().remove("design_$id").apply() }

    fun assign(context: Context, widgetId: Int, designId: String) {
        if (!ID.matches(designId)) return
        prefs(context).edit().putString("assign_$widgetId", designId).remove("globals_$widgetId").apply()
    }

    fun assigned(context: Context, widgetId: Int): String? = prefs(context).getString("assign_$widgetId", null)

    fun forget(context: Context, widgetIds: IntArray) {
        val edit = prefs(context).edit()
        for (id in widgetIds) edit.remove("assign_$id").remove("globals_$id")
        edit.apply()
    }

    /** What a placed widget draws: its own design, or the newest one. */
    fun designFor(context: Context, widgetId: Int): JSONObject? {
        val p = prefs(context)
        val raw = assigned(context, widgetId)?.let { p.getString("design_$it", null) } ?: p.getString(CURRENT, null) ?: return null
        return runCatching { JSONObject(raw) }.getOrNull()
    }

    /** The widget's switch and list values over the design's own. */
    fun globals(context: Context, widgetId: Int, design: JSONObject): MutableMap<String, String> {
        val out = HashMap<String, String>()
        design.optJSONObject("globals")?.let { g -> g.keys().forEach { k -> out[k] = g.optString(k) } }
        val own = prefs(context).getString("globals_$widgetId", null)?.let { runCatching { JSONObject(it) }.getOrNull() }
        own?.keys()?.forEach { k -> if (out.containsKey(k)) out[k] = own.optString(k) }
        return out
    }

    fun setGlobals(context: Context, widgetId: Int, values: Map<String, String>) {
        prefs(context).edit().putString("globals_$widgetId", JSONObject(values as Map<*, *>).toString()).apply()
    }

    /** Every design kept on the phone, by id and name. */
    fun designs(context: Context): Map<String, String> = prefs(context).all
        .filterKeys { it.startsWith("design_") }
        .mapNotNull { (k, v) -> runCatching { Pair(k.removePrefix("design_"), JSONObject(v as String).optString("name")) }.getOrNull() }
        .toMap()
}
