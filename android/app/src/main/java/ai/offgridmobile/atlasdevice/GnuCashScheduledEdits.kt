package ai.offgridmobile.atlasdevice

import android.content.ContentValues
import android.database.sqlite.SQLiteDatabase
import org.json.JSONArray
import org.json.JSONObject
import org.w3c.dom.Element

/**
 * Metadata edits to native scheduled-transaction templates, applied to the protected working copy only.
 * `before` is the template as the user reviewed it; `after` is the validated result from TypeScript.
 * Split amounts of template transactions are not changed here.
 */
internal data class ScheduledChange(val id: String, val before: JSONObject, val after: JSONObject)

internal object GnuCashScheduledEdits {
    private const val NS = "http://www.gnucash.org/XML/"
    private val DATE = Regex("\\d{4}-\\d{2}-\\d{2}")
    private val PERIODS = setOf("once", "day", "week", "month", "end of month", "nth weekday", "last weekday", "year")
    private val WEEKEND = setOf("none", "back", "forward")

    fun parse(array: JSONArray?): List<ScheduledChange> {
        if (array == null) return emptyList()
        require(array.length() <= 100) { "Too many scheduled template changes." }
        return (0 until array.length()).map { i ->
            val change = array.getJSONObject(i)
            val before = change.getJSONObject("before")
            val after = change.getJSONObject("after")
            val id = GnuCashEditPlan.guid(after.getString("id"))
            require(GnuCashEditPlan.guid(before.getString("id")) == id) { "Scheduled template identity changed." }
            validate(after)
            ScheduledChange(id, before, after)
        }
    }

    private fun validate(t: JSONObject) {
        require(t.getString("name").isNotBlank() && t.getString("name").length <= 2048) { "Invalid scheduled template name." }
        require(DATE.matches(t.getString("start"))) { "Invalid scheduled template start date." }
        val end = t.optString("end")
        require(end.isEmpty() || DATE.matches(end)) { "Invalid scheduled template end date." }
        val hasCount = !t.isNull("numOccur")
        require(!(hasCount && end.isNotEmpty())) { "A template cannot have both an end date and an occurrence count." }
        val rec = t.getJSONObject("recurrence")
        require(rec.getString("periodType") in PERIODS) { "Unsupported scheduled recurrence period." }
        require(rec.getString("weekendAdjust") in WEEKEND) { "Unsupported weekend adjustment." }
        require(rec.getInt("multiplier") in 1..100000) { "Recurrence multiplier out of range." }
        require(DATE.matches(rec.getString("start"))) { "Invalid recurrence start date." }
    }

    private fun flag(v: Boolean): Int = if (v) 1 else 0
    private fun sqlDate(iso: String): String? = if (iso.isEmpty()) null else iso.replace("-", "")
    private fun count(t: JSONObject, key: String): Int = if (t.isNull(key)) 0 else t.getInt(key)

    /** SQLite: guarded UPDATEs. Each must touch exactly one row, so a stale or duplicated template fails the save. */
    fun applySql(db: SQLiteDatabase, change: ScheduledChange) {
        val b = change.before
        val a = change.after
        val rec = a.getJSONObject("recurrence")
        val updated = db.update("schedxactions", ContentValues().apply {
            put("name", a.getString("name"))
            put("enabled", flag(a.getBoolean("enabled")))
            put("auto_create", flag(a.getBoolean("autoCreate")))
            put("adv_creation", a.getInt("advanceCreateDays"))
            put("adv_notify", a.getInt("advanceRemindDays"))
            put("start_date", sqlDate(a.getString("start")))
            put("end_date", sqlDate(a.optString("end")))
            put("num_occur", count(a, "numOccur"))
            put("rem_occur", count(a, "remOccur"))
        }, "lower(guid)=? AND name COLLATE BINARY=? AND enabled=?",
            arrayOf(change.id, b.getString("name"), flag(b.getBoolean("enabled")).toString()))
        require(updated == 1) { "A scheduled template has changed or is missing." }
        val recurrences = db.update("recurrences", ContentValues().apply {
            put("recurrence_mult", rec.getInt("multiplier"))
            put("recurrence_period_type", rec.getString("periodType"))
            put("recurrence_period_start", sqlDate(rec.getString("start")))
            put("recurrence_weekend_adjust", rec.getString("weekendAdjust"))
        }, "lower(obj_guid)=?", arrayOf(change.id))
        require(recurrences == 1) { "Scheduled template recurrence is missing or ambiguous." }
    }

