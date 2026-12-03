package ai.offgridmobile.atlasdevice

import org.json.JSONArray
import org.json.JSONObject
import java.util.Locale

/** Compare every normalized record, including SQLite template transactions, not only the edited row. */
internal object GnuCashEditProjection {
    private fun <T> rows(array: JSONArray, transform: (JSONObject) -> Pair<String, T>): Map<String, T> {
        val result = LinkedHashMap<String, T>()
        for (i in 0 until array.length()) {
            val (key, value) = transform(array.getJSONObject(i))
            require(!result.containsKey(key)) { "Duplicate ledger identifier." }
            result[key] = value
        }
        return result
    }
    private fun JSONObject.id(key: String): String = GnuCashEditPlan.guid(getString(key))
    private fun JSONObject.optId(key: String): String = GnuCashEditPlan.optionalGuid(getString(key))
    private fun split(s: JSONObject): Pair<String, EditSplit> {
        val id = s.id("id")
        return id to EditSplit(id, s.id("accountId"), s.getString("value"), s.getString("quantity"), s.getString("memo"), s.getString("reconciled"), s.optString("reconcileDate"))
    }
    fun read(book: JSONObject): EditLedger {
        val accounts = rows(book.getJSONArray("accounts")) { a ->
            val id = a.id("id")
            id to EditAccount(id, a.getString("name"), a.getString("type").uppercase(Locale.ROOT), a.optId("parentId"), a.getString("commodity"))
        }
        val transactions = rows(book.getJSONArray("transactions")) { t ->
            val id = t.id("id")
            id to EditTransaction(id, t.getString("date"), t.getString("description"), t.getString("currency"), rows(t.getJSONArray("splits"), ::split))
        }
        val allSplits = hashSetOf<String>()
        require(transactions.values.all { tx -> tx.splits.keys.all(allSplits::add) }) { "Duplicate split identifier." }
        return EditLedger(book.getString("format"), book.id("rootId"), book.optId("templateRootId"), accounts, transactions)
    }
    private fun fieldEdits(a: JSONArray): List<BookFieldEdit> {
        require(a.length() <= 100)
        return (0 until a.length()).map { i ->
            val e = a.getJSONObject(i)
            BookFieldEdit(e.getString("kind"), e.getString("transactionId"), e.getString("splitId"), e.getString("before"), e.getString("after"))
        }
    }
    private fun journal(j: JSONObject): JournalDraft {
        val rows = j.getJSONArray("splits")
        require(rows.length() in 2..100)
        val splits = (0 until rows.length()).map { i ->
            val s = rows.getJSONObject(i)
            JournalPosting(s.getString("id"), s.getString("accountId"), s.getString("amount"), s.getString("memo"))
        }
        return JournalDraft(j.getString("id"), j.getString("date"), j.getString("description"), j.getString("currency"), splits)
    }
    fun plan(json: String): BookChangePlan {
        require(json.length <= 2 * 1024 * 1024)
        // Existing correction-only callers can still send the old array contract.
        if (json.trimStart().startsWith("[")) return BookChangePlan(fieldEdits(JSONArray(json)), emptyList())
        val obj = JSONObject(json)
        val drafts = obj.getJSONArray("journals")
        require(drafts.length() <= 100)
        val accounts = if (obj.has("accounts")) obj.getJSONArray("accounts") else JSONArray()
        require(accounts.length() <= 100)
        val changes = (0 until accounts.length()).map { i ->
            val a = accounts.getJSONObject(i)
            AccountChange(a.getString("kind"), a.getString("id"), a.getString("name"), a.optString("before"), a.optString("parentId"), a.optString("type"), a.optString("commodity"))
        }
        val reconciliation = if (obj.has("reconciliation")) {
            val r = obj.getJSONObject("reconciliation")
            val selected = r.getJSONArray("selected")
            require(selected.length() <= 5000)
            StatementReconciliation(r.getString("accountId"),r.getString("date"),r.getString("opening"),r.getString("ending"),(0 until selected.length()).map { selected.getString(it) })
        } else null
        val scheduled = GnuCashScheduledEdits.parse(if (obj.has("scheduled")) obj.getJSONArray("scheduled") else null)
        return BookChangePlan(fieldEdits(obj.getJSONArray("edits")), (0 until drafts.length()).map { journal(drafts.getJSONObject(it)) }, changes, reconciliation, scheduled)
    }
}
