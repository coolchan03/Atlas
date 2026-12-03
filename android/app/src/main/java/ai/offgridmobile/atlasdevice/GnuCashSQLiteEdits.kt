package ai.offgridmobile.atlasdevice

import android.content.ContentValues
import android.database.sqlite.SQLiteDatabase
import java.io.File

/** In-place corrections ONLY on the private disposable working copy. */
internal object GnuCashSQLiteEdits {
    private fun scalar(db: SQLiteDatabase, sql: String, args: Array<String> = emptyArray()): String {
        return db.rawQuery(sql, args).use { c ->
            require(c.moveToFirst()) { "Missing SQLite record." }
            val value = c.getString(0).orEmpty()
            require(!c.moveToNext()) { "Unexpected duplicate SQLite record." }
            value
        }
    }

    private fun ordinaryTable(db: SQLiteDatabase, table: String) {
        val sql = scalar(db, "SELECT sql FROM sqlite_master WHERE type='table' AND name=?", arrayOf(table))
        require(sql.isNotBlank() && !sql.contains("VIRTUAL TABLE", ignoreCase = true))
    }

    private fun check(db: SQLiteDatabase) {
        require(scalar(db, "PRAGMA quick_check") == "ok") { "SQLite integrity check failed." }
    }

    private fun allowMove(db: SQLiteDatabase, edit: BookFieldEdit) {
        ordinaryTable(db, "slots")
        val from = GnuCashEditPlan.guid(edit.before)
        val to = GnuCashEditPlan.guid(edit.after)
        for (id in listOf(from, to)) {
            require(scalar(db, "SELECT placeholder FROM accounts WHERE lower(guid)=?", arrayOf(id)) == "0") { "Placeholder or unknown account status." }
        }
        val split = GnuCashEditPlan.guid(edit.splitId)
        val tx = GnuCashEditPlan.guid(edit.transactionId)
        require(scalar(db, "SELECT count(*) FROM splits WHERE lower(guid)=? AND lower(tx_guid)=? AND reconcile_state='n' AND (lot_guid IS NULL OR lot_guid='' OR lot_guid=?)", arrayOf(split, tx, "0".repeat(32))) == "1") { "Reconciled or lot-linked splits cannot be moved." }
        require(scalar(db, "SELECT count(*) FROM slots WHERE lower(obj_guid)=?", arrayOf(split)) == "0") { "Cannot move a split with additional metadata." }
    }

