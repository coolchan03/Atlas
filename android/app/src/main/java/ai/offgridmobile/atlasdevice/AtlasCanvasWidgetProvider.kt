package ai.offgridmobile.atlasdevice

import android.app.AlarmManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.view.View
import android.widget.RemoteViews
import ai.offgridmobile.R
import org.json.JSONObject
import kotlin.math.max
import kotlin.math.sqrt

/**
 * The free-form canvas widget. The app sends each worked-out design as JSON (AtlasWidgets.setCanvasDesign); every placed widget
 * shows its own design (AtlasCanvasStore) drawn into a picture by AtlasCanvasRenderer at the widget's size, with its own switch
 * values. A grid of tap areas sits over the picture: each does what the top layer under its middle asks for (AtlasCanvasTaps).
 * Redraws follow what the design shows: each minute for a clock, every 15 minutes for the battery and phone state, on each change
 * for music and notifications (AtlasCanvasListener), and when the app sends new data.
 */
class AtlasCanvasWidgetProvider : AppWidgetProvider() {
    override fun onUpdate(context: Context, manager: AppWidgetManager, appWidgetIds: IntArray) {
        for (id in appWidgetIds) draw(context, manager, id)
        scheduleTick(context)
        AtlasCanvasRefresh.schedule(context)
    }

    override fun onAppWidgetOptionsChanged(context: Context, manager: AppWidgetManager, appWidgetId: Int, newOptions: Bundle) {
        draw(context, manager, appWidgetId)
    }

    override fun onDeleted(context: Context, appWidgetIds: IntArray) {
        AtlasCanvasStore.forget(context, appWidgetIds)
    }

    override fun onDisabled(context: Context) {
        alarms(context)?.cancel(tickIntent(context))
        AtlasCanvasRefresh.cancel(context)
    }

