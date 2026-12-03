package ai.offgridmobile.atlasdevice

import android.content.Context
import android.database.Cursor
import android.database.sqlite.SQLiteDatabase
import android.net.Uri
import com.facebook.react.bridge.Promise
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FilterInputStream
import java.io.InputStream
import java.util.concurrent.atomic.AtomicBoolean
import java.util.zip.GZIPInputStream

internal class GnuCashRecords(val format: String) {
    val accounts = JSONArray()
    val transactions = JSONArray()
    val contacts = JSONArray()
    val scheduled = JSONArray()
    fun addScheduled(row: JSONObject) { require(scheduled.length() < 2000); charge(row); scheduled.put(row) }
    fun addContact(row:JSONObject){require(contacts.length()<10000);charge(row);contacts.put(row)}
    private var splits = 0
    private var chars = 0
    fun addAccount(a: JSONObject) {
        require(accounts.length() < 10000)
        charge(a)
        accounts.put(a)
    }
    fun addTransaction(t: JSONObject) {
        require(transactions.length() < 25000)
        splits += t.getJSONArray("splits").length()
        require(splits <= 100000)
        charge(t)
        transactions.put(t)
    }
    private fun charge(v: JSONObject) {
        chars += v.toString().length
        require(chars <= 8 * 1024 * 1024)
    }
    fun result(root: String, template: String = ""): JSONObject =
        JSONObject().put("format", format).put("rootId", root).put("templateRootId", template)
            .put("accounts", accounts).put("transactions", transactions).also { if(contacts.length()>0)it.put("contacts",contacts); if(scheduled.length()>0)it.put("scheduled",scheduled) }
}

