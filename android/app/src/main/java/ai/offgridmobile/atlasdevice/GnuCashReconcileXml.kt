package ai.offgridmobile.atlasdevice

import org.w3c.dom.Element

/** Update only reconciliation fields and the account's last-statement metadata. */
internal object GnuCashReconcileXml {
    private const val NS="http://www.gnucash.org/XML/"
    private fun Element.elements():List<Element> = (0 until childNodes.length).mapNotNull { childNodes.item(it) as? Element }
    private fun Element.field(space:String,name:String):Element? =
        elements().filter { it.namespaceURI==NS+space && it.localName==name }.also { require(it.size<=1) }.firstOrNull()
    private fun Element.text(space:String,name:String):String=field(space,name)?.let { require(it.elements().isEmpty());it.textContent.trim() }.orEmpty()
    private fun Element.make(space:String,name:String,value:String?=null):Element =
        ownerDocument.createElementNS(NS+space,"$space:$name").also { if(value!=null)it.textContent=value }
    private fun slot(parent:Element,key:String):Element? = parent.elements().filter { it.tagName=="slot" && it.text("slot","key")==key }
        .also { require(it.size<=1) }.firstOrNull()
    private fun addSlot(parent:Element,key:String,type:String):Element {
        val s=parent.ownerDocument.createElement("slot")
        s.appendChild(s.make("slot","key",key))
        val value=s.make("slot","value").also { it.setAttribute("type",type) }
        s.appendChild(value);parent.appendChild(s);return value
    }
    private fun value(parent:Element,key:String,type:String):Element? = slot(parent,key)?.let {
        requireNotNull(it.field("slot","value")).also { v -> require(v.getAttribute("type")==type) }
    }
    private fun updateAccount(account:Element,date:String) {
        val slots=account.field("act","slots")?:account.make("act","slots").also { account.insertBefore(it,account.field("act","parent")) }
        val frame=value(slots,"reconcile-info","frame")?:addSlot(slots,"reconcile-info","frame")
        require(slot(frame,"postpone")==null) { "Complete the postponed reconciliation in GnuCash first." }
        require(value(frame,"include-children","integer")?.textContent?.trim()?.toLong()==null || value(frame,"include-children","integer")?.textContent?.trim()?.toLong()==0L) { "Subaccount reconciliation is not supported." }
        val previous=value(frame,"last-date","integer")
        previous?.let { require(GnuCashReconcilePlan.epochDate(it.textContent.trim().toLong())<=date) { "A later statement is already reconciled." } }
        (previous?:addSlot(frame,"last-date","integer")).textContent=GnuCashReconcilePlan.epoch(date).toString()
    }
    fun apply(account:Element,transactions:Collection<Element>,plan:StatementReconciliation) {
        val chosen=plan.selected.toMutableSet()
        updateAccount(account,plan.date)
        for(tx in transactions){
            val splits=requireNotNull(tx.field("trn","splits")).elements().filter { it.namespaceURI==NS+"trn" && it.localName=="split" }
            for(split in splits){
                if(!chosen.remove(GnuCashEditPlan.guid(split.text("split","id"))))continue
                require(GnuCashEditPlan.guid(split.text("split","account"))==plan.accountId)
                val state=requireNotNull(split.field("split","reconciled-state"))
                require(state.textContent.trim() in setOf("n","c"))
                state.textContent="y"
                val date=split.field("split","reconcile-date")?:split.make("split","reconcile-date").also {
                    split.insertBefore(it,requireNotNull(split.field("split","value")))
                }
                val timestamp=date.field("ts","date")?:date.make("ts","date").also { date.appendChild(it) }
                require(date.elements().size==1)
                timestamp.textContent=GnuCashJournalPlan.postedDate(plan.date,"xml")
            }
        }
        require(chosen.isEmpty()) { "Selected postings are missing." }
    }
}
