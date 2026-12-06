package ai.offgridmobile.atlasdevice

import org.w3c.dom.Document
import org.w3c.dom.Element
import org.xml.sax.InputSource
import org.xml.sax.SAXException
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream
import java.io.FilterOutputStream
import java.io.InputStream
import java.io.OutputStream
import java.io.StringReader
import java.nio.ByteBuffer
import java.nio.charset.CodingErrorAction
import java.util.zip.GZIPInputStream
import java.util.zip.GZIPOutputStream
import javax.xml.XMLConstants
import javax.xml.parsers.DocumentBuilderFactory
import javax.xml.transform.OutputKeys
import javax.xml.transform.TransformerFactory
import javax.xml.transform.dom.DOMSource
import javax.xml.transform.stream.StreamResult

/** All writes target newly-created private files; the picked file is only an InputStream. */
internal object GnuCashCopyFiles {
    const val MAX_FILE = 32L * 1024 * 1024
    // DOM editing has a smaller ceiling than the streaming reader. Reject instead of risking an OOM.
    private const val MAX_XML = 16L * 1024 * 1024
    private const val NS = "http://www.gnucash.org/XML/"
    private val sqliteMagic = "SQLite format 3".toByteArray(Charsets.US_ASCII)

    fun isSQLite(header: ByteArray, count: Int): Boolean = count >= 16 && header.size >= 16 &&
        header.copyOfRange(0, 15).contentEquals(sqliteMagic) && header[15] == 0.toByte()

    fun format(file: File): String {
        val header = ByteArray(16)
        val count = file.inputStream().use { input ->
            var read = 0
            while (read < header.size) {
                val n = input.read(header, read, header.size - read)
                if (n < 0) break
                if (n > 0) read += n
            }
            read
        }
        return when {
            isSQLite(header, count) -> "sqlite"
            count >= 2 && header[0] == 31.toByte() && header[1] == 139.toByte() -> "gzip-xml"
            else -> "xml"
        }
    }

    private fun transfer(input: InputStream, output: OutputStream, limit: Long) {
        val bytes = ByteArray(64 * 1024)
        var total = 0L
        while (true) {
            val n = input.read(bytes)
            if (n < 0) break
            if (n == 0) continue
            total += n
            require(total <= limit) { "The selected book exceeds the editing size limit." }
            output.write(bytes, 0, n)
        }
    }

    fun copyNew(input: InputStream, target: File) {
        require(target.createNewFile()) { "A working file already exists." }
        try {
            FileOutputStream(target).use { out -> transfer(input, out, MAX_FILE); out.fd.sync() }
            require(target.length() > 0) { "Empty book." }
        } catch (e: Throwable) { target.delete(); throw e }
    }

    fun copyNew(source: File, target: File) {
        require(source.canonicalFile != target.canonicalFile && source.isFile) { "Invalid working file." }
        source.inputStream().use { copyNew(it, target) }
    }