    private fun currencyGuid(db: SQLiteDatabase, currency: String): String = scalar(db,
        "SELECT guid FROM commodities WHERE namespace IN ('ISO4217','CURRENCY') AND mnemonic=?", arrayOf(currency.removePrefix("CURRENCY:")))
    private fun changeAccount(db: SQLiteDatabase, change: AccountChange) {
        if (change.kind == "rename") {
            require(db.update("accounts", ContentValues().apply { put("name", change.name) },
                "lower(guid)=? AND name COLLATE BINARY=?", arrayOf(change.id, change.before)) == 1)
            return
        }
        require(change.kind == "create")
        val commodity = currencyGuid(db, change.commodity)
        val units = scalar(db, "SELECT fraction FROM commodities WHERE guid=?", arrayOf(commodity)).toLong()
        require(units in 1..1_000_000_000L)
        val parent = scalar(db, "SELECT guid FROM accounts WHERE lower(guid)=?", arrayOf(change.parentId))
        require(scalar(db, "SELECT count(*) FROM slots WHERE lower(obj_guid)=?", arrayOf(change.id)) == "0")
        db.insertOrThrow("accounts", null, ContentValues().apply {
            put("guid", change.id); put("name", change.name); put("account_type", change.type)
            put("commodity_guid", commodity); put("commodity_scu", units.toInt()); put("non_std_scu", 0)
            put("parent_guid", parent); put("code", ""); put("description", ""); put("hidden", 0); put("placeholder", 0)
        })
    }
    private fun financialEdit(db: SQLiteDatabase, tx: String) {
        ordinaryTable(db, "slots")
        require(scalar(db, "SELECT count(*) FROM splits WHERE lower(tx_guid)=? AND (coalesce(reconcile_state,'')<>'n' OR (coalesce(lot_guid,'') NOT IN ('',?)))", arrayOf(tx, "0".repeat(32))) == "0")
        require(scalar(db, "SELECT count(*) FROM slots WHERE lower(obj_guid) IN (SELECT lower(guid) FROM splits WHERE lower(tx_guid)=?)", arrayOf(tx)) == "0")
        require(scalar(db, "SELECT count(*) FROM slots WHERE lower(obj_guid)=? AND (coalesce(name,'')<>'date-posted' OR coalesce(slot_type,0)<>10)", arrayOf(tx)) == "0")
        require(scalar(db, "SELECT count(*) FROM slots WHERE lower(obj_guid)=?", arrayOf(tx)).toInt() <= 1)
    }
    private fun changeDate(db: SQLiteDatabase, tx: String, edit: BookFieldEdit): Int {
        financialEdit(db, tx)
        val raw = scalar(db, "SELECT post_date FROM transactions WHERE lower(guid)=?", arrayOf(tx))
        require(GnuCashEditPlan.calendarDate(raw) == edit.before)
        val date = GnuCashJournalPlan.date(edit.after).replace("-", "")
        val count = scalar(db, "SELECT count(*) FROM slots WHERE lower(obj_guid)=?", arrayOf(tx)).toInt()
        if (count == 1) {
            require(scalar(db, "SELECT gdate_val FROM slots WHERE lower(obj_guid)=? AND name='date-posted' AND slot_type=10", arrayOf(tx)) == edit.before.replace("-", ""))
            require(db.update("slots", ContentValues().apply { put("gdate_val", date) },
                "lower(obj_guid)=? AND name='date-posted' AND slot_type=10", arrayOf(tx)) == 1)
        } else {
            val actual = scalar(db, "SELECT guid FROM transactions WHERE lower(guid)=?", arrayOf(tx))
            db.insertOrThrow("slots", null, ContentValues().apply { put("obj_guid", actual); put("name", "date-posted"); put("slot_type", 10); put("gdate_val", date) })
        }
        return db.update("transactions", ContentValues().apply { put("post_date", GnuCashJournalPlan.postedDate(edit.after, "sqlite")) }, "lower(guid)=? AND post_date=?", arrayOf(tx, raw))
    }
    private fun changeAmount(db: SQLiteDatabase, tx: String, split: String, edit: BookFieldEdit): Int {
        financialEdit(db, tx)
        val ids = arrayOf(split, tx)
        val account = scalar(db, "SELECT account_guid FROM splits WHERE lower(guid)=? AND lower(tx_guid)=?", ids)
        val scu = scalar(db, "SELECT commodity_scu FROM accounts WHERE guid=? AND placeholder=0", arrayOf(account)).toLong()
        val commodity = scalar(db, "SELECT currency_guid FROM transactions WHERE lower(guid)=?", arrayOf(tx))
        require(scalar(db, "SELECT commodity_guid FROM accounts WHERE guid=?", arrayOf(account)) == commodity)
        val units = scalar(db, "SELECT fraction FROM commodities WHERE guid=?", arrayOf(commodity)).toLong()
        GnuCashJournalPlan.requirePrecision(edit.after, scu); GnuCashJournalPlan.requirePrecision(edit.after, units)
        require(scalar(db, "SELECT CAST(value_num AS TEXT)||'/'||CAST(value_denom AS TEXT) FROM splits WHERE lower(guid)=? AND lower(tx_guid)=?", ids) == edit.before)
        val (n,d) = GnuCashJournalPlan.numeric(edit.after)
        return db.update("splits", ContentValues().apply {
            put("value_num", n); put("value_denom", d); put("quantity_num", n); put("quantity_denom", d)
        }, "lower(guid)=? AND lower(tx_guid)=? AND reconcile_state='n'", ids)
    }
    private fun changeCleared(db: SQLiteDatabase, tx: String, split: String, edit: BookFieldEdit): Int {
        require(edit.before in setOf("n", "c") && edit.after in setOf("n", "c"))
        require(scalar(db, "SELECT count(*) FROM slots WHERE lower(obj_guid)=?", arrayOf(split)) == "0")
        return db.update("splits", ContentValues().apply { put("reconcile_state", edit.after) },
            "lower(guid)=? AND lower(tx_guid)=? AND reconcile_state=? AND coalesce(lot_guid,'') IN ('',?) AND coalesce(reconcile_date,'') IN ('','19700101000000')",
            arrayOf(split, tx, edit.before, "0".repeat(32)))
    }

