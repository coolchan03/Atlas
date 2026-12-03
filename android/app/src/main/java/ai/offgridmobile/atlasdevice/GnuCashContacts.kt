package ai.offgridmobile.atlasdevice

import org.json.JSONObject

internal data class ContactFields(val name:String,val notes:String,val active:Boolean)
internal data class BookContact(val id:String,val kind:String,val code:String,val fields:ContactFields,val currency:String="")
internal data class ContactCorrection(val id:String,val kind:String,val before:ContactFields?,val after:ContactFields,val code:String="",val currency:String="")

/** Independently validate business metadata without changing owner GUIDs or accounting links. */
internal object GnuCashContacts {
    fun record(id:String,kind:String,code:String,name:String,notes:String,active:String,currency:String=""):JSONObject {
        require(kind in setOf("customer","vendor") && active in setOf("0","1"))
        require(code.length<=2048 && name.length<=2048 && notes.length<=16384)
        return JSONObject().put("id",GnuCashEditPlan.guid(id)).put("kind",kind).put("code",code)
            .put("name",name).put("notes",notes).put("active",active=="1").put("currency",currency)
    }
    private fun fields(row:JSONObject):ContactFields {
        require(row.get("active") is Boolean)
        return ContactFields(row.getString("name"),row.getString("notes"),row.getBoolean("active"))
    }
    fun read(raw:JSONObject):Map<String,BookContact> {
        val rows=raw.optJSONArray("contacts")?:return emptyMap()
        require(rows.length()<=10000)
        val result=linkedMapOf<String,BookContact>()
        for(i in 0 until rows.length()){
            val row=rows.getJSONObject(i)
            val id=GnuCashEditPlan.guid(row.getString("id"))
            val kind=row.getString("kind")
            require(kind in setOf("customer","vendor") && id !in result)
            result[id]=BookContact(id,kind,row.getString("code"),fields(row),row.optString("currency"))
        }
        return result
    }
    private fun text(value:String,notes:Boolean):Boolean {
        if(value.length>2048||value!=value.trim())return false
        if(!notes&&value.isBlank())return false
        var i=0
        while(i<value.length){
            val c=value[i++]
            if(c.isHighSurrogate()){if(i>=value.length||!value[i++].isLowSurrogate())return false}
            else if(c.isLowSurrogate()||c=='\ufffe'||c=='\uffff'||(c.code<32&&!(notes&&(c=='\n'||c=='\t'))))return false
        }
        return true
    }
    fun correction(json:String):ContactCorrection? {
        if(!json.trimStart().startsWith("{"))return null
        val plan=JSONObject(json)
        if(!plan.has("contact"))return null
        require(plan.getJSONArray("edits").length()==0&&plan.getJSONArray("journals").length()==0&&(plan.optJSONArray("accounts")?.length()?:0)==0&&!plan.has("reconciliation"))
        val row=plan.getJSONObject("contact")
        val create=row.optBoolean("create",false)
        val edit=ContactCorrection(GnuCashEditPlan.guid(row.getString("id")),row.getString("kind"),if(create)null else fields(row.getJSONObject("before")),fields(row.getJSONObject("after")),if(create)row.getString("code") else "",if(create)row.getString("currency") else "")
        require(edit.kind in setOf("customer","vendor")&&text(edit.after.name,false)&&text(edit.after.notes,true)&&edit.before!=edit.after)
        if(create)require(!row.has("before")&&text(edit.code,false)&&Regex("CURRENCY:[A-Z]{3}").matches(edit.currency))
        return edit
    }
    fun expected(contacts:Map<String,BookContact>,edit:ContactCorrection?):Map<String,BookContact>{
        if(edit==null)return contacts
        if(edit.before==null){
            require(contacts.size<10000&&edit.id !in contacts&&contacts.values.none{it.kind==edit.kind&&it.code==edit.code})
            return contacts+(edit.id to BookContact(edit.id,edit.kind,edit.code,edit.after,edit.currency))
        }
        val before=requireNotNull(contacts[edit.id])
        require(before.kind==edit.kind&&before.fields==edit.before)
        return contacts+(edit.id to before.copy(fields=edit.after))
    }
}
