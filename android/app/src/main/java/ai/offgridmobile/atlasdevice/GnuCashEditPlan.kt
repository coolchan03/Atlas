package ai.offgridmobile.atlasdevice

import java.math.BigInteger
import java.util.Locale

internal data class BookFieldEdit(val kind: String, val transactionId: String, val splitId: String, val before: String, val after: String)
internal data class EditAccount(val id: String, val name: String, val type: String, val parentId: String, val commodity: String)
internal data class EditSplit(val id: String, val accountId: String, val value: String, val quantity: String, val memo: String, val reconciled: String, val reconcileDate: String = "")
internal data class EditTransaction(val id: String, val date: String, val description: String, val currency: String, val splits: Map<String, EditSplit>)
internal data class EditLedger(val format: String, val rootId: String, val templateRootId: String, val accounts: Map<String, EditAccount>, val transactions: Map<String, EditTransaction>)

/** Validate explicit field corrections against the original and final balanced posted transactions. */
internal object GnuCashEditPlan {
    private val guidPattern = Regex("[a-f0-9]{32}")
    private val amountPattern = Regex("(-?\\d{1,19})/(-?\\d{1,19})")
    private val safeTypes = setOf("BANK", "CASH", "CREDIT", "ASSET", "LIABILITY", "INCOME", "EXPENSE", "EQUITY")
    fun guid(value: String): String = value.lowercase(Locale.ROOT).also { require(guidPattern.matches(it)) { "Invalid ledger identifier." } }
    fun optionalGuid(value: String): String = if (value.isEmpty()) "" else guid(value)

    internal fun validText(text: String): Boolean {
        if (text.length > 4096 || text != text.trim()) return false
        var i = 0
        while (i < text.length) {
            val cp = text.codePointAt(i)
            if (cp < 32 || cp in 0xD800..0xDFFF || cp == 0xFFFE || cp == 0xFFFF) return false
            i += Character.charCount(cp)
        }
        return true
    }

    internal data class Fraction(val n: BigInteger, val d: BigInteger) {
        fun plus(other: Fraction): Fraction = reduced(n * other.d + other.n * d, d * other.d)
        companion object {
            fun reduced(n: BigInteger, d: BigInteger): Fraction {
                require(d.signum() > 0)
                val g = n.abs().gcd(d)
                val rn = n / g
                val rd = d / g
                require(rn.bitLength() <= 1024 && rd.bitLength() <= 1024) { "Exact arithmetic limit exceeded." }
                return Fraction(rn, rd)
            }
            fun parse(value: String): Fraction {
                val m = requireNotNull(amountPattern.matchEntire(value)) { "Invalid posting amount." }
                val n = m.groupValues[1].toBigInteger()
                val d = m.groupValues[2].toBigInteger()
                return if (d.signum() < 0) reduced(n * -d, BigInteger.ONE) else reduced(n, d)
            }
        }
    }

    internal fun posted(accountId: String, ledger: EditLedger): Boolean {
        var current = accountId
        val visited = hashSetOf<String>()
        repeat(128) {
            if (!visited.add(current)) return false
            val a = ledger.accounts[current] ?: return false
            if (a.parentId.isEmpty()) return a.id == ledger.rootId && a.type == "ROOT"
            current = a.parentId
        }
        return false
    }

    internal fun checkTransaction(tx: EditTransaction, ledger: EditLedger) {
        require(tx.splits.size >= 2 && tx.currency.isNotBlank()) { "Only complete posted transactions can be edited." }
        var total = Fraction(BigInteger.ZERO, BigInteger.ONE)
        tx.splits.values.forEach { split ->
            val account = requireNotNull(ledger.accounts[split.accountId])
            require(account.type != "ROOT" && posted(account.id, ledger)) { "Scheduled or disconnected transactions cannot be edited." }
            val value = Fraction.parse(split.value)
            val quantity = Fraction.parse(split.quantity)
            require(account.commodity != tx.currency || value == quantity) { "This transaction has inconsistent amounts." }
            total = total.plus(value)
        }
        require(total.n.signum() == 0) { "This transaction is not balanced." }
    }

    private fun reclassify(split: EditSplit, tx: EditTransaction, ledger: EditLedger, edit: BookFieldEdit): EditSplit {
        require(split.accountId == guid(edit.before) && split.reconciled == "n") { "Account or reconciliation state has changed." }
        val from = requireNotNull(ledger.accounts[split.accountId])
        val to = requireNotNull(ledger.accounts[guid(edit.after)])
        require(from.id != to.id && from.type in safeTypes && to.type in safeTypes && posted(to.id, ledger)) { "Choose a different posted account." }
        require(from.commodity.isNotBlank() && from.commodity == to.commodity) { "Account commodities must match." }
        require(tx.splits.values.all { ledger.accounts[it.accountId]?.type in safeTypes }) { "Business and investment transactions are not supported by this correction." }
        return split.copy(accountId = to.id)
    }

