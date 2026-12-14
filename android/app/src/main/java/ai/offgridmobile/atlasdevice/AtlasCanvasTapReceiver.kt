package ai.offgridmobile.atlasdevice

import android.appwidget.AppWidgetManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/**
 * Takes the canvas widget's own taps, ticks and placing callbacks. It is not exported, so only Atlas's own pending intents
 * reach it: no other app can make Atlas flip a switch, send a broadcast or turn on the torch. (The widget provider itself has
 * to stay open to the launcher.)
 */
class AtlasCanvasTapReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val what = intent.getStringExtra(AtlasCanvasTaps.EXTRA_WHAT)
        val widget = intent.getIntExtra(AtlasCanvasTaps.EXTRA_WIDGET, AppWidgetManager.INVALID_APPWIDGET_ID)
        when (intent.action) {
            AtlasCanvasWidgetProvider.ACTION_TICK -> AtlasCanvasWidgetProvider.refreshAll(context)
            AtlasCanvasWidgetProvider.ACTION_REFRESH -> {
                if (what == "update") AtlasCanvasRefresh.now(context)
                AtlasCanvasWidgetProvider.refreshAll(context)
            }
            AtlasCanvasWidgetProvider.ACTION_PINNED -> {
                val design = intent.getStringExtra(AtlasCanvasWidgetProvider.EXTRA_DESIGN)
                val id = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID)
                if (design != null && id != AppWidgetManager.INVALID_APPWIDGET_ID) {
                    AtlasCanvasStore.assign(context, id, design)
                    AtlasCanvasWidgetProvider.draw(context, AppWidgetManager.getInstance(context), id)
                }
            }
            AtlasCanvasTaps.ACTION_SYSTEM -> AtlasCanvasTaps.actInPlace(context, what)
            AtlasCanvasTaps.ACTION_BROADCAST -> AtlasCanvasTaps.sendBroadcast(context, what)
            AtlasCanvasTaps.ACTION_GLOBAL -> if (widget != AppWidgetManager.INVALID_APPWIDGET_ID) AtlasCanvasWidgetProvider.flip(context, widget, what)
        }
    }
}