    companion object {
        const val ACTION_TICK = "ai.offgridmobile.atlas.CANVAS_TICK"
        const val ACTION_REFRESH = "ai.offgridmobile.atlas.CANVAS_REFRESH"
        const val ACTION_PINNED = "ai.offgridmobile.atlas.CANVAS_PINNED"
        const val EXTRA_DESIGN = "design"
        private const val GRID = 6
        /** Pictures sent to the launcher must stay well under the 1 MB a widget update may carry. */
        private const val MAX_PIXELS = 220_000

        private val CELLS = intArrayOf(
            R.id.atlas_canvas_cell_0, R.id.atlas_canvas_cell_1, R.id.atlas_canvas_cell_2, R.id.atlas_canvas_cell_3, R.id.atlas_canvas_cell_4, R.id.atlas_canvas_cell_5,
            R.id.atlas_canvas_cell_6, R.id.atlas_canvas_cell_7, R.id.atlas_canvas_cell_8, R.id.atlas_canvas_cell_9, R.id.atlas_canvas_cell_10, R.id.atlas_canvas_cell_11,
            R.id.atlas_canvas_cell_12, R.id.atlas_canvas_cell_13, R.id.atlas_canvas_cell_14, R.id.atlas_canvas_cell_15, R.id.atlas_canvas_cell_16, R.id.atlas_canvas_cell_17,
            R.id.atlas_canvas_cell_18, R.id.atlas_canvas_cell_19, R.id.atlas_canvas_cell_20, R.id.atlas_canvas_cell_21, R.id.atlas_canvas_cell_22, R.id.atlas_canvas_cell_23,
            R.id.atlas_canvas_cell_24, R.id.atlas_canvas_cell_25, R.id.atlas_canvas_cell_26, R.id.atlas_canvas_cell_27, R.id.atlas_canvas_cell_28, R.id.atlas_canvas_cell_29,
            R.id.atlas_canvas_cell_30, R.id.atlas_canvas_cell_31, R.id.atlas_canvas_cell_32, R.id.atlas_canvas_cell_33, R.id.atlas_canvas_cell_34, R.id.atlas_canvas_cell_35,
        )

        /** The drawing size in pixels inside the widget's padding, scaled down to stay within MAX_PIXELS. */
        private fun sizeOf(context: Context, manager: AppWidgetManager, id: Int): Pair<Int, Int> {
            val options = manager.getAppWidgetOptions(id)
            val density = context.resources.displayMetrics.density
            val pad = AtlasWidgetSizing.paddingPx(context, manager, id)
            val wDp = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH, 0).takeIf { it > 0 } ?: 250
            val hDp = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 0).takeIf { it > 0 } ?: 120
            var w = maxOf(1f, wDp * density - pad * 2)
            var h = maxOf(1f, hDp * density - pad * 2)
            val shrink = sqrt(MAX_PIXELS / (w * h))
            if (shrink < 1f) { w *= shrink; h *= shrink }
            return Pair(max(1, w.toInt()), max(1, h.toInt()))
        }

        fun draw(context: Context, manager: AppWidgetManager, id: Int) {
            val views = RemoteViews(context.packageName, R.layout.atlas_canvas_widget)
            AtlasWidgetSizing.apply(views, R.id.atlas_canvas_root, context, manager, id)
            val design = AtlasCanvasStore.designFor(context, id)
            val size = sizeOf(context, manager, id)
            val env = design?.let { runCatching { AtlasCanvasRenderer.env(context, it, AtlasCanvasStore.globals(context, id, it)) }.getOrNull() }
            val picture = if (design != null && env != null) runCatching { AtlasCanvasRenderer.render(design, size, env) }.getOrNull() else null
            if (picture != null) views.setImageViewBitmap(R.id.atlas_canvas_image, picture)
            views.setViewVisibility(R.id.atlas_canvas_empty, if (picture == null) View.VISIBLE else View.GONE)
            val cells = CELLS
            for (i in cells.indices) {
                val px = ((i % GRID) + 0.5f) / GRID * size.first
                val py = ((i / GRID) + 0.5f) / GRID * size.second
                val target = if (design != null && env != null) runCatching { AtlasCanvasRenderer.tapAt(design, size, Pair(px, py), env) }.getOrNull() else null
                views.setOnClickPendingIntent(cells[i], AtlasCanvasTaps.pendingFor(context, target, id * cells.size + i, id, ACTION_REFRESH))
            }
            manager.updateAppWidget(id, views)
        }

        /** A switch tap: changes this widget's own value and redraws it. */
        fun flip(context: Context, widget: Int, tap: String?) {
            val design = AtlasCanvasStore.designFor(context, widget) ?: return
            val values = AtlasCanvasStore.globals(context, widget, design)
            val lists = HashMap<String, List<String>>()
            design.optJSONObject("lists")?.let { l -> l.keys().forEach { k -> l.optJSONArray(k)?.let { a -> lists[k] = (0 until a.length()).map { a.optString(it) } } } }
            AtlasCanvasTaps.applyGlobal(values, lists, tap ?: return)
            AtlasCanvasStore.setGlobals(context, widget, values)
            draw(context, AppWidgetManager.getInstance(context), widget)
        }

        fun ids(context: Context): IntArray =
            AppWidgetManager.getInstance(context).getAppWidgetIds(ComponentName(context, AtlasCanvasWidgetProvider::class.java))

        /** Redraws every placed canvas widget and sets the next redraw. */
        fun refreshAll(context: Context) {
            val manager = AppWidgetManager.getInstance(context)
            for (id in ids(context)) draw(context, manager, id)
            scheduleTick(context)
        }

        /** Redraws only the widgets whose designs show one of these kinds of live value (media, notif). */
        fun refreshUsing(context: Context, kinds: Set<String>) {
            val manager = AppWidgetManager.getInstance(context)
            for (id in ids(context)) {
                val design = AtlasCanvasStore.designFor(context, id) ?: continue
                if (AtlasCanvasRenderer.kindsOf(design).any { it in kinds }) draw(context, manager, id)
            }
        }

        /** Asks the launcher to place a widget showing one design; the design is given to it once placed. */
        fun pin(context: Context, designId: String): Boolean {
            val manager = AppWidgetManager.getInstance(context)
            if (Build.VERSION.SDK_INT < 26 || !manager.isRequestPinAppWidgetSupported) return false
            val done = Intent(context, AtlasCanvasTapReceiver::class.java).setAction(ACTION_PINNED).putExtra(EXTRA_DESIGN, designId)
            val callback = PendingIntent.getBroadcast(context, designId.hashCode(), done, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_MUTABLE)
            return manager.requestPinAppWidget(ComponentName(context, AtlasCanvasWidgetProvider::class.java), null, callback)
        }

        /** Every placed canvas widget with the design it shows, as JSON [{"widget", "design", "name"}]. */
        fun list(context: Context): String {
            val out = org.json.JSONArray()
            for (id in ids(context)) {
                val design = AtlasCanvasStore.designFor(context, id)
                out.put(JSONObject().put("widget", id).put("design", AtlasCanvasStore.assigned(context, id) ?: design?.optString("id") ?: "")
                    .put("name", design?.optString("name") ?: ""))
            }
            return out.toString()
        }

        fun alarms(context: Context): AlarmManager? = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager

        fun tickIntent(context: Context): PendingIntent {
            val tick = Intent(context, AtlasCanvasTapReceiver::class.java).setAction(ACTION_TICK)
            return PendingIntent.getBroadcast(context, 0, tick, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        }

        /** A minute tick while a clock is shown, every 15 minutes for the battery or phone state, none otherwise. Inexact, to spare the battery. */
        fun scheduleTick(context: Context) {
            val manager = alarms(context) ?: return
            val kinds = ids(context).toList().mapNotNull { AtlasCanvasStore.designFor(context, it) }.flatMap { AtlasCanvasRenderer.kindsOf(it) }.toSet()
            val now = System.currentTimeMillis()
            val next = when {
                "clock" in kinds -> now - now % 60_000 + 60_000
                "battery" in kinds || "other" in kinds -> now + 15 * 60_000
                else -> null
            }
            if (next == null) { manager.cancel(tickIntent(context)); return }
            manager.setWindow(AlarmManager.RTC, next, 5_000, tickIntent(context))
        }
    }
}