    private fun update(db: SQLiteDatabase, edit: BookFieldEdit) {
        val tx = GnuCashEditPlan.guid(edit.transactionId)
        val split = GnuCashEditPlan.optionalGuid(edit.splitId)
        val count = when (edit.kind) {
            "description" -> db.update("transactions", ContentValues().apply { put("description", edit.after) },
                "lower(guid)=? AND coalesce(description,'') COLLATE BINARY=?", arrayOf(tx, edit.before))
            "memo" -> db.update("splits", ContentValues().apply { put("memo", edit.after) },
                "lower(guid)=? AND lower(tx_guid)=? AND coalesce(memo,'') COLLATE BINARY=?", arrayOf(split, tx, edit.before))
            "account" -> {
                allowMove(db, edit)
                db.update("splits", ContentValues().apply { put("account_guid", GnuCashEditPlan.guid(edit.after)) },
                    "lower(guid)=? AND lower(tx_guid)=? AND lower(account_guid)=? AND reconcile_state='n'", arrayOf(split, tx, GnuCashEditPlan.guid(edit.before)))
            }
            "date" -> changeDate(db, tx, edit)
            "amount" -> changeAmount(db, tx, split, edit)
            "cleared" -> changeCleared(db, tx, split, edit)
            else -> error("Unsupported correction.")
        }
        require(count == 1) { "A reviewed posting has changed or is missing." }
    }

    private fun insertJournal(db: SQLiteDatabase, journal: JournalDraft) {
        val code = journal.currency.removePrefix("CURRENCY:")
        val commodity = scalar(db, "SELECT guid FROM commodities WHERE namespace IN ('ISO4217','CURRENCY') AND mnemonic=?", arrayOf(code))
        val units = scalar(db, "SELECT fraction FROM commodities WHERE guid=?", arrayOf(commodity)).toLong()
        val accountIds = journal.splits.associate { s ->
            val id = scalar(db, "SELECT guid FROM accounts WHERE lower(guid)=? AND commodity_guid=? AND placeholder=0", arrayOf(s.accountId, commodity))
            val scu = scalar(db, "SELECT commodity_scu FROM accounts WHERE guid=?", arrayOf(id)).toLong()
            GnuCashJournalPlan.requirePrecision(s.amount, scu)
            GnuCashJournalPlan.requirePrecision(s.amount, units)
            s.id to id
        }
        db.insertOrThrow("transactions", null, ContentValues().apply {
            put("guid", journal.id)
            put("currency_guid", commodity)
            put("num", "")
            put("post_date", GnuCashJournalPlan.postedDate(journal.date, "sqlite"))
            put("enter_date", GnuCashJournalPlan.enteredDate("sqlite"))
            put("description", journal.description)
        })
        // KvpValue GDATE is type 10. CT_GDATE stores a compact YYYYMMDD calendar date.
        require(scalar(db, "SELECT count(*) FROM slots WHERE lower(obj_guid)=?", arrayOf(journal.id)) == "0") { "New transaction identifier is already associated with metadata." }
        db.insertOrThrow("slots", null, ContentValues().apply {
            put("obj_guid", journal.id)
            put("name", "date-posted")
            put("slot_type", 10)
            put("gdate_val", journal.date.replace("-", ""))
        })
        journal.splits.forEach { row ->
            require(scalar(db, "SELECT count(*) FROM slots WHERE lower(obj_guid)=?", arrayOf(row.id)) == "0") { "New split identifier is already associated with metadata." }
            val (n, d) = GnuCashJournalPlan.numeric(row.amount)
            db.insertOrThrow("splits", null, ContentValues().apply {
                put("guid", row.id)
                put("tx_guid", journal.id)
                put("account_guid", accountIds.getValue(row.id))
                put("memo", row.memo)
                put("action", "")
                put("reconcile_state", "n")
                putNull("reconcile_date")
                put("value_num", n)
                put("value_denom", d)
                put("quantity_num", n)
                put("quantity_denom", d)
                putNull("lot_guid")
            })
        }
    }

