package ai.offgridmobile.atlasdevice

import android.net.Uri
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import org.json.JSONObject
import java.io.File
import java.util.UUID
import java.util.concurrent.Executors

/** Original URI is consumed once, read-only. Never retain its URI or request write access. */
class GnuCashCopyEditModule(private val ctx: ReactApplicationContext) : ReactContextBaseJavaModule(ctx) {
    override fun getName() = "AtlasGnuCashCopyEdit"
    private val worker = Executors.newSingleThreadExecutor()
    private val root = File(ctx.cacheDir, "atlas-book-edit-sessions")
    private data class Session(val folder: File, val snapshot: File, val rootId: String)
    private val sessions = mutableMapOf<String, Session>()

    private fun submit(promise: Promise, code: String, message: String, task: () -> Any?) {
        try {
            worker.execute {
                try { promise.resolve(task()) }
                catch (_: Exception) { promise.reject(code, message) }
            }
        } catch (_: Exception) { promise.reject(code, message) }
    }

    private fun session(id: String): Session = requireNotNull(sessions[id]) { "Editing session expired." }
    private fun removeWorking(s: Session) {
        // Never delete the immutable input snapshot. A previous result must be discarded before another edit.
        s.folder.listFiles()?.filter { it != s.snapshot }?.forEach { f -> require(f.deleteRecursively()) }
    }

    @ReactMethod
    fun prepare(uri: String, expectedRootId: String, promise: Promise) = submit(promise, "GNUCASH_EDIT_PREPARE", "Could not prepare the selected company book. Select its complete, closed GnuCash XML, gzip XML or non-WAL SQLite file (32 MiB input limit).") {
        require(sessions.size < 4)
        val id = UUID.randomUUID().toString()
        require(root.isDirectory || root.mkdirs())
        // Clean only abandoned session directories, not active sessions or user-selected files.
        val active = sessions.values.map { it.folder.name }.toSet()
        root.listFiles()?.filter { it.isDirectory && it.name !in active && System.currentTimeMillis() - it.lastModified() > 24L * 60 * 60 * 1000 }?.forEach { it.deleteRecursively() }
        val folder = File(root, id)
        require(folder.mkdir())
        val snapshot = File(folder, "original.book")
        try {
            val chosen = Uri.parse(uri)
            val source = when (chosen.scheme) {
                "file" -> File(requireNotNull(chosen.path)).inputStream()
                "content" -> requireNotNull(ctx.contentResolver.openInputStream(chosen))
                else -> error("Unsupported URI.")
            }
            source.use { GnuCashCopyFiles.copyNew(it, snapshot) }
            val raw = GnuCashImport.readSnapshot(snapshot)
            val ledger = GnuCashEditProjection.read(raw)
            require(ledger.rootId == GnuCashEditPlan.guid(expectedRootId))
            sessions[id] = Session(folder, snapshot, ledger.rootId)
            JSONObject().put("id", id).put("raw", raw.toString()).toString()
        } catch (e: Throwable) { folder.deleteRecursively(); throw e }
    }

    @ReactMethod
    fun apply(id: String, planJson: String, promise: Promise) = submit(promise, "GNUCASH_EDIT_APPLY", "No copy was saved. The book or proposed changes failed validation, or the selected format has unsupported metadata or exceeds the editing limits.") {
        val s = session(id)
        val source=GnuCashImport.readSnapshot(s.snapshot)
        val original = GnuCashEditProjection.read(source)
        require(original.rootId == s.rootId)
        val plan = GnuCashEditProjection.plan(planJson)
        val contact=GnuCashContacts.correction(planJson)
        val expected = if(contact==null)GnuCashJournalPlan.expected(original, plan) else original
        if(contact!=null&&contact.before==null){
            require(original.accounts.values.any{it.commodity==contact.currency})
            require(contact.id !in original.accounts&&contact.id !in original.transactions&&original.transactions.values.none{contact.id in it.splits})
        }
        val expectedContacts=GnuCashContacts.expected(GnuCashContacts.read(source),contact)
        removeWorking(s)
        val output = File(s.folder, "Atlas-GnuCash-edited-${UUID.randomUUID()}.gnucash")
        try {
            // Make a second complete copy BEFORE opening anything for writing.
            GnuCashCopyFiles.copyNew(s.snapshot, output)
            if (original.format == "sqlite") GnuCashSQLiteEdits.rewrite(output, plan.edits, plan.journals, plan.accounts, plan.reconciliation, contact, plan.scheduled)
            else GnuCashCopyFiles.rewriteXml(output, plan.edits, plan.journals, plan.accounts, plan.reconciliation, contact, plan.scheduled)
            val raw = GnuCashImport.readSnapshot(output)
            require(GnuCashEditProjection.read(raw) == expected && GnuCashContacts.read(raw)==expectedContacts) { "Unexpected ledger or business record changes." }
            JSONObject().put("uri", Uri.fromFile(output).toString()).put("name", output.name).put("raw", raw.toString()).toString()
        } catch (e: Throwable) { removeWorking(s); throw e }
    }

    @ReactMethod
    fun allocateJournalIds(count: Int, promise: Promise) = submit(promise, "GNUCASH_GUID", "Could not allocate journal identifiers.") {
        require(count in 1..101)
        org.json.JSONArray((1..count).map { UUID.randomUUID().toString().replace("-", "") }).toString()
    }

    @ReactMethod
    fun clearOutput(id: String, promise: Promise) = submit(promise, "GNUCASH_EDIT_CLEANUP", "Could not remove the temporary working copy.") {
        removeWorking(session(id)); true
    }

    @ReactMethod
    fun discard(id: String, promise: Promise) = submit(promise, "GNUCASH_EDIT_CLEANUP", "Could not remove the editing session.") {
        sessions[id]?.let { require(it.folder.deleteRecursively()); sessions.remove(id) }; true
    }

    override fun invalidate() {
        try { worker.execute { sessions.values.forEach { it.folder.deleteRecursively() }; sessions.clear() } }
        finally { worker.shutdown(); super.invalidate() }
    }
}
