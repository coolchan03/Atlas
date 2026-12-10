package ai.offgridmobile.atlasdevice

import java.util.Locale

/** New accounts and name-only corrections: never delete, move, or change an existing account's type. */
internal data class AccountChange(val kind: String, val id: String, val name: String, val before: String = "", val parentId: String = "", val type: String = "", val commodity: String = "")
internal object GnuCashAccountPlan {
    private val families = mapOf("BANK" to "ASSET", "CASH" to "ASSET", "ASSET" to "ASSET", "CREDIT" to "LIABILITY", "LIABILITY" to "LIABILITY", "INCOME" to "INCOME", "EXPENSE" to "EXPENSE", "EQUITY" to "EQUITY")
    private fun safeName(name: String): Boolean = name.isNotBlank() && name.length <= 150 && ':' !in name && GnuCashEditPlan.validText(name) && !Regex("^(imbalance|orphan)", RegexOption.IGNORE_CASE).containsMatchIn(name)
    fun expected(ledger: EditLedger, changes: List<AccountChange>): EditLedger {
        require(changes.size <= 100)
        if (changes.isEmpty()) return ledger
        val accounts = ledger.accounts.toMutableMap()
        val ids = (accounts.keys + ledger.transactions.keys + ledger.transactions.values.flatMap { it.splits.keys }).toMutableSet()
        val targets = hashSetOf<String>()
        changes.forEach { change ->
            val id = GnuCashEditPlan.guid(change.id)
            require(id == change.id && targets.add(id) && safeName(change.name)) { "Invalid or duplicate account change." }
            val current = ledger.copy(accounts = accounts)
            val next = when (change.kind) {
                "create" -> {
                    require(ids.add(id) && accounts.size < 10000 && change.type in families && Regex("CURRENCY:[A-Z]{3}").matches(change.commodity))
                    require(ledger.accounts.values.any { it.commodity == change.commodity && GnuCashEditPlan.posted(it.id, ledger) }) { "Choose a currency already in the book." }
                    val parent = requireNotNull(accounts[change.parentId])
                    require(GnuCashEditPlan.posted(parent.id, current) && (parent.id == ledger.rootId || (families[parent.type] == families[change.type] && parent.commodity == change.commodity))) { "Choose the root or a compatible parent account." }
                    EditAccount(id, change.name, change.type, parent.id, change.commodity)
                }
                "rename" -> {
                    val old = requireNotNull(accounts[id])
                    require(old.type in families && safeName(old.name) && old.name == change.before && old.name != change.name && GnuCashEditPlan.posted(id, current)) { "Invalid or stale account rename." }
                    old.copy(name = change.name)
                }
                else -> error("Unsupported account change.")
            }
            require(accounts.values.none { it.id != id && it.parentId == next.parentId && it.name.lowercase(Locale.ROOT) == next.name.lowercase(Locale.ROOT) }) { "An account with that name already exists under this parent." }
            accounts[id] = next
        }
        return ledger.copy(accounts = accounts)
    }
}
