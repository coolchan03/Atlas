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
    private fun node(parent:Element,ns:String,name:String,text:String?=null,guid:Boolean=false):Element {
        val item=parent.ownerDocument.createElementNS(NS+ns,"$ns:$name")
        if(guid)item.setAttribute("type","guid")
        if(text!=null)item.textContent=text
        parent.appendChild(item)
        return item
    }
    private fun create(book:Element,edit:ContactCorrection,ns:String,tag:String){
        val nodes=book.getElementsByTagName("*")
        for(i in 0 until nodes.length){
            val e=nodes.item(i) as? Element?:continue
            if(e.getAttribute("type")=="guid")require(e.textContent.trim().lowercase()!=edit.id)
        }
        val prior=children(book).filter{it.namespaceURI==NS+"gnc"&&it.localName==tag}
        val count=children(book).filter{it.namespaceURI==NS+"gnc"&&it.localName=="count-data"&&it.getAttributeNS(NS+"cd","type")=="gnc:$tag"}
        require(count.size<=1)
        count.firstOrNull()?.let{require(it.textContent.trim().toInt()==prior.size);it.textContent=(prior.size+1).toString()}
        GnuCashXmlJournal.currencyUnits(book,edit.currency)
        val record=book.ownerDocument.createElementNS(NS+"gnc","gnc:$tag")
        record.setAttribute("version","2.0.0")
        node(record,ns,"guid",edit.id,true)
        node(record,ns,"name",edit.after.name)
        node(record,ns,"id",edit.code)
        node(record,ns,"addr").setAttribute("version","2.0.0")
        if(edit.kind=="customer")node(record,ns,"shipaddr").setAttribute("version","2.0.0")
        if(edit.after.notes.isNotEmpty())node(record,ns,"notes",edit.after.notes)
        node(record,ns,"taxincluded","USEGLOBAL")
        node(record,ns,"active",if(edit.after.active)"1" else "0")
        if(edit.kind=="customer"){node(record,ns,"discount","0/1");node(record,ns,"credit","0/1")}
        val currency=node(record,ns,"currency")
        node(currency,"cmdty","space","ISO4217")
        node(currency,"cmdty","id",edit.currency.removePrefix("CURRENCY:"))
        node(record,ns,"use-tt","0")
        book.insertBefore(record,prior.lastOrNull()?.nextSibling)
    }
    fun apply(book:Element,edit:ContactCorrection){
        require(edit.kind in setOf("customer","vendor"))
        val ns=if(edit.kind=="customer")"cust" else "vendor"
        val tag=if(edit.kind=="customer")"GncCustomer" else "GncVendor"
        if(edit.before==null){create(book,edit,ns,tag);return}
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
