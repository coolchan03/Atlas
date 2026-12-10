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
}