    internal fun calendarDate(raw: String): String {
        val prefix = Regex("^(\\d{4})-?(\\d{2})-?(\\d{2})(?:$|[ T\\d])").find(raw) ?: error("Invalid original posting date.")
        return GnuCashJournalPlan.date(prefix.groupValues.drop(1).joinToString("-"))
    }
    internal fun financialEditAllowed(tx: EditTransaction, ledger: EditLedger) {
        require(Regex("CURRENCY:[A-Z]{3}").matches(tx.currency) && tx.splits.values.map { it.accountId }.toSet().size >= 2 && tx.splits.values.all { s ->
            val a = ledger.accounts[s.accountId]
            a != null && a.type in safeTypes && a.commodity == tx.currency && s.reconciled == "n"
        }) { "Amounts and dates can only change on fully unreconciled, ordinary same-currency transactions." }
    }
    private fun applyField(tx: EditTransaction, ledger: EditLedger, edit: BookFieldEdit): EditTransaction {
        if (edit.kind == "description") {
            require(edit.splitId.isEmpty() && tx.description == edit.before && validText(edit.after)) { "Invalid or stale description correction." }
            return tx.copy(description = edit.after)
        }
        if (edit.kind == "date") {
            financialEditAllowed(tx, ledger)
            require(edit.splitId.isEmpty() && calendarDate(tx.date) == edit.before)
            return tx.copy(date = GnuCashJournalPlan.postedDate(edit.after, ledger.format))
        }
        val splitId = guid(edit.splitId)
        val split = requireNotNull(tx.splits[splitId]) { "The selected split is missing." }
        val revised = when (edit.kind) {
            "memo" -> {
                require(split.memo == edit.before && validText(edit.after)) { "Invalid or stale memo correction." }
                split.copy(memo = edit.after)
            }
            "account" -> reclassify(split, tx, ledger, edit)
            "amount" -> {
                financialEditAllowed(tx, ledger)
                require(split.value == edit.before)
                GnuCashJournalPlan.numeric(edit.after)
                require(Fraction.parse(edit.before) != Fraction.parse(edit.after)) { "Unchanged posting amount." }
                split.copy(value = edit.after, quantity = edit.after)
            }
            "cleared" -> {
                val a = requireNotNull(ledger.accounts[split.accountId])
                require(a.type in setOf("BANK", "CASH", "CREDIT", "ASSET", "LIABILITY") && a.commodity == tx.currency && tx.splits.values.all { ledger.accounts[it.accountId]?.type in safeTypes })
                require(split.reconciled == edit.before && edit.before in setOf("n", "c") && edit.after in setOf("n", "c")) { "Only cleared/unreconciled status can change here." }
                split.copy(reconciled = edit.after)
            }
            else -> throw IllegalArgumentException("Unsupported edit.")
        }
        return tx.copy(splits = tx.splits + (splitId to revised))
    }

    fun expected(ledger: EditLedger, edits: List<BookFieldEdit>): EditLedger {
        require(edits.isNotEmpty() && edits.size <= 100) { "Queue between one and 100 corrections." }
        require(ledger.accounts[ledger.rootId]?.type == "ROOT") { "Invalid book root." }
        val changed = ledger.transactions.toMutableMap()
        val checked = hashSetOf<String>()
        val targets = hashSetOf<Triple<String, String, String>>()
        edits.forEach { edit ->
            val txId = guid(edit.transactionId)
            val splitId = optionalGuid(edit.splitId)
            require(edit.before != edit.after && edit.before.length <= 16384 && targets.add(Triple(edit.kind, txId, splitId))) { "Duplicate, unchanged or oversized correction." }
            val tx = requireNotNull(changed[txId]) { "The selected transaction is missing." }
            if (checked.add(txId)) checkTransaction(tx, ledger)
            changed[txId] = applyField(tx, ledger, edit)
        }
        val moneyEdits = edits.filter { it.kind in setOf("amount", "date") }.map { guid(it.transactionId) }.toSet()
        moneyEdits.forEach { id ->
            financialEditAllowed(requireNotNull(ledger.transactions[id]), ledger)
            financialEditAllowed(requireNotNull(changed[id]), ledger)
            require(edits.none { guid(it.transactionId) == id && it.kind == "cleared" }) { "Save financial changes before marking a posting cleared." }
        }
        checked.forEach { checkTransaction(requireNotNull(changed[it]), ledger) }
        return ledger.copy(transactions = changed)
    }
}