    /** XML: rebuild the template's children in the order required by upstream gnucash-v2.rnc. */
    fun applyXml(book: Element, changes: List<ScheduledChange>) {
        for (change in changes) {
            val sx = findTemplate(book, change.id)
            val b = change.before
            val a = change.after
            val kids = children(sx)
            require(text(kids, "sx", "name") == b.getString("name")) { "A scheduled template has changed." }
            require(text(kids, "sx", "enabled") == (if (b.getBoolean("enabled")) "y" else "n")) { "A scheduled template has changed." }
            val doc = sx.ownerDocument
            fun field(space: String, name: String, value: String): Element =
                doc.createElementNS(NS + space, "$space:$name").also { it.textContent = value }
            fun gdate(value: String): Element = doc.createElement("gdate").also { it.textContent = value }
            fun dated(space: String, name: String, value: String): Element =
                field(space, name, "").also { it.appendChild(gdate(value)) }
            val keep = { space: String, name: String -> one(kids, space, name) }
            val id = requireNotNull(keep("sx", "id")) { "Scheduled template identity is missing." }
            val rebuilt = mutableListOf<Element>(id)
            rebuilt.add(field("sx", "name", a.getString("name")))
            rebuilt.add(field("sx", "enabled", if (a.getBoolean("enabled")) "y" else "n"))
            rebuilt.add(field("sx", "autoCreate", if (a.getBoolean("autoCreate")) "y" else "n"))
            rebuilt.add(keep("sx", "autoCreateNotify") ?: field("sx", "autoCreateNotify", "n"))
            rebuilt.add(field("sx", "advanceCreateDays", a.getInt("advanceCreateDays").toString()))
            rebuilt.add(field("sx", "advanceRemindDays", a.getInt("advanceRemindDays").toString()))
            rebuilt.add(keep("sx", "instanceCount") ?: field("sx", "instanceCount", "0"))
            rebuilt.add(dated("sx", "start", a.getString("start")))
            keep("sx", "last")?.let { rebuilt.add(it) }
            if (!a.isNull("numOccur")) {
                rebuilt.add(field("sx", "num-occur", a.getInt("numOccur").toString()))
                rebuilt.add(field("sx", "rem-occur", a.getInt("remOccur").toString()))
            } else if (a.optString("end").isNotEmpty()) {
                rebuilt.add(dated("sx", "end", a.getString("end")))
            }
            rebuilt.add(requireNotNull(keep("sx", "templ-acct")) { "Scheduled template account is missing." })
            rebuilt.add(rebuildSchedule(doc, requireNotNull(keep("sx", "schedule")), a.getJSONObject("recurrence")))
            kids.filter { it.namespaceURI == NS + "sx" && it.localName == "deferredInstance" }.forEach { rebuilt.add(it) }
            keep("sx", "slots")?.let { rebuilt.add(it) }
            while (sx.firstChild != null) sx.removeChild(sx.firstChild)
            rebuilt.forEach { sx.appendChild(it) }
        }
    }

    private fun rebuildSchedule(doc: org.w3c.dom.Document, schedule: Element, rec: JSONObject): Element {
        while (schedule.firstChild != null) schedule.removeChild(schedule.firstChild)
        val recurrence = doc.createElementNS(NS + "gnc", "gnc:recurrence").also { it.setAttribute("version", "1.0.0") }
        fun child(name: String, value: String) = doc.createElementNS(NS + "recurrence", "recurrence:$name").also { it.textContent = value }
        recurrence.appendChild(child("mult", rec.getInt("multiplier").toString()))
        recurrence.appendChild(child("period_type", rec.getString("periodType")))
        recurrence.appendChild(child("start", "").also { it.appendChild(doc.createElement("gdate").also { g -> g.textContent = rec.getString("start") }) })
        recurrence.appendChild(child("weekend_adj", rec.getString("weekendAdjust")))
        schedule.appendChild(recurrence)
        return schedule
    }

    private fun findTemplate(book: Element, id: String): Element {
        val matches = children(book).filter { it.namespaceURI == NS + "gnc" && it.localName == "schedxaction" && text(children(it), "sx", "id") == id }
        require(matches.size == 1) { "A scheduled template has changed or is missing." }
        return matches.single()
    }

    private fun children(e: Element): List<Element> = (0 until e.childNodes.length).mapNotNull { e.childNodes.item(it) as? Element }
    private fun one(kids: List<Element>, space: String, name: String): Element? =
        kids.filter { it.namespaceURI == NS + space && it.localName == name }.also { require(it.size <= 1) { "Duplicate scheduled template field." } }.firstOrNull()
    private fun text(kids: List<Element>, space: String, name: String): String = one(kids, space, name)?.textContent?.trim().orEmpty()
}
