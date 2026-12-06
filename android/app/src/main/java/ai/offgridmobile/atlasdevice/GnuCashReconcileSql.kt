package ai.offgridmobile.atlasdevice

import android.content.ContentValues
import android.database.sqlite.SQLiteDatabase
import java.util.UUID

/** Preserve the complete slot tree, including unrelated account and transaction metadata. */
internal object GnuCashReconcileSql {
    private const val FRAME=9
    private const val INT64=1
    private fun row(db:SQLiteDatabase,sql:String,args:Array<String>):List<String>? =
        db.rawQuery(sql,args).use { c ->
            if(!c.moveToFirst())null else (0 until c.columnCount).map { c.getString(it).orEmpty() }.also { require(!c.moveToNext()) }
        }
    private fun count(db:SQLiteDatabase,sql:String,args:Array<String>):Long = requireNotNull(row(db,sql,args)).single().toLong()
    private fun slot(db:SQLiteDatabase,owner:String,name:String):List<String>? = row(db,
        "SELECT slot_type,guid_val,int64_val FROM slots WHERE lower(obj_guid)=? AND name=?",arrayOf(owner.lowercase(),name))
    private fun frame(db:SQLiteDatabase,account:String):String {
        val existing=slot(db,account,"reconcile-info")
        if(existing!=null){
            require(existing[0].toInt()==FRAME)
            val guid=GnuCashEditPlan.guid(existing[1])
            require(count(db,"SELECT count(*) FROM slots WHERE lower(guid_val)=?",arrayOf(guid))==1L)
            return guid
        }
        val guid=UUID.randomUUID().toString().replace("-","")
        require(count(db,"SELECT count(*) FROM slots WHERE lower(obj_guid)=? OR lower(guid_val)=?",arrayOf(guid,guid))==0L)
        db.insertOrThrow("slots",null,ContentValues().apply {
            put("obj_guid",account);put("name","reconcile-info");put("slot_type",FRAME);put("guid_val",guid)
        })
        return guid
    }
    private fun accountMetadata(db:SQLiteDatabase,account:String,date:String) {
        require(count(db,"SELECT count(*) FROM slots WHERE lower(obj_guid)=? AND name LIKE 'reconcile-info/%'",arrayOf(account.lowercase()))==0L) { "Legacy reconciliation slot layout is unsupported." }
        val owner=frame(db,account)
        require(slot(db,owner,"reconcile-info/postpone")==null && count(db,"SELECT count(*) FROM slots WHERE lower(obj_guid)=? AND name LIKE 'reconcile-info/postpone/%'",arrayOf(owner))==0L) { "Complete the postponed reconciliation in GnuCash first." }
        slot(db,owner,"reconcile-info/include-children")?.let { require(it[0].toInt()==INT64 && it[2].toLong()==0L) { "Subaccount reconciliation is unsupported." } }
        val name="reconcile-info/last-date"
        val epoch=GnuCashReconcilePlan.epoch(date)
        val prior=slot(db,owner,name)
        if(prior==null)db.insertOrThrow("slots",null,ContentValues().apply {
            put("obj_guid",owner);put("name",name);put("slot_type",INT64);put("int64_val",epoch)
        })else{
            require(prior[0].toInt()==INT64 && GnuCashReconcilePlan.epochDate(prior[2].toLong())<=date)
            require(db.update("slots",ContentValues().apply { put("int64_val",epoch) },"lower(obj_guid)=? AND name=? AND slot_type=1",arrayOf(owner,name))==1)
        }
        require(slot(db,owner,name)?.get(2)?.toLong()==epoch)
    }
    fun apply(db:SQLiteDatabase,plan:StatementReconciliation) {
        val account=requireNotNull(row(db,"SELECT guid,placeholder FROM accounts WHERE lower(guid)=?",arrayOf(plan.accountId)))
        require(account[1]=="0")
        accountMetadata(db,account[0],plan.date)
        val date=GnuCashJournalPlan.postedDate(plan.date,"sqlite")
        for(id in plan.selected){
            require(db.update("splits",ContentValues().apply { put("reconcile_state","y");put("reconcile_date",date) },
                "lower(guid)=? AND lower(account_guid)=? AND reconcile_state IN ('n','c')",arrayOf(id,plan.accountId))==1)
        }
    }
}
