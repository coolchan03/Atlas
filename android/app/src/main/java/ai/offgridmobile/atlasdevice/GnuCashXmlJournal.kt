package ai.offgridmobile.atlasdevice

import org.w3c.dom.Element
import java.util.Currency
import java.math.BigInteger

/** Append ordinary posted transactions; never rebuild the book from its lossy ledger projection. */
internal object GnuCashXmlJournal {
    private const val NS = "http://www.gnucash.org/XML/"
    private fun Element.children(): List<Element> = (0 until childNodes.length).mapNotNull { childNodes.item(it) as? Element }
    private fun Element.fields(space: String, name: String): List<Element> = children().filter { it.namespaceURI == NS + space && it.localName == name }
    private fun Element.one(space: String, name: String): Element? = fields(space, name).also { require(it.size <= 1) }.firstOrNull()
    private fun Element.text(space: String, name: String): String = one(space, name)?.let { require(it.children().isEmpty()); it.textContent.trim() }.orEmpty()
    private fun node(parent: Element, space: String, name: String, text: String? = null, guid: Boolean = false): Element {
        val item = parent.ownerDocument.createElementNS(NS + space, "$space:$name")
        if (guid) item.setAttribute("type", "guid")
        if (text != null) item.textContent = text
        parent.appendChild(item)
        return item
    }
    private fun iso(space: String) = space == "ISO4217" || space == "CURRENCY"
    internal fun currencyUnits(book: Element, currency: String): Long {
        val code = currency.removePrefix("CURRENCY:")
        val rows = book.fields("gnc", "commodity").filter { iso(it.text("cmdty", "space")) && it.text("cmdty", "id") == code }
        require(rows.size <= 1) { "Ambiguous currency definition." }
        val custom = rows.firstOrNull()?.text("cmdty", "fraction").orEmpty()
        if (custom.isNotEmpty()) return custom.toLong()
        val digits = Currency.getInstance(code).defaultFractionDigits
        require(digits in 0..9) { "Unsupported currency precision." }
        return BigInteger.TEN.pow(digits).toLong()
    }
    private fun accountAllows(account: Element, row: JournalPosting, currency: String, placeholder: (Element) -> Boolean) {
        require(!placeholder(account)) { "Placeholder accounts cannot receive postings." }
        val commodity = requireNotNull(account.one("act", "commodity"))
        require(iso(commodity.text("cmdty", "space")) && "CURRENCY:${commodity.text("cmdty", "id")}" == currency)
        GnuCashJournalPlan.requirePrecision(row.amount, account.text("act", "commodity-scu").toLong())
    }
    private fun checkIds(book: Element, newIds: Set<String>) {
        val nodes = book.getElementsByTagName("*")
        for (i in 0 until nodes.length) {
            val e = nodes.item(i) as? Element ?: continue
            if (e.getAttribute("type") == "guid") require(e.textContent.trim().lowercase() !in newIds) { "New identifier collides with an existing book object." }
        }
    }
    private fun append(book: Element, entry: JournalDraft, accounts: Map<String, Element>, placeholder: (Element) -> Boolean, before: Element?) {
        val units = currencyUnits(book, entry.currency)
        entry.splits.forEach { row ->
            accountAllows(requireNotNull(accounts[row.accountId]), row, entry.currency, placeholder)
            GnuCashJournalPlan.requirePrecision(row.amount, units)
        }
        val tx = book.ownerDocument.createElementNS(NS + "gnc", "gnc:transaction")
        tx.setAttribute("version", "2.0.0")
        node(tx, "trn", "id", entry.id, true)
        val currency = node(tx, "trn", "currency")
        node(currency, "cmdty", "space", "ISO4217")
        node(currency, "cmdty", "id", entry.currency.removePrefix("CURRENCY:"))
        node(node(tx, "trn", "date-posted"), "ts", "date", GnuCashJournalPlan.postedDate(entry.date, "xml"))
        node(node(tx, "trn", "date-entered"), "ts", "date", GnuCashJournalPlan.enteredDate("xml"))
        node(tx, "trn", "description", entry.description)
        // GnuCash uses the date-only slot to preserve the posting day across time zones.
        val slots = node(tx, "trn", "slots")
        val slot = tx.ownerDocument.createElement("slot").also { slots.appendChild(it) }
        node(slot, "slot", "key", "date-posted")
        val value = node(slot, "slot", "value").also { it.setAttribute("type", "gdate") }
        value.appendChild(tx.ownerDocument.createElement("gdate").also { it.textContent = entry.date })
        val splits = node(tx, "trn", "splits")
        entry.splits.forEach { row ->
            val split = node(splits, "trn", "split")
            node(split, "split", "id", row.id, true)
            if (row.memo.isNotEmpty()) node(split, "split", "memo", row.memo)
            node(split, "split", "reconciled-state", "n")
            node(split, "split", "value", row.amount)
            node(split, "split", "quantity", row.amount)
            node(split, "split", "account", row.accountId, true)
        }
        book.insertBefore(tx, before)
    }
    private fun updateCount(book: Element, originalCount: Int, added: Int, type: String = "transaction") {
        val counts = book.fields("gnc", "count-data").filter { it.getAttributeNS(NS + "cd", "type") == type }
        require(counts.size <= 1)
        counts.firstOrNull()?.let { count ->
            require(count.children().isEmpty() && count.textContent.trim().toInt() == originalCount) { "The transaction count in the original book is inconsistent." }
            count.textContent = (originalCount + added).toString()
        }
    }
    fun applyAccounts(book: Element, accounts: MutableMap<String, Element>, changes: List<AccountChange>) {
        if (changes.isEmpty()) return
        val creates = changes.filter { it.kind == "create" }
        checkIds(book, creates.map { it.id }.toSet())
        val prior = requireNotNull(book.fields("gnc", "account").lastOrNull())
        val before = prior.nextSibling
        updateCount(book, accounts.size, creates.size, "account")
        changes.forEach { change ->
            if (change.kind == "rename") {
                val account = requireNotNull(accounts[change.id])
                require(account.text("act", "name") == change.before)
                requireNotNull(account.one("act", "name")).textContent = change.name
            } else {
                require(change.kind == "create" && change.id !in accounts && change.parentId in accounts)
                val units = currencyUnits(book, change.commodity)
                require(units in 1..1_000_000_000L)
                val account = book.ownerDocument.createElementNS(NS + "gnc", "gnc:account")
                account.setAttribute("version", "2.0.0")
                node(account, "act", "name", change.name)
                node(account, "act", "id", change.id, true)
                node(account, "act", "type", change.type)
                val commodity = node(account, "act", "commodity")
                node(commodity, "cmdty", "space", "ISO4217")
                node(commodity, "cmdty", "id", change.commodity.removePrefix("CURRENCY:"))
                node(account, "act", "commodity-scu", units.toString())
                node(account, "act", "parent", change.parentId, true)
                book.insertBefore(account, before)
                accounts[change.id] = account
            }
        }
    }
    fun changeDate(tx: Element, before: String, after: String) {
        val date = requireNotNull(requireNotNull(tx.one("trn", "date-posted")).one("ts", "date"))
        require(GnuCashEditPlan.calendarDate(date.textContent.trim()) == before)
        val splits = requireNotNull(tx.one("trn", "splits"))
        val slots = tx.one("trn", "slots") ?: tx.ownerDocument.createElementNS(NS + "trn", "trn:slots").also { tx.insertBefore(it, splits) }
        val existing = slots.children()
        require(existing.size <= 1)
        val value = if (existing.isEmpty()) {
            val slot = tx.ownerDocument.createElement("slot").also { slots.appendChild(it) }
            node(slot, "slot", "key", "date-posted")
            node(slot, "slot", "value").also { it.setAttribute("type", "gdate") }
        } else {
            val slot = existing.single()
            require(slot.text("slot", "key") == "date-posted")
            requireNotNull(slot.one("slot", "value")).also { v ->
                require(v.getAttribute("type") == "gdate" && v.children().size == 1 && v.children().single().tagName == "gdate" && v.children().single().textContent.trim() == before)
            }
        }
        val gdate = value.children().firstOrNull() ?: tx.ownerDocument.createElement("gdate").also { value.appendChild(it) }
        gdate.textContent = GnuCashJournalPlan.date(after)
        date.textContent = GnuCashJournalPlan.postedDate(after, "xml")
    }
    fun apply(book: Element, accounts: Map<String, Element>, journals: List<JournalDraft>, placeholder: (Element) -> Boolean) {
        if (journals.isEmpty()) return
        checkIds(book, journals.flatMap { listOf(it.id) + it.splits.map { s -> s.id } }.toSet())
        val originalCount = book.fields("gnc", "transaction").size
        // GnuCash orders posted transactions before scheduled/template/business objects.
        val prior = book.children().lastOrNull { it.namespaceURI == NS + "gnc" && it.localName in setOf("account", "transaction") }
        require(prior != null)
        val before = prior.nextSibling as? Element ?: generateSequence(prior.nextSibling) { it.nextSibling }.filterIsInstance<Element>().firstOrNull()
        updateCount(book, originalCount, journals.size)
        journals.forEach { append(book, it, accounts, placeholder, before) }
    }
}
