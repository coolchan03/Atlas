package ai.offgridmobile.atlasdevice

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.widget.RemoteViews
import ai.offgridmobile.R
import org.json.JSONObject

/**
 * The home-screen widget. The launcher adds it; it shows what the app last pushed with AtlasWidgets.setContent.
 * The content is one title and a few lines, stored in SharedPreferences, so it is still there after a restart.
 * Only the content is set here: the app decides what it says, and AtlasWidgets.setContent redraws every placed widget.
 */
class AtlasWidgetProvider : AppWidgetProvider() {
    override fun onUpdate(context: Context, manager: AppWidgetManager, appWidgetIds: IntArray) {
        for (id in appWidgetIds) manager.updateAppWidget(id, views(context, id))
    }

    companion object {
        const val PREFS = "atlas_widget"
        const val KEY = "content"

        /** The layout for one placed widget, built from the saved content, with padding for its size. */
        fun views(context: Context, widgetId: Int = 0): RemoteViews {
            val views = RemoteViews(context.packageName, R.layout.atlas_widget)
            val raw = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, null)
            val content = raw?.let { runCatching { JSONObject(it) }.getOrNull() }
            views.setTextViewText(R.id.atlas_widget_title, content?.optString("title").takeUnless { it.isNullOrEmpty() } ?: "Atlas")
            val lines = content?.optJSONArray("lines")
            val body = (0 until (lines?.length() ?: 0)).joinToString("\n") { lines?.optString(it).orEmpty() }
            views.setTextViewText(R.id.atlas_widget_body, body)
            if (widgetId != 0) {
                AtlasWidgetSizing.apply(views, R.id.atlas_widget_root, context, AppWidgetManager.getInstance(context), widgetId)
            }
            return views
        }

        /** Asks the launcher to redraw every placed widget of this provider. */
        fun refreshAll(context: Context) {
            val manager = AppWidgetManager.getInstance(context)
            val ids = manager.getAppWidgetIds(android.content.ComponentName(context, AtlasWidgetProvider::class.java))
            for (id in ids) manager.updateAppWidget(id, views(context, id))
        }
    }
}