    private fun createContact(db:SQLiteDatabase,table:String,edit:ContactCorrection){
        ordinaryTable(db,"commodities")
        val currency=currencyGuid(db,edit.currency)
        // Check GUIDs in every ordinary entity table, not just this business table.
        val tables=db.rawQuery("SELECT name FROM sqlite_master WHERE type='table'",null).use { c ->
            buildList { while(c.moveToNext())add(c.getString(0)) }
        }
        for(t in tables.filter{Regex("[a-zA-Z_][a-zA-Z0-9_]*").matches(it)}){
            val hasGuid=db.rawQuery("PRAGMA table_info($t)",null).use { c ->
                var found=false;while(c.moveToNext())if(c.getString(1)=="guid")found=true;found
            }
            if(hasGuid){ordinaryTable(db,t);require(scalar(db,"SELECT count(*) FROM $t WHERE lower(guid)=?",arrayOf(edit.id))=="0")}
        }
        ordinaryTable(db,"slots")
        require(scalar(db,"SELECT count(*) FROM slots WHERE lower(obj_guid)=?",arrayOf(edit.id))=="0")
        require(scalar(db,"SELECT count(*) FROM $table WHERE id COLLATE BINARY=?",arrayOf(edit.code))=="0")
        db.insertOrThrow(table,null,ContentValues().apply{
            put("guid",edit.id);put("id",edit.code);put("name",edit.after.name);put("notes",edit.after.notes)
            put("currency",currency);put("active",if(edit.after.active)1 else 0);put("tax_override",0)
            for(prefix in if(edit.kind=="customer")listOf("addr","shipaddr") else listOf("addr")){
                for(field in listOf("name","addr1","addr2","addr3","addr4","phone","fax","email"))put(prefix+"_"+field,"")
            }
            if(edit.kind=="customer"){
                put("discount_num",0L);put("discount_denom",1L);put("credit_num",0L);put("credit_denom",1L)
                put("tax_included",3);putNull("taxtable")
            }else{put("tax_inc","USEGLOBAL");putNull("tax_table")}
            putNull("terms")
        })
    }
    private fun changeContact(db:SQLiteDatabase,edit:ContactCorrection){
        val table=when(edit.kind){"customer"->"customers";"vendor"->"vendors";else->error("Unknown business object")}
        ordinaryTable(db,table)
        if(edit.before==null){createContact(db,table,edit);return}
        val count=db.update(table,ContentValues().apply { put("name",edit.after.name);put("notes",edit.after.notes);put("active",if(edit.after.active)1 else 0) },
            "lower(guid)=? AND name COLLATE BINARY=? AND coalesce(notes,'') COLLATE BINARY=? AND active=?",arrayOf(edit.id,edit.before.name,edit.before.notes,if(edit.before.active)"1" else "0"))
        require(count==1){"The selected business record changed."}
    }

    fun rewrite(working: File, edits: List<BookFieldEdit>, journals: List<JournalDraft> = emptyList(), accountChanges: List<AccountChange> = emptyList(), reconciliation: StatementReconciliation? = null, contact:ContactCorrection? = null, scheduled: List<ScheduledChange> = emptyList()) {
        require(GnuCashCopyFiles.format(working) == "sqlite")
        // The main database must be a complete, closed, rollback-journal snapshot.
        val header = ByteArray(20)
        require(working.inputStream().use { it.read(header) } == header.size && header[18] == 1.toByte() && header[19] == 1.toByte())
        SQLiteDatabase.openDatabase(working.path, null, SQLiteDatabase.OPEN_READWRITE or SQLiteDatabase.NO_LOCALIZED_COLLATORS).use { db ->
            require(scalar(db, "PRAGMA journal_mode").equals("delete", true))
            check(db)
            for (table in listOf("accounts", "transactions", "splits")) ordinaryTable(db, table)
            // Unknown database triggers could modify records outside the reviewed edit plan.
            require(scalar(db, "SELECT count(*) FROM sqlite_master WHERE type='trigger'") == "0") { "Books containing database triggers are not supported for editing." }
            db.beginTransaction()
            try {
                if(contact!=null)changeContact(db,contact)
                if(reconciliation!=null){ordinaryTable(db,"slots");GnuCashReconcileSql.apply(db,reconciliation)}
                if (accountChanges.isNotEmpty() || journals.isNotEmpty() || edits.any { it.kind in setOf("date", "amount", "cleared") }) {
                    ordinaryTable(db, "commodities")
                    ordinaryTable(db, "slots")
                }
                if (scheduled.isNotEmpty()) {
                    ordinaryTable(db, "schedxactions")
                    ordinaryTable(db, "recurrences")
                }
                scheduled.forEach { GnuCashScheduledEdits.applySql(db, it) }
                accountChanges.forEach { changeAccount(db, it) }
                edits.forEach { update(db, it) }
                if (journals.isNotEmpty()) {
                    ordinaryTable(db, "commodities")
                    ordinaryTable(db, "slots")
                    journals.forEach { insertJournal(db, it) }
                }
                check(db)
                db.setTransactionSuccessful()
            } finally { db.endTransaction() }
            check(db)
        }
        require(working.length() in 1..GnuCashCopyFiles.MAX_FILE)
        require(listOf("-wal", "-shm", "-journal").none { File(working.path + it).exists() }) { "SQLite copy is not self-contained." }
    }
}
