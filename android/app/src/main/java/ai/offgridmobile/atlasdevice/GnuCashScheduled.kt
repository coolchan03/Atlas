package ai.offgridmobile.atlasdevice

import org.json.JSONObject

/**
 * Reads native GnuCash scheduled transactions (`gnc:schedxaction`) from XML books.
 * Element names follow upstream `gnucash-v2.rnc` (ScheduledTransaction, RecurrenceContent, GDate).
 * Read-only: templates are returned as records and never posted as ordinary transactions.
 */
internal object GnuCashScheduled {
    private val RECURRENCE = "sx:schedule/gnc:recurrence/"
    internal val KEYS = setOf(
        "sx:id", "sx:name", "sx:enabled", "sx:autoCreate", "sx:autoCreateNotify",
        "sx:advanceCreateDays", "sx:advanceRemindDays", "sx:instanceCount",
        "sx:start/gdate", "sx:last/gdate", "sx:end/gdate", "sx:num-occur", "sx:rem-occur",
        "sx:templ-acct",
        RECURRENCE + "recurrence:mult", RECURRENCE + "recurrence:period_type",
        RECURRENCE + "recurrence:start/gdate", RECURRENCE + "recurrence:weekend_adj",
    )
    private val PERIODS = setOf("once", "day", "week", "month", "end of month", "nth weekday", "last weekday", "year")
    private val WEEKEND = setOf("none", "back", "forward")

    /** `f` is the field map captured for [KEYS] from one `gnc:schedxaction` element. */
    fun read(f: Map<String, String>): JSONObject {
        val end = f["sx:end/gdate"].orEmpty()
        val numOccur = f["sx:num-occur"].orEmpty()
        val remOccur = f["sx:rem-occur"].orEmpty()
        // The schema allows either an end date or a count pair, never both.
        require(end.isEmpty() || (numOccur.isEmpty() && remOccur.isEmpty())) { "Scheduled transaction has both an end date and an occurrence count." }
        require((numOccur.isEmpty()) == (remOccur.isEmpty())) { "Scheduled transaction occurrence count is incomplete." }
        val period = f[RECURRENCE + "recurrence:period_type"].orEmpty()
        require(period.isEmpty() || period in PERIODS) { "Unsupported scheduled recurrence period." }
        val weekend = f[RECURRENCE + "recurrence:weekend_adj"].orEmpty()
        require(weekend.isEmpty() || weekend in WEEKEND) { "Unsupported weekend adjustment." }
        return JSONObject()
            .put("id", f["sx:id"].orEmpty())
            .put("name", f["sx:name"].orEmpty())
            .put("enabled", f["sx:enabled"] == "y")
            .put("autoCreate", f["sx:autoCreate"] == "y")
            .put("advanceCreateDays", f["sx:advanceCreateDays"]?.toIntOrNull() ?: 0)
            .put("advanceRemindDays", f["sx:advanceRemindDays"]?.toIntOrNull() ?: 0)
            .put("instanceCount", f["sx:instanceCount"]?.toIntOrNull() ?: 0)
            .put("start", f["sx:start/gdate"].orEmpty())
            .put("last", f["sx:last/gdate"].orEmpty())
            .put("end", end)
            .put("numOccur", numOccur.toIntOrNull() ?: JSONObject.NULL)
            .put("remOccur", remOccur.toIntOrNull() ?: JSONObject.NULL)
            .put("templateAccountId", f["sx:templ-acct"].orEmpty())
            .put("recurrence", JSONObject()
                .put("multiplier", f[RECURRENCE + "recurrence:mult"]?.toIntOrNull() ?: 1)
                .put("periodType", period)
                .put("start", f[RECURRENCE + "recurrence:start/gdate"].orEmpty())
                .put("weekendAdjust", weekend.ifEmpty { "none" }))
    }
}
