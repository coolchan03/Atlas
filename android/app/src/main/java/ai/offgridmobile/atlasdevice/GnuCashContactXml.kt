package ai.offgridmobile.atlasdevice

import org.w3c.dom.Element

/** Update only the name, notes and active flag of an existing XML business object. */
internal object GnuCashContactXml {
    private const val NS="http://www.gnucash.org/XML/"
    private fun children(e:Element)= (0 until e.childNodes.length).mapNotNull { e.childNodes.item(it) as? Element }
    private fun field(e:Element,ns:String,name:String):Element? =
        children(e).filter{it.namespaceURI==NS+ns&&it.localName==name}.also{require(it.size<=1)}.firstOrNull()
    private fun value(e:Element,ns:String,name:String):String =
        field(e,ns,name)?.let { require(children(it).isEmpty());it.textContent.trim() }.orEmpty()
    fun apply(book:Element,edit:ContactCorrection){
        require(edit.kind in setOf("customer","vendor"))
        val ns=if(edit.kind=="customer")"cust" else "vendor"
        val tag=if(edit.kind=="customer")"GncCustomer" else "GncVendor"
        val record=children(book).single{it.namespaceURI==NS+"gnc"&&it.localName==tag&&value(it,ns,"guid").lowercase()==edit.id}
        require(value(record,ns,"name")==edit.before.name&&value(record,ns,"notes")==edit.before.notes&&value(record,ns,"active")== (if(edit.before.active)"1" else "0"))
        if(edit.before.name!=edit.after.name)requireNotNull(field(record,ns,"name")).textContent=edit.after.name
        if(edit.before.active!=edit.after.active)requireNotNull(field(record,ns,"active")).textContent=if(edit.after.active)"1" else "0"
        if(edit.before.notes!=edit.after.notes){
            val prior=field(record,ns,"notes")
            if(prior!=null)prior.textContent=edit.after.notes
            else{
                val notes=record.ownerDocument.createElementNS(NS+ns,"$ns:notes")
                notes.textContent=edit.after.notes
                record.insertBefore(notes,field(record,ns,"terms")?:requireNotNull(field(record,ns,"taxincluded")))
            }
        }
    }
}
