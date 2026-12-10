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

    /**
     * SQLite books store GDate as YYYYMMDD and booleans as 0/1, matching upstream gnc-schedxaction-sql.cpp
     * (columns guid,name,enabled,start_date,end_date,last_occur,num_occur,rem_occur,auto_create,auto_notify,
     * adv_creation,adv_notify,instance_count,template_act_guid) and gnc-recurrence-sql.cpp
     * (recurrences: obj_guid,recurrence_mult,recurrence_period_type,recurrence_period_start,recurrence_weekend_adjust).
     * The row is mapped to the XML key names so both formats share one validator.
     */
    fun fromSql(row: Map<String, String>, recurrence: Map<String, String>): JSONObject {
        fun gdate(v: String?): String {
            if (v.isNullOrEmpty()) return ""
            require(Regex("\\d{8}").matches(v)) { "Invalid scheduled date." }
            return "${v.substring(0, 4)}-${v.substring(4, 6)}-${v.substring(6)}"
        }
        fun flag(v: String?): String = if (v == "1") "y" else "n"
        val f = mutableMapOf(
            "sx:id" to row["guid"].orEmpty(),
            "sx:name" to row["name"].orEmpty(),
            "sx:enabled" to flag(row["enabled"]),
            "sx:autoCreate" to flag(row["auto_create"]),
            "sx:autoCreateNotify" to flag(row["auto_notify"]),
            "sx:advanceCreateDays" to row["adv_creation"].orEmpty(),
            "sx:advanceRemindDays" to row["adv_notify"].orEmpty(),
            "sx:instanceCount" to row["instance_count"].orEmpty(),
            "sx:start/gdate" to gdate(row["start_date"]),
            "sx:last/gdate" to gdate(row["last_occur"]),
            "sx:end/gdate" to gdate(row["end_date"]),
            "sx:templ-acct" to row["template_act_guid"].orEmpty(),
            RECURRENCE + "recurrence:mult" to recurrence["mult"].orEmpty(),
            RECURRENCE + "recurrence:period_type" to recurrence["period_type"].orEmpty(),
            RECURRENCE + "recurrence:start/gdate" to gdate(recurrence["start"]),
            RECURRENCE + "recurrence:weekend_adj" to recurrence["weekend_adj"].orEmpty(),
        )
        // GnuCash stores "no occurrence limit" as 0/0 in the NOT NULL count columns.
        val num = row["num_occur"].orEmpty()
        val rem = row["rem_occur"].orEmpty()
        if (num != "0" || rem != "0") {
            f["sx:num-occur"] = num
            f["sx:rem-occur"] = rem
        }
        return read(f)
    }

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
