package ai.offgridmobile.atlasdevice

import android.appwidget.AppWidgetManager
import android.content.Context
import android.widget.RemoteViews

/**
 * Size-aware padding for the home-screen widgets (audit F28): 8dp for a 1x1 widget, 12dp for 2x1 or 1x2, and 16dp for
 * 2x2 or larger. Launchers report the placement in dp; a cell is about 70dp minus the launcher's own 30dp gutter.
 */
object AtlasWidgetSizing {
    const val PADDING_1X1_DP = 8
    const val PADDING_2X1_DP = 12
    const val PADDING_2X2_DP = 16

    fun cells(widthDp: Int, heightDp: Int): Pair<Int, Int> {
        val widthCells = maxOf(1, (widthDp.coerceAtLeast(0) + 30) / 70)
        val heightCells = maxOf(1, (heightDp.coerceAtLeast(0) + 30) / 70)
        return Pair(widthCells, heightCells)
    }

    fun paddingDp(widthDp: Int, heightDp: Int): Int {
        val (widthCells, heightCells) = cells(widthDp, heightDp)
        if (widthCells <= 1 && heightCells <= 1) return PADDING_1X1_DP
        if ((widthCells <= 2 && heightCells <= 1) || (widthCells <= 1 && heightCells <= 2)) return PADDING_2X1_DP
        return PADDING_2X2_DP
    }

    fun paddingDp(context: Context, manager: AppWidgetManager, widgetId: Int): Int {
        val options = manager.getAppWidgetOptions(widgetId)
        val widthDp = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 110)
        val heightDp = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 110)
        return paddingDp(widthDp, heightDp)
    }

    fun paddingPx(context: Context, manager: AppWidgetManager, widgetId: Int): Int =
        Math.round(paddingDp(context, manager, widgetId) * context.resources.displayMetrics.density)

    fun apply(views: RemoteViews, rootId: Int, context: Context, manager: AppWidgetManager, widgetId: Int) {
        val px = paddingPx(context, manager, widgetId)
        views.setViewPadding(rootId, px, px, px, px)
    }
}
