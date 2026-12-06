package ai.offgridmobile.atlasdevice

import java.math.BigInteger
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone

internal data class JournalPosting(val id: String, val accountId: String, val amount: String, val memo: String)
internal data class JournalDraft(val id: String, val date: String, val description: String, val currency: String, val splits: List<JournalPosting>)
internal data class BookChangePlan(val edits: List<BookFieldEdit>, val journals: List<JournalDraft>, val accounts: List<AccountChange> = emptyList(), val reconciliation:StatementReconciliation? = null, val scheduled: List<ScheduledChange> = emptyList())

/** A new journal is an explicit, balanced set of ordinary currency postings, never a repair by inference. */
internal object GnuCashJournalPlan {
    private val ordinary = setOf("BANK", "CASH", "CREDIT", "ASSET", "LIABILITY", "INCOME", "EXPENSE", "EQUITY")
    private val currencyPattern = Regex("CURRENCY:[A-Z]{3}")
    private val amountPattern = Regex("(-?\\d{1,19})/(\\d{1,10})")
    private val utc = TimeZone.getTimeZone("UTC")

    fun date(value: String): String {
        require(Regex("\\d{4}-\\d{2}-\\d{2}").matches(value) && value.substring(0, 4).toInt() >= 1900) { "Use a valid posting date from 1900 onward." }
        val format = SimpleDateFormat("yyyy-MM-dd", Locale.ROOT).apply { isLenient = false; timeZone = utc }
        require(format.format(requireNotNull(format.parse(value))) == value) { "Invalid posting date." }
        return value
    }
    fun postedDate(value: String, format: String): String = if (format == "sqlite") "${date(value).replace("-", "")}110000" else "${date(value)} 11:00:00 +0000"
    fun enteredDate(format: String, now: Date = Date()): String = SimpleDateFormat(if (format == "sqlite") "yyyyMMddHHmmss" else "yyyy-MM-dd HH:mm:ss Z", Locale.ROOT).apply { timeZone = utc }.format(now)

    fun numeric(value: String): Pair<Long, Long> {
        val m = requireNotNull(amountPattern.matchEntire(value)) { "Invalid journal amount." }
        val n = m.groupValues[1].toLong()
        val d = m.groupValues[2].toLong()
        require(n != 0L && d in 1..1_000_000_000L && value == "$n/$d") { "Use a canonical, nonzero exact amount." }
        return n to d
    }
    fun requirePrecision(value: String, units: Long) {
        val (n, d) = numeric(value)
        require(units in 1..1_000_000_000L && (BigInteger.valueOf(n) * BigInteger.valueOf(units)).mod(BigInteger.valueOf(d)).signum() == 0) { "A journal amount exceeds the account or currency precision." }
    }
    private fun reserve(ids: MutableSet<String>, id: String) {
        require(id == GnuCashEditPlan.guid(id) && ids.add(id)) { "Repeated or invalid new ledger identifier." }
    }
    private fun text(value: String, required: Boolean = false) {
        require(value.length <= 2048 && GnuCashEditPlan.validText(value) && (!required || value.isNotBlank())) { "Use single-line journal text of at most 2,048 characters." }
    }
    private fun account(id: String, currency: String, ledger: EditLedger) {
        val a = requireNotNull(ledger.accounts[id]) { "Posting account not found." }
        require(a.type in ordinary && a.commodity == currency && GnuCashEditPlan.posted(id, ledger)) { "Choose an ordinary posted account in the journal currency." }
    }
    private fun transaction(entry: JournalDraft, ledger: EditLedger, ids: MutableSet<String>): EditTransaction {
        reserve(ids, entry.id)
        require(currencyPattern.matches(entry.currency)) { "Select an ordinary currency." }
        require(entry.splits.size in 2..100 && entry.splits.map { it.accountId }.toSet().size >= 2) { "Use at least two distinct posting accounts." }
        text(entry.description, true)
        val splits = entry.splits.associate { row ->
            reserve(ids, row.id)
            account(row.accountId, entry.currency, ledger)
            numeric(row.amount)
            text(row.memo)
            row.id to EditSplit(row.id, row.accountId, row.amount, row.amount, row.memo, "n")
        }
        return EditTransaction(entry.id, postedDate(entry.date, ledger.format), entry.description, entry.currency, splits).also {
            GnuCashEditPlan.checkTransaction(it, ledger)
        }
    }
    fun expected(ledger: EditLedger, plan: BookChangePlan): EditLedger {
        plan.reconciliation?.let {
            require(plan.edits.isEmpty() && plan.journals.isEmpty() && plan.accounts.isEmpty())
            return GnuCashReconcilePlan.expected(ledger,it)
        }
        require(plan.edits.size + plan.journals.size + plan.accounts.size in 1..100) { "Queue between one and 100 changes." }
        val accounts = GnuCashAccountPlan.expected(ledger, plan.accounts)
        val revised = if (plan.edits.isNotEmpty()) GnuCashEditPlan.expected(accounts, plan.edits) else accounts
        require(revised.accounts[revised.rootId]?.type == "ROOT")
        val ids = revised.accounts.keys.toMutableSet()
        ids.addAll(revised.transactions.keys)
        revised.transactions.values.forEach { ids.addAll(it.splits.keys) }
        val transactions = revised.transactions.toMutableMap()
        require(transactions.size + plan.journals.size <= 25000)
        require(revised.transactions.values.sumOf { it.splits.size } + plan.journals.sumOf { it.splits.size } <= 100000)
        plan.journals.forEach { entry -> transactions[entry.id] = transaction(entry, revised, ids) }
        return revised.copy(transactions = transactions)
    }
}
