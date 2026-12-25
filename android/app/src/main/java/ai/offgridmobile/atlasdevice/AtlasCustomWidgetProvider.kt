package ai.offgridmobile.atlasdevice

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.widget.RemoteViews
import ai.offgridmobile.R
import org.json.JSONObject

/**
 * The widget the person designs in the app. The app sends the resolved design as JSON:
 * {title, lines: string[], titleColor, bodyColor, background, opacity, padding}. It is its own widget kind, so it never
 * overwrites the next-up or feed widgets. The JSON is kept in SharedPreferences, so it is still there after a restart.
 * A tap opens the designer (atlas://app/widgets). Every value is checked here, so a bad value falls back to a default.
 */
class AtlasCustomWidgetProvider : AppWidgetProvider() {
    override fun onUpdate(context: Context, manager: AppWidgetManager, appWidgetIds: IntArray) {
        for (id in appWidgetIds) manager.updateAppWidget(id, views(context, id))
    }

    companion object {
        const val PREFS = "atlas_custom_widget"
        const val KEY = "content"

        private fun color(value: String?, fallback: Int): Int =
            if (value != null && Regex("^#[0-9a-fA-F]{6}$").matches(value)) Color.parseColor(value) else fallback

        fun views(context: Context, widgetId: Int = 0): RemoteViews {
            val views = RemoteViews(context.packageName, R.layout.atlas_custom_widget)
            val raw = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, null)
            val content = raw?.let { runCatching { JSONObject(it) }.getOrNull() }
            views.setTextViewText(R.id.atlas_custom_title, content?.optString("title").takeUnless { it.isNullOrEmpty() } ?: "Custom widget")
            val lines = content?.optJSONArray("lines")
            views.setTextViewText(R.id.atlas_custom_body, (0 until (lines?.length() ?: 0)).joinToString("\n") { lines?.optString(it).orEmpty() })
            views.setTextColor(R.id.atlas_custom_title, color(content?.optString("titleColor"), Color.WHITE))
            views.setTextColor(R.id.atlas_custom_body, color(content?.optString("bodyColor"), Color.parseColor("#EEEEEE")))
            val alpha = ((content?.optDouble("opacity", 0.85) ?: 0.85).coerceIn(0.0, 1.0) * 255).toInt()
            val base = color(content?.optString("background"), Color.BLACK)
            views.setInt(R.id.atlas_custom_root, "setBackgroundColor", Color.argb(alpha, Color.red(base), Color.green(base), Color.blue(base)))
            val minimum = if (widgetId != 0) AtlasWidgetSizing.paddingDp(context, AppWidgetManager.getInstance(context), widgetId) else AtlasWidgetSizing.PADDING_1X1_DP
            val requested = content?.optInt("padding", minimum) ?: minimum
            val padDp = maxOf(requested, minimum).coerceIn(0, 24)
            val pad = (padDp * context.resources.displayMetrics.density).toInt()
            views.setViewPadding(R.id.atlas_custom_root, pad, pad, pad, pad)
            val open = Intent(Intent.ACTION_VIEW, Uri.parse("atlas://app/widgets")).setPackage(context.packageName)
            val tap = PendingIntent.getActivity(context, 0, open, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
            views.setOnClickPendingIntent(R.id.atlas_custom_root, tap)
            return views
        }

        /** Asks the launcher to redraw every placed custom widget. */
        fun refreshAll(context: Context) {
            val manager = AppWidgetManager.getInstance(context)
            val ids = manager.getAppWidgetIds(ComponentName(context, AtlasCustomWidgetProvider::class.java))
            for (id in ids) manager.updateAppWidget(id, views(context, id))
        }
    }
}
