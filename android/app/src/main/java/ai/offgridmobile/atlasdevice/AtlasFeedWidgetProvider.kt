package ai.offgridmobile.atlasdevice

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.widget.RemoteViews
import ai.offgridmobile.R
import org.json.JSONObject

/**
 * The offline feed home-screen widget: the newest feed's theme and a few post titles. A tap opens atlas://app/feed.
 * It is its own widget kind so it never overwrites the next-up widget. The content is {title, lines: string[]} set by
 * AtlasWidgets.setFeedContent and kept in SharedPreferences, so it is still there after a restart.
 */
class AtlasFeedWidgetProvider : AppWidgetProvider() {
    override fun onUpdate(context: Context, manager: AppWidgetManager, appWidgetIds: IntArray) {
        for (id in appWidgetIds) manager.updateAppWidget(id, views(context, id))
    }

    companion object {
        const val PREFS = "atlas_feed_widget"
        const val KEY = "content"

        /** The layout for one placed widget, built from the saved content, with a tap that opens the feed screen. */
        fun views(context: Context, widgetId: Int = 0): RemoteViews {
            val views = RemoteViews(context.packageName, R.layout.atlas_widget)
            val raw = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, null)
            val content = raw?.let { runCatching { JSONObject(it) }.getOrNull() }
            views.setTextViewText(R.id.atlas_widget_title, content?.optString("title").takeUnless { it.isNullOrEmpty() } ?: "Offline feed")
            val lines = content?.optJSONArray("lines")
            val body = (0 until (lines?.length() ?: 0)).joinToString("\n") { lines?.optString(it).orEmpty() }
            views.setTextViewText(R.id.atlas_widget_body, body)
            val open = Intent(Intent.ACTION_VIEW, Uri.parse("atlas://app/feed")).setPackage(context.packageName)
            val tap = PendingIntent.getActivity(context, 0, open, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
            views.setOnClickPendingIntent(R.id.atlas_widget_title, tap)
            views.setOnClickPendingIntent(R.id.atlas_widget_body, tap)
            if (widgetId != 0) {
                AtlasWidgetSizing.apply(views, R.id.atlas_widget_root, context, AppWidgetManager.getInstance(context), widgetId)
            }
            return views
        }

        /** Asks the launcher to redraw every placed feed widget. */
        fun refreshAll(context: Context) {
            val manager = AppWidgetManager.getInstance(context)
            val ids = manager.getAppWidgetIds(ComponentName(context, AtlasFeedWidgetProvider::class.java))
            for (id in ids) manager.updateAppWidget(id, views(context, id))
        }
    }
}
