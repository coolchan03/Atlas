package ai.offgridmobile.atlasdevice

import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import org.json.JSONObject

/** Lets the app set the content every Atlas home-screen widget shows. Contract: TypeScript src/widgets/contract.ts. */
class AtlasWidgetModule(private val ctx: ReactApplicationContext) : ReactContextBaseJavaModule(ctx) {
    override fun getName() = "AtlasWidgets"

    /** Saves the content as JSON {title, lines: string[]} and redraws the placed widgets. */
    @ReactMethod
    fun setContent(json: String, promise: Promise) {
        try {
            val parsed = JSONObject(json)
            ctx.getSharedPreferences(AtlasWidgetProvider.PREFS, android.content.Context.MODE_PRIVATE)
                .edit().putString(AtlasWidgetProvider.KEY, parsed.toString()).apply()
            AtlasWidgetProvider.refreshAll(ctx)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("ATLAS_WIDGETS", e)
        }
    }

    /** Saves the offline feed widget's content (same JSON shape as setContent) and redraws the placed feed widgets. */
    @ReactMethod
    fun setFeedContent(json: String, promise: Promise) {
        try {
            val parsed = JSONObject(json)
            ctx.getSharedPreferences(AtlasFeedWidgetProvider.PREFS, android.content.Context.MODE_PRIVATE)
                .edit().putString(AtlasFeedWidgetProvider.KEY, parsed.toString()).apply()
            AtlasFeedWidgetProvider.refreshAll(ctx)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("ATLAS_WIDGETS", e)
        }
    }

    /** Saves the designed widget (title, lines, colors, background, opacity, padding as JSON) and redraws the placed custom widgets. */
    @ReactMethod
    fun setCustomContent(json: String, promise: Promise) {
        try {
            val parsed = JSONObject(json)
            ctx.getSharedPreferences(AtlasCustomWidgetProvider.PREFS, android.content.Context.MODE_PRIVATE)
                .edit().putString(AtlasCustomWidgetProvider.KEY, parsed.toString()).apply()
            AtlasCustomWidgetProvider.refreshAll(ctx)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("ATLAS_WIDGETS", e)
        }
    }

    /** Saves the canvas widget's worked-out design (see src/widgets/canvas/resolveCanvas.ts) and redraws the placed canvas widgets. */
    @ReactMethod
    fun setCanvasContent(json: String, promise: Promise) {
        try {
            AtlasCanvasWidgetProvider.save(ctx, json)
            AtlasCanvasWidgetProvider.refreshAll(ctx)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("ATLAS_WIDGETS", e)
        }
    }

    /** Apps with a launcher icon as JSON [{label, package}], for the canvas widget's app: taps. */
    @ReactMethod
    fun listLaunchableApps(promise: Promise) {
        try {
            promise.resolve(AtlasCanvasTaps.launchableApps(ctx))
        } catch (e: Exception) {
            promise.reject("ATLAS_WIDGETS", e)
        }
    }
}