/** Read-only import of a user-selected file; the original book is never opened for writing. */
internal object GnuCashImport {
    private val busy = AtomicBoolean(false)
    fun read(ctx: Context, uri: String, promise: Promise) {
        if (!busy.compareAndSet(false, true)) {
            promise.reject("GNUCASH_BUSY", "Another book import is running.")
            return
        }
        Thread {
            var file: File? = null
            try {
                val chosen = Uri.parse(uri)
                require(chosen.scheme == "content" || chosen.scheme == "file")
        ctx.cacheDir.listFiles()?.filter { it.name.startsWith("atlas-gnucash-") && listOf(".book", ".book-journal", ".book-wal", ".book-shm").any { suffix -> it.name.endsWith(suffix) } }?.forEach { it.delete() }
                val snapshot = File.createTempFile("atlas-gnucash-", ".book", ctx.cacheDir)
                file = snapshot
                val source = if (chosen.scheme == "file") File(requireNotNull(chosen.path)).inputStream()
                    else requireNotNull(ctx.contentResolver.openInputStream(chosen))
                source.use { Bounded(it, 32L * 1024 * 1024).use { input -> snapshot.outputStream().use { input.copyTo(it) } } }
                val book = readSnapshot(snapshot)
                val result = book.toString()
                require(result.length <= 8 * 1024 * 1024)
                promise.resolve(result)
            } catch (e: Exception) {
                // Do not echo source paths or private financial records in error messages.
                promise.reject("GNUCASH_IMPORT", "Import failed. Use a complete GnuCash XML or closed, non-WAL SQLite snapshot (32 MiB input, 64 MiB expanded XML, 8 MiB ledger limit).")
            } finally {
                file?.let { f -> listOf("", "-journal", "-wal", "-shm").forEach { File(f.path + it).delete() } }
                busy.set(false)
            }
        }.start()
    }
    /** Inspect a complete, private snapshot without opening it for writing. */
    internal fun readSnapshot(file: File): JSONObject {
        require(file.isFile && file.length() in 1..GnuCashCopyFiles.MAX_FILE)
        val book = when (GnuCashCopyFiles.format(file)) {
            "sqlite" -> sqlite(file)
            "gzip-xml" -> file.inputStream().use { raw -> GZIPInputStream(raw).use { GnuCashXml.read(Bounded(it, 64L * 1024 * 1024), "gzip-xml") } }
            else -> file.inputStream().use { GnuCashXml.read(it, "xml") }
        }
        require(book.toString().length <= 8 * 1024 * 1024)
        return book
    }
    private class Bounded(input: InputStream, private val limit: Long) : FilterInputStream(input) {
        private var count = 0L
        private fun add(n: Int) { if (n > 0) count += n; require(count <= limit) }
        override fun read(): Int = super.read().also { if (it >= 0) add(1) }
        override fun read(b: ByteArray, off: Int, len: Int): Int = super.read(b, off, len).also(::add)
        override fun skip(n: Long): Long {
            val k = super.skip(n)
            count += k
            require(count <= limit)
            return k
        }
    }
    private fun Cursor.text(i: Int): String = getString(i).orEmpty().also { require(it.length <= 16384) }
    private fun rows(db: SQLiteDatabase, sql: String, limit: Int, use: (Cursor) -> Unit) {
        db.rawQuery("$sql LIMIT ${limit + 1}", null).use { c ->
            var count = 0
            while (c.moveToNext()) { require(++count <= limit); use(c) }
        }
    }
    private fun readContacts(db:SQLiteDatabase,records:GnuCashRecords) {
        for((table,kind) in listOf("customers" to "customer","vendors" to "vendor")){
            val exists=db.rawQuery("SELECT type,sql FROM sqlite_master WHERE name=?",arrayOf(table)).use { c ->
                if(!c.moveToFirst())false else { require(c.getString(0)=="table"&&!c.getString(1).orEmpty().contains("VIRTUAL TABLE",true));true }
            }
            if(exists)rows(db,"SELECT o.guid,o.id,o.name,o.notes,o.active,c.namespace,c.mnemonic FROM $table o LEFT JOIN commodities c ON o.currency=c.guid",10000){ c ->
                records.addContact(GnuCashContacts.record(c.text(0),kind,c.text(1),c.text(2),c.text(3),c.text(4),GnuCashXml.commodity(c.text(5),c.text(6))))
            }
        }
    }
    /** Native scheduled templates (schedxactions + recurrences). Missing tables mean an older book with none. */
    private fun readScheduled(db: SQLiteDatabase, records: GnuCashRecords) {
        val exists = db.rawQuery("SELECT type FROM sqlite_master WHERE name='schedxactions'", null).use { c ->
            if (!c.moveToFirst()) false else { require(c.getString(0) == "table"); true }
        }
        if (!exists) return
        val recurrences = mutableMapOf<String, MutableList<Map<String, String>>>()
        rows(db, "SELECT obj_guid,recurrence_mult,recurrence_period_type,recurrence_period_start,recurrence_weekend_adjust FROM recurrences", 10000) { c ->
            recurrences.getOrPut(c.text(0)) { mutableListOf() }.add(mapOf(
                "mult" to c.text(1), "period_type" to c.text(2), "start" to c.text(3), "weekend_adj" to c.text(4)))
        }
        rows(db, "SELECT guid,name,enabled,start_date,end_date,last_occur,num_occur,rem_occur,auto_create,auto_notify,adv_creation,adv_notify,instance_count,template_act_guid FROM schedxactions", 2000) { c ->
            val guid = c.text(0)
            val found = requireNotNull(recurrences[guid]) { "Scheduled transaction has no recurrence." }
            require(found.size == 1) { "Scheduled transaction has several recurrences." }
            val row = mapOf(
                "guid" to guid, "name" to c.text(1), "enabled" to c.text(2), "start_date" to c.text(3), "end_date" to c.text(4),
                "last_occur" to c.text(5), "num_occur" to c.text(6), "rem_occur" to c.text(7), "auto_create" to c.text(8),
                "auto_notify" to c.text(9), "adv_creation" to c.text(10), "adv_notify" to c.text(11),
                "instance_count" to c.text(12), "template_act_guid" to c.text(13))
            records.addScheduled(GnuCashScheduled.fromSql(row, found.single()))
        }
    }
    private fun sqlite(file: File): JSONObject {
        // Reject WAL-mode files: the selected main file alone may lack committed changes.
        val header = ByteArray(20)
        require(file.inputStream().use { it.read(header) } == header.size && header[18] == 1.toByte() && header[19] == 1.toByte())
        return SQLiteDatabase.openDatabase(file.path, null, SQLiteDatabase.OPEN_READONLY or SQLiteDatabase.NO_LOCALIZED_COLLATORS).use { db ->
            val records = GnuCashRecords("sqlite")
            for (table in listOf("books", "commodities", "accounts", "transactions", "splits")) {
                db.rawQuery("SELECT type,sql FROM sqlite_master WHERE name=?", arrayOf(table)).use { c ->
                    require(c.moveToFirst() && c.getString(0) == "table" && !c.getString(1).orEmpty().contains("VIRTUAL TABLE", ignoreCase = true))
                }
            }
            var root = ""
            var template = ""
            rows(db, "SELECT root_account_guid,root_template_guid FROM books", 1) { c -> root = c.text(0); template = c.text(1) }
            require(root.isNotBlank())
            val commodities = mutableMapOf<String, String>()
            rows(db, "SELECT guid,namespace,mnemonic FROM commodities", 10000) { c -> commodities[c.text(0)] = GnuCashXml.commodity(c.text(1), c.text(2)) }
            rows(db, "SELECT guid,name,account_type,parent_guid,commodity_guid FROM accounts", 10000) { c ->
                records.addAccount(JSONObject().put("id", c.text(0)).put("name", c.text(1)).put("type", c.text(2))
                    .put("parentId", c.text(3)).put("commodity", commodities[c.text(4)].orEmpty()))
            }
            val transactions = linkedMapOf<String, JSONObject>()
            var charge = 0
            rows(db, "SELECT guid,post_date,description,currency_guid FROM transactions", 25000) { c ->
                val id = c.text(0)
                require(id !in transactions)
                val t = JSONObject().put("id", id).put("date", c.text(1)).put("description", c.text(2))
                    .put("currency", commodities[c.text(3)].orEmpty()).put("splits", JSONArray())
                charge += t.toString().length
                require(charge <= 8 * 1024 * 1024)
                transactions[id] = t
            }
            rows(db, "SELECT guid,tx_guid,account_guid,value_num,value_denom,quantity_num,quantity_denom,memo,reconcile_state,reconcile_date FROM splits", 100000) { c ->
                val tx = requireNotNull(transactions[c.text(1)])
                val s = JSONObject().put("id", c.text(0)).put("accountId", c.text(2))
                    .put("value", "${c.text(3)}/${c.text(4)}").put("quantity", "${c.text(5)}/${c.text(6)}")
                    .put("memo", c.text(7)).put("reconciled", c.text(8)).put("reconcileDate", c.text(9).takeUnless { it == "19700101000000" }.orEmpty())
                charge += s.toString().length
                require(charge <= 8 * 1024 * 1024)
                require(tx.getJSONArray("splits").length() < 10000)
                tx.getJSONArray("splits").put(s)
            }
            transactions.values.forEach(records::addTransaction)
            readContacts(db,records)
            readScheduled(db,records)
            records.result(root, template)
        }
    }
}
