package ai.offgridmobile.atlasdevice

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Test
import javax.xml.parsers.DocumentBuilderFactory

class GnuCashScheduledEditsTest {
    private val ns = "http://www.gnucash.org/XML/"
    private val sxId = "0123456789abcdef0123456789abcdef"
    private val templ = "fedcba9876543210fedcba9876543210"

    private val xml = """<gnc:book xmlns:gnc="${ns}gnc" xmlns:sx="${ns}sx" xmlns:recurrence="${ns}recurrence">
        <gnc:schedxaction version="2.0.0">
          <sx:id type="guid">$sxId</sx:id><sx:name>Rent</sx:name><sx:enabled>y</sx:enabled>
          <sx:autoCreate>n</sx:autoCreate><sx:autoCreateNotify>y</sx:autoCreateNotify>
          <sx:advanceCreateDays>0</sx:advanceCreateDays><sx:advanceRemindDays>0</sx:advanceRemindDays>
          <sx:instanceCount>0</sx:instanceCount><sx:start><gdate>2026-01-01</gdate></sx:start>
          <sx:templ-acct type="guid">$templ</sx:templ-acct>
          <sx:schedule><gnc:recurrence version="1.0.0"><recurrence:mult>1</recurrence:mult>
            <recurrence:period_type>month</recurrence:period_type>
            <recurrence:start><gdate>2026-01-01</gdate></recurrence:start>
            <recurrence:weekend_adj>none</recurrence:weekend_adj></gnc:recurrence></sx:schedule>
        </gnc:schedxaction></gnc:book>"""

    private fun book() = DocumentBuilderFactory.newInstance().apply { isNamespaceAware = true }
        .newDocumentBuilder().parse(xml.byteInputStream()).documentElement

    private fun template(name: String, enabled: Boolean, multiplier: Int, numOccur: Int? = null, end: String = "") = JSONObject()
        .put("id", sxId).put("name", name).put("enabled", enabled).put("autoCreate", false)
        .put("advanceCreateDays", 0).put("advanceRemindDays", 0).put("start", "2026-01-01").put("end", end)
        .put("numOccur", numOccur ?: JSONObject.NULL).put("remOccur", if (numOccur == null) JSONObject.NULL else 0)
        .put("recurrence", JSONObject().put("multiplier", multiplier).put("periodType", "month")
            .put("start", "2026-01-01").put("weekendAdjust", "none"))

    @Test fun rewritesTemplateMetadataInSchemaOrder() {
        val book = book()
        GnuCashScheduledEdits.applyXml(book, listOf(ScheduledChange(sxId, template("Rent", true, 1), template("Quarterly rent", true, 3))))
        val sx = book.getElementsByTagNameNS(ns + "gnc", "schedxaction").item(0) as org.w3c.dom.Element
        val order = (0 until sx.childNodes.length).mapNotNull { sx.childNodes.item(it) as? org.w3c.dom.Element }.map { it.localName }
        assertEquals(listOf("id", "name", "enabled", "autoCreate", "autoCreateNotify", "advanceCreateDays", "advanceRemindDays",
            "instanceCount", "start", "templ-acct", "schedule"), order)
        assertEquals("Quarterly rent", book.getElementsByTagNameNS(ns + "sx", "name").item(0).textContent)
        assertEquals("3", book.getElementsByTagNameNS(ns + "recurrence", "mult").item(0).textContent)
        assertEquals(templ, book.getElementsByTagNameNS(ns + "sx", "templ-acct").item(0).textContent)
    }

    @Test fun refusesAStaleTemplate() {
        val book = book()
        assertThrows(IllegalArgumentException::class.java) {
            GnuCashScheduledEdits.applyXml(book, listOf(ScheduledChange(sxId, template("Changed elsewhere", true, 1), template("x", true, 1))))
        }
    }

    @Test fun parseRejectsAnEndDateWithAnOccurrenceCount() {
        val change = JSONObject().put("before", template("Rent", true, 1)).put("after", template("Rent", true, 1, numOccur = 4, end = "2026-12-31"))
        assertThrows(IllegalArgumentException::class.java) { GnuCashScheduledEdits.parse(JSONArray().put(change)) }
    }
}
