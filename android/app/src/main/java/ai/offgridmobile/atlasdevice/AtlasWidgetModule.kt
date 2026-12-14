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

    /** Saves one worked-out canvas design (see src/widgets/canvas/resolveCanvas.ts) and redraws the placed canvas widgets. */
    @ReactMethod
    fun setCanvasContent(json: String, promise: Promise) = setCanvasDesign(json, promise)

    /** Saves one worked-out canvas design by its id, keeping the others, and redraws the placed canvas widgets. Resolves the id. */
    @ReactMethod
    fun setCanvasDesign(json: String, promise: Promise) {
        try {
            val id = AtlasCanvasStore.save(ctx, json)
            AtlasCanvasWidgetProvider.refreshAll(ctx)
            promise.resolve(id)
        } catch (e: Exception) {
            promise.reject("ATLAS_WIDGETS", e)
        }
    }

    /** Forgets a saved canvas design; widgets that showed it fall back to the newest design. */
    @ReactMethod
    fun removeCanvasDesign(id: String, promise: Promise) {
        try {
            AtlasCanvasStore.remove(ctx, id)
            AtlasCanvasWidgetProvider.refreshAll(ctx)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("ATLAS_WIDGETS", e)
        }
    }

    /** Shows a saved design on one placed canvas widget. */
    @ReactMethod
    fun assignCanvasWidget(widgetId: Double, designId: String, promise: Promise) {
        try {
            AtlasCanvasStore.assign(ctx, widgetId.toInt(), designId)
            AtlasCanvasWidgetProvider.refreshAll(ctx)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("ATLAS_WIDGETS", e)
        }
    }

    /** Placed canvas widgets as JSON [{widget, design, name}]. */
    @ReactMethod
    fun listCanvasWidgets(promise: Promise) {
        try {
            promise.resolve(AtlasCanvasWidgetProvider.list(ctx))
        } catch (e: Exception) {
            promise.reject("ATLAS_WIDGETS", e)
        }
    }

    /** Asks the home screen to place a canvas widget showing this design. Resolves false where the launcher can't. */
    @ReactMethod
    fun pinCanvasWidget(designId: String, promise: Promise) {
        try {
            promise.resolve(AtlasCanvasWidgetProvider.pin(ctx, designId))
        } catch (e: Exception) {
            promise.reject("ATLAS_WIDGETS", e)
        }
    }

    /** The phone's live values right now (battery, system, network, music, notifications) as PhoneNow JSON, for the editor's preview. */
    @ReactMethod
    fun canvasPhoneNow(promise: Promise) {
        try {
            promise.resolve(AtlasCanvasLive.snapshot(ctx))
        } catch (e: Exception) {
            promise.reject("ATLAS_WIDGETS", e)
        }
    }

    /** Opens the system page where the user can let Atlas read music and notifications for widgets. */
    @ReactMethod
    fun openNotificationAccess(promise: Promise) {
        try {
            val intent = android.content.Intent("android.settings.ACTION_NOTIFICATION_LISTENER_SETTINGS").addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK)
            ctx.startActivity(intent)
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