    private fun readText(file: File): String {
        val bytes = ByteArrayOutputStream()
        file.inputStream().use { raw ->
            if (format(file) == "gzip-xml") GZIPInputStream(raw).use { transfer(it, bytes, MAX_XML) }
            else transfer(raw, bytes, MAX_XML)
        }
        val text = Charsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT)
            .onUnmappableCharacter(CodingErrorAction.REPORT).decode(ByteBuffer.wrap(bytes.toByteArray())).toString().removePrefix("\uFEFF")
        // XML DTD keywords are case-sensitive. Fail closed even if the literal occurs in a comment.
        require(!text.contains("<!DOCTYPE") && !text.contains("<!ENTITY")) { "DTD and entity declarations are not supported." }
        return text
    }

    private fun document(file: File): Document {
        val text = readText(file)
        val factory = DocumentBuilderFactory.newInstance()
        factory.isNamespaceAware = true
        factory.isExpandEntityReferences = false
        runCatching { factory.setXIncludeAware(false) }
        runCatching { factory.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true) }
        runCatching { factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true) }
        val builder = factory.newDocumentBuilder()
        builder.setEntityResolver { _, _ -> throw SAXException("External XML entities are forbidden.") }
        return builder.parse(InputSource(StringReader(text))).also { require(it.doctype == null) }
    }

    private fun Element.elements(): List<Element> {
        val out = ArrayList<Element>()
        val nodes = childNodes
        for (i in 0 until nodes.length) (nodes.item(i) as? Element)?.let(out::add)
        return out
    }
    private fun Element.fields(space: String, name: String): List<Element> = elements().filter { it.namespaceURI == NS + space && it.localName == name }
    private fun Element.field(space: String, name: String): Element? = fields(space, name).also { require(it.size <= 1) }.firstOrNull()
    private fun Element.text(space: String, name: String): String = field(space, name)?.let {
        require(it.elements().isEmpty()) { "Unexpected nested field." }
        it.textContent.trim()
    }.orEmpty()
    private fun Element.required(space: String, name: String): Element = requireNotNull(field(space, name)) { "Missing XML ledger field." }

    private fun index(rows: List<Element>, space: String): MutableMap<String, Element> {
        val map = LinkedHashMap<String, Element>()
        rows.forEach { row -> require(map.put(GnuCashEditPlan.guid(row.text(space, "id")), row) == null) { "Duplicate ledger identifier." } }
        return map
    }

    private fun placeholder(account: Element): Boolean {
        fun on(value: String): Boolean = value.isNotEmpty() && value != "0" && !value.equals("false", true)
        if (on(account.text("act", "placeholder"))) return true
        return account.field("act", "slots")?.elements()?.any { slot ->
            slot.text("slot", "key") == "placeholder" && on(slot.text("slot", "value"))
        } == true
    }

    private fun setText(parent: Element, space: String, name: String, before: String, after: String, insertBefore: Element?) {
        require(parent.text(space, name) == before) { "The original field no longer matches the reviewed correction." }
        val target = parent.field(space, name) ?: parent.ownerDocument.createElementNS(NS + space, "$space:$name").also {
            parent.insertBefore(it, insertBefore)
        }
        target.textContent = after
    }

    private fun plainSplit(split: Element) {
        val lot = split.text("split", "lot")
        require(lot.isEmpty() || lot.all { it == '0' }) { "Lot-linked postings cannot be changed." }
        require(split.field("split", "slots")?.elements()?.isNotEmpty() != true) { "Posting has additional metadata." }
    }
    private fun financialEdit(tx: Element) {
        val slots = tx.field("trn", "slots")?.elements().orEmpty()
        require(slots.size <= 1 && slots.all { it.text("slot", "key") == "date-posted" }) { "Transaction has additional metadata." }
        tx.required("trn", "splits").fields("trn", "split").forEach { s ->
            plainSplit(s)
            require(s.text("split", "reconciled-state") == "n")
        }
    }
    private fun changeSplit(book: Element, tx: Element, split: Element, edit: BookFieldEdit, accounts: Map<String, Element>) {
        when (edit.kind) {
            "memo" -> setText(split, "split", "memo", edit.before, edit.after,
                split.required("split", "id").nextSibling as? Element ?: split.elements().drop(1).firstOrNull())
            "account" -> {
                val field = split.required("split", "account")
                require(GnuCashEditPlan.guid(field.textContent.trim()) == GnuCashEditPlan.guid(edit.before))
                val from = requireNotNull(accounts[GnuCashEditPlan.guid(edit.before)])
                val to = requireNotNull(accounts[GnuCashEditPlan.guid(edit.after)])
                val lot = split.text("split", "lot")
                require(lot.isEmpty() || lot.all { it == '0' }) { "Cannot move a split linked to a lot." }
                require(split.field("split", "slots")?.elements()?.isNotEmpty() != true) { "Cannot move a split with additional metadata." }
                require(!placeholder(from) && !placeholder(to)) { "Placeholder accounts cannot receive postings." }
                require(split.text("split", "reconciled-state") == "n") { "Only unreconciled splits can be moved." }
                field.textContent = GnuCashEditPlan.guid(edit.after)
            }
            "amount" -> {
                financialEdit(tx)
                val account = requireNotNull(accounts[GnuCashEditPlan.guid(split.text("split", "account"))])
                require(!placeholder(account))
                val currency = tx.required("trn", "currency")
                val code = "CURRENCY:" + currency.text("cmdty", "id")
                GnuCashJournalPlan.requirePrecision(edit.after, GnuCashXmlJournal.currencyUnits(book, code))
                GnuCashJournalPlan.requirePrecision(edit.after, account.text("act", "commodity-scu").toLong())
                setText(split, "split", "value", edit.before, edit.after, null)
                split.required("split", "quantity").textContent = edit.after
            }
            "cleared" -> {
                plainSplit(split)
                require(edit.before in setOf("n", "c") && edit.after in setOf("n", "c") && split.field("split", "reconcile-date") == null)
                setText(split, "split", "reconciled-state", edit.before, edit.after, null)
            }
            else -> error("Unsupported split correction.")
        }
    }

    private fun applyXml(doc: Document, edits: List<BookFieldEdit>, journals: List<JournalDraft>, accountChanges: List<AccountChange>, reconciliation: StatementReconciliation?, contact:ContactCorrection?, scheduled: List<ScheduledChange>) {
        val root = doc.documentElement
        require(root.tagName == "gnc-v2" && root.namespaceURI.isNullOrEmpty()) { "Not a GnuCash v2 book." }
        val book = root.required("gnc", "book")
        if(contact!=null)GnuCashContactXml.apply(book,contact)
        GnuCashScheduledEdits.applyXml(book, scheduled)
        val accounts = index(book.fields("gnc", "account"), "act")
        GnuCashXmlJournal.applyAccounts(book, accounts, accountChanges)
        val txs = index(book.fields("gnc", "transaction"), "trn")
        if(reconciliation!=null){
            val account=requireNotNull(accounts[reconciliation.accountId]);require(!placeholder(account))
            GnuCashReconcileXml.apply(account,txs.values,reconciliation)
        }
        edits.forEach { edit ->
            val tx = requireNotNull(txs[GnuCashEditPlan.guid(edit.transactionId)])
            if (edit.kind == "description") {
                setText(tx, "trn", "description", edit.before, edit.after, tx.field("trn", "slots") ?: tx.required("trn", "splits"))
            } else if (edit.kind == "date") {
                financialEdit(tx)
                GnuCashXmlJournal.changeDate(tx, edit.before, edit.after)
            } else {
                val splits = index(tx.required("trn", "splits").fields("trn", "split"), "split")
                changeSplit(book, tx, requireNotNull(splits[GnuCashEditPlan.guid(edit.splitId)]), edit, accounts)
            }
        }
        GnuCashXmlJournal.apply(book, accounts, journals, ::placeholder)
    }

    private class Limited(out: OutputStream, private val limit: Long) : FilterOutputStream(out) {
        private var bytes = 0L
        private fun charge(n: Int) { bytes += n; require(bytes <= limit) { "Edited file exceeds the size limit." } }
        override fun write(b: Int) { charge(1); out.write(b) }
        override fun write(b: ByteArray, off: Int, len: Int) { charge(len); out.write(b, off, len) }
    }
    private fun serialize(doc: Document, out: OutputStream) {
        val factory = TransformerFactory.newInstance()
        runCatching { factory.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true) }
        factory.newTransformer().apply {
            setOutputProperty(OutputKeys.ENCODING, "UTF-8")
            setOutputProperty(OutputKeys.INDENT, "no")
        }.transform(DOMSource(doc), StreamResult(Limited(out, MAX_XML)))
    }

    /** Rewrite only a disposable working file, retaining the complete XML tree and compression format. */
    fun rewriteXml(working: File, edits: List<BookFieldEdit>, journals: List<JournalDraft> = emptyList(), accountChanges: List<AccountChange> = emptyList(), reconciliation: StatementReconciliation? = null, contact:ContactCorrection? = null, scheduled: List<ScheduledChange> = emptyList()) {
        val kind = format(working)
        require(kind != "sqlite")
        val doc = document(working)
        applyXml(doc, edits, journals, accountChanges, reconciliation, contact, scheduled)
        val stage = File.createTempFile("edited-", ".stage", working.parentFile)
        try {
            FileOutputStream(stage).use { raw ->
                val bounded = Limited(raw, MAX_FILE)
                if (kind == "gzip-xml") {
                    GZIPOutputStream(bounded).use { gzip -> serialize(doc, gzip); gzip.finish(); raw.fd.sync() }
                } else { serialize(doc, bounded); bounded.flush(); raw.fd.sync() }
            }
            require(stage.renameTo(working)) { "Could not replace the temporary working file." }
        } finally { stage.delete() }
    }
}
