package ai.offgridmobile.atlasdevice

import org.json.JSONArray
import org.json.JSONObject
import org.xmlpull.v1.XmlPullParser
import org.xmlpull.v1.XmlPullParserFactory
import java.io.InputStream

/** Reads posted ledger records only; scheduled templates are not posted transactions. */
internal object GnuCashXml {
    private const val NS = "http://www.gnucash.org/XML/"
    private fun tag(p: XmlPullParser): String {
        val ns = p.namespace.orEmpty()
        return if (ns.startsWith(NS)) ns.removePrefix(NS) + ":" + p.name else if (ns.isEmpty()) p.name else "foreign:" + p.name
    }
    private fun next(p: XmlPullParser): Int {
        val event = p.nextToken()
        require(event != XmlPullParser.DOCDECL && p.depth <= 64)
        require(event != XmlPullParser.ENTITY_REF || p.text != null)
        return event
    }
    private fun fields(p: XmlPullParser, keys: Set<String>, split: ((JSONObject) -> Unit)? = null): Map<String, String> {
        val depth = p.depth
        val path = mutableListOf<String>()
        val result = mutableMapOf<String, String>()
        var capture: String? = null
        var text = StringBuilder()
        while (true) {
            when (next(p)) {
                XmlPullParser.START_TAG -> {
                    require(capture == null)
                    path.add(tag(p))
                    val key = path.joinToString("/")
                    if (split != null && key == "trn:splits/trn:split") {
                        split(readSplit(p))
                        path.removeAt(path.lastIndex)
                    } else if (key in keys) {
                        require(key !in result)
                        capture = key
                        text = StringBuilder()
                    }
                }
                XmlPullParser.END_TAG -> {
                    if (p.depth == depth) return result
                    capture?.let { result[it] = text.toString().trim(); capture = null }
                    path.removeAt(path.lastIndex)
                }
                XmlPullParser.TEXT, XmlPullParser.CDSECT, XmlPullParser.ENTITY_REF -> {
                    if (capture != null) {
                        text.append(p.text.orEmpty())
                        require(text.length <= 16384)
                    }
                }
                XmlPullParser.END_DOCUMENT -> throw IllegalArgumentException("Incomplete XML.")
            }
        }
    }
    internal fun commodity(space: String?, name: String?): String {
        if (name.isNullOrBlank()) return ""
        val ns = if (space == "ISO4217" || space == "CURRENCY") "CURRENCY" else space.orEmpty()
        return "$ns:$name"
    }
    private fun readContact(p:XmlPullParser,kind:String):JSONObject{
        val ns=if(kind=="customer")"cust" else "vendor"
        val f=fields(p,setOf("$ns:guid","$ns:id","$ns:name","$ns:notes","$ns:active","$ns:currency/cmdty:space","$ns:currency/cmdty:id"))
        return GnuCashContacts.record(f["$ns:guid"].orEmpty(),kind,f["$ns:id"].orEmpty(),f["$ns:name"].orEmpty(),f["$ns:notes"].orEmpty(),f["$ns:active"].orEmpty(),commodity(f["$ns:currency/cmdty:space"],f["$ns:currency/cmdty:id"]))
    }
    private fun readAccount(p: XmlPullParser): JSONObject {
        val f = fields(p, setOf("act:id", "act:name", "act:type", "act:parent", "act:commodity/cmdty:space", "act:commodity/cmdty:id"))
        return JSONObject().put("id", f["act:id"].orEmpty()).put("name", f["act:name"].orEmpty())
            .put("type", f["act:type"].orEmpty()).put("parentId", f["act:parent"].orEmpty())
            .put("commodity", commodity(f["act:commodity/cmdty:space"], f["act:commodity/cmdty:id"]))
    }
    private fun readSplit(p: XmlPullParser): JSONObject {
        val f = fields(p, setOf("split:id", "split:account", "split:value", "split:quantity", "split:memo", "split:reconciled-state", "split:reconcile-date/ts:date"))
        return JSONObject().put("id", f["split:id"].orEmpty()).put("accountId", f["split:account"].orEmpty())
            .put("value", f["split:value"].orEmpty()).put("quantity", f["split:quantity"].orEmpty())
            .put("memo", f["split:memo"].orEmpty()).put("reconciled", f["split:reconciled-state"].orEmpty())
            .put("reconcileDate", f["split:reconcile-date/ts:date"].orEmpty())
    }
    private fun readTransaction(p: XmlPullParser): JSONObject {
        val splits = JSONArray()
        var splitChars = 0
        val f = fields(p, setOf("trn:id", "trn:date-posted/ts:date", "trn:description", "trn:currency/cmdty:space", "trn:currency/cmdty:id")) {
            require(splits.length() < 10000)
            splitChars += it.toString().length
            require(splitChars <= 8 * 1024 * 1024)
            splits.put(it)
        }
        return JSONObject().put("id", f["trn:id"].orEmpty()).put("date", f["trn:date-posted/ts:date"].orEmpty())
            .put("description", f["trn:description"].orEmpty())
            .put("currency", commodity(f["trn:currency/cmdty:space"], f["trn:currency/cmdty:id"])).put("splits", splits)
    }
    fun read(input: InputStream, format: String): JSONObject {
        val p = XmlPullParserFactory.newInstance().apply { isNamespaceAware = true }.newPullParser()
        p.setFeature(XmlPullParser.FEATURE_PROCESS_DOCDECL, false)
        p.setInput(input, "UTF-8")
        val records = GnuCashRecords(format)
        var rootSeen = false
        var bookCount = 0
        var inBook = false
        var root = ""
        while (true) {
            when (next(p)) {
                XmlPullParser.START_TAG -> {
                    val name = tag(p)
                    if (p.depth == 1) {
                        require(!rootSeen && name == "gnc-v2")
                        rootSeen = true
                    } else if (p.depth == 2 && name == "gnc:book") {
                        require(++bookCount == 1)
                        inBook = true
                    } else if (inBook && p.depth == 3) {
                        when (name) {
                            "gnc:account" -> {
                                val a = readAccount(p)
                                if (a.getString("type") == "ROOT" && a.getString("parentId").isEmpty()) {
                                    require(root.isEmpty())
                                    root = a.getString("id")
                                }
                                records.addAccount(a)
                            }
                            "gnc:transaction" -> records.addTransaction(readTransaction(p))
                            "gnc:schedxaction" -> records.addScheduled(GnuCashScheduled.read(fields(p, GnuCashScheduled.KEYS)))
                            "gnc:GncCustomer" -> records.addContact(readContact(p,"customer"))
                            "gnc:GncVendor" -> records.addContact(readContact(p,"vendor"))
                        }
                    }
                }
                XmlPullParser.END_TAG -> if (p.depth == 2 && tag(p) == "gnc:book") inBook = false
                XmlPullParser.END_DOCUMENT -> {
                    require(rootSeen && bookCount == 1 && root.isNotEmpty() && !inBook)
                    return records.result(root)
                }
            }
        }
    }
}
