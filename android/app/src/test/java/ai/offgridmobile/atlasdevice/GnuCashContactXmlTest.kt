package ai.offgridmobile.atlasdevice

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import javax.xml.parsers.DocumentBuilderFactory

class GnuCashContactXmlTest {
    private val ns = "http://www.gnucash.org/XML/"
    private val guid = "0123456789abcdef0123456789abcdef"
    @Test fun preservesBusinessIdentifierAddressAndBillingTerms() {
        val xml = """<gnc:book xmlns:gnc="${ns}gnc" xmlns:cust="${ns}cust" xmlns:addr="${ns}addr"><gnc:GncCustomer><cust:guid>$guid</cust:guid><cust:name>Old</cust:name><cust:id>001</cust:id><cust:addr><addr:name>Billing</addr:name></cust:addr><cust:terms>unchanged</cust:terms><cust:taxincluded>USEGLOBAL</cust:taxincluded><cust:active>1</cust:active></gnc:GncCustomer></gnc:book>"""
        val book=DocumentBuilderFactory.newInstance().apply { isNamespaceAware=true }.newDocumentBuilder().parse(xml.byteInputStream()).documentElement
        fun field(name:String)=book.getElementsByTagNameNS(ns+"cust",name).item(0).textContent
        val edit=ContactCorrection(guid,"customer",ContactFields("Old","",true),ContactFields("New & Co","First\nSecond",false))
        GnuCashContactXml.apply(book,edit)
        assertEquals("New & Co",field("name"))
        assertEquals("First\nSecond",field("notes"))
        assertEquals("0",field("active"))
        assertEquals(guid,field("guid"))
        assertEquals("001",field("id"))
        assertEquals("unchanged",field("terms"))
        assertEquals("Billing",field("addr"))
        assertTrue(runCatching { GnuCashContactXml.apply(book,edit) }.isFailure)
    }
}
