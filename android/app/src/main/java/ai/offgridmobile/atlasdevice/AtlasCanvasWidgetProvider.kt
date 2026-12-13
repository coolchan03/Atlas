package ai.offgridmobile.atlasdevice

import android.app.AlarmManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.view.View
import android.widget.RemoteViews
import ai.offgridmobile.R
import org.json.JSONObject
import kotlin.math.max
import kotlin.math.sqrt

/**
 * The free-form canvas widget. The app sends the worked-out design as JSON (AtlasWidgets.setCanvasContent); it is kept in
 * SharedPreferences and drawn into a picture by AtlasCanvasRenderer at the placed widget's size. A grid of 4 by 4 tap areas
 * sits over the picture: each opens what the top layer under its middle asks for (an app page, a web page, or a redraw).
 * When the design shows the time, the widget redraws itself about once a minute; with only the battery, every 15 minutes.
 */
class AtlasCanvasWidgetProvider : AppWidgetProvider() {
    override fun onUpdate(context: Context, manager: AppWidgetManager, appWidgetIds: IntArray) {
        for (id in appWidgetIds) draw(context, manager, id)
        scheduleTick(context)
    }

    override fun onAppWidgetOptionsChanged(context: Context, manager: AppWidgetManager, appWidgetId: Int, newOptions: Bundle) {
        draw(context, manager, appWidgetId)
    }

    override fun onReceive(context: Context, intent: Intent) {
        super.onReceive(context, intent)
        if (intent.action == ACTION_TICK || intent.action == ACTION_REFRESH) refreshAll(context)
    }

    override fun onDisabled(context: Context) {
        alarms(context)?.cancel(tickIntent(context))
    }

    companion object {
        const val PREFS = "atlas_canvas_widget"
        const val KEY = "content"
        private const val ACTION_TICK = "ai.offgridmobile.atlas.CANVAS_TICK"
        private const val ACTION_REFRESH = "ai.offgridmobile.atlas.CANVAS_REFRESH"
        private const val GRID = 4
        /** Pictures sent to the launcher must stay well under the 1 MB a widget update may carry. */
        private const val MAX_PIXELS = 220_000
        private val CELLS = intArrayOf(
            R.id.atlas_canvas_cell_0, R.id.atlas_canvas_cell_1, R.id.atlas_canvas_cell_2, R.id.atlas_canvas_cell_3,
            R.id.atlas_canvas_cell_4, R.id.atlas_canvas_cell_5, R.id.atlas_canvas_cell_6, R.id.atlas_canvas_cell_7,
            R.id.atlas_canvas_cell_8, R.id.atlas_canvas_cell_9, R.id.atlas_canvas_cell_10, R.id.atlas_canvas_cell_11,
            R.id.atlas_canvas_cell_12, R.id.atlas_canvas_cell_13, R.id.atlas_canvas_cell_14, R.id.atlas_canvas_cell_15,
        )

        private fun load(context: Context): JSONObject? {
            val raw = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, null) ?: return null
            return runCatching { JSONObject(raw) }.getOrNull()
        }

        fun save(context: Context, json: String) {
            context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY, JSONObject(json).toString()).apply()
        }

        /** The widget's size in pixels from what the launcher reports, scaled down to stay within MAX_PIXELS. */
        private fun sizeOf(context: Context, manager: AppWidgetManager, id: Int): Pair<Int, Int> {
            val options = manager.getAppWidgetOptions(id)
            val density = context.resources.displayMetrics.density
            val wDp = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH, 0).takeIf { it > 0 } ?: 250
            val hDp = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 0).takeIf { it > 0 } ?: 120
            var w = wDp * density
            var h = hDp * density
            val shrink = sqrt(MAX_PIXELS / (w * h))
            if (shrink < 1f) { w *= shrink; h *= shrink }
            return Pair(max(1, w.toInt()), max(1, h.toInt()))
        }

        private fun tapIntent(context: Context, target: String?, requestCode: Int): PendingIntent {
            val flags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            if (target == "refresh") {
                val refresh = Intent(context, AtlasCanvasWidgetProvider::class.java).setAction(ACTION_REFRESH)
                return PendingIntent.getBroadcast(context, requestCode, refresh, flags)
            }
            val open = when {
                target != null && target.startsWith("https://") -> Intent(Intent.ACTION_VIEW, Uri.parse(target))
                target != null && target.startsWith("atlas://app") -> Intent(Intent.ACTION_VIEW, Uri.parse(target)).setPackage(context.packageName)
                else -> Intent(Intent.ACTION_VIEW, Uri.parse("atlas://app/canvas")).setPackage(context.packageName)
            }
            open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            return PendingIntent.getActivity(context, requestCode, open, flags)
        }

        fun draw(context: Context, manager: AppWidgetManager, id: Int) {
            val views = RemoteViews(context.packageName, R.layout.atlas_canvas_widget)
            val design = load(context)
            val (w, h) = sizeOf(context, manager, id)
            val picture = design?.let { runCatching { AtlasCanvasRenderer.render(context, it, w, h) }.getOrNull() }
            if (picture != null) views.setImageViewBitmap(R.id.atlas_canvas_image, picture)
            views.setViewVisibility(R.id.atlas_canvas_empty, if (picture == null) View.VISIBLE else View.GONE)
            for (i in CELLS.indices) {
                val px = ((i % GRID) + 0.5f) / GRID * w
                val py = ((i / GRID) + 0.5f) / GRID * h
                val target = design?.let { AtlasCanvasRenderer.tapAt(it, w, h, px, py) }
                views.setOnClickPendingIntent(CELLS[i], tapIntent(context, target, id * CELLS.size + i))
            }
            manager.updateAppWidget(id, views)
        }

        private fun ids(context: Context): IntArray =
            AppWidgetManager.getInstance(context).getAppWidgetIds(ComponentName(context, AtlasCanvasWidgetProvider::class.java))

        /** Redraws every placed canvas widget and sets the next redraw. */
        fun refreshAll(context: Context) {
            val manager = AppWidgetManager.getInstance(context)
            for (id in ids(context)) draw(context, manager, id)
            scheduleTick(context)
        }

        private fun alarms(context: Context): AlarmManager? = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager

        private fun tickIntent(context: Context): PendingIntent {
            val tick = Intent(context, AtlasCanvasWidgetProvider::class.java).setAction(ACTION_TICK)
            return PendingIntent.getBroadcast(context, 0, tick, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        }

        /** A minute tick while a clock is shown, every 15 minutes for the battery alone, none otherwise. Inexact, to spare the battery. */
        private fun scheduleTick(context: Context) {
            val manager = alarms(context) ?: return
            val live = load(context)?.optJSONObject("live")
            val now = System.currentTimeMillis()
            val next = when {
                ids(context).isEmpty() || live == null -> null
                live.optBoolean("clock") -> now - now % 60_000 + 60_000
                live.optBoolean("battery") -> now + 15 * 60_000
                else -> null
            }
            if (next == null) { manager.cancel(tickIntent(context)); return }
            manager.setWindow(AlarmManager.RTC, next, 5_000, tickIntent(context))
        }
    }
}
