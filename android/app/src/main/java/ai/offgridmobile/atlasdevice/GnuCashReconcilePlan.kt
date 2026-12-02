package ai.offgridmobile.atlasdevice

import java.math.BigInteger
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone

internal data class StatementReconciliation(val accountId:String,val date:String,val opening:String,val ending:String,val selected:List<String>)

internal object GnuCashReconcilePlan {
    private val allowed = setOf("BANK","CASH","CREDIT","ASSET","LIABILITY")
    private val utc = TimeZone.getTimeZone("UTC")
    private fun format(pattern:String) = SimpleDateFormat(pattern,Locale.ROOT).apply { timeZone=utc; isLenient=false }
    fun epoch(date:String):Long = requireNotNull(format("yyyy-MM-dd HH:mm:ss").parse(GnuCashJournalPlan.date(date)+" 11:00:00")).time/1000L
    fun epochDate(seconds:Long):String {
        require(seconds in -2208988800L..253402300799L) { "Invalid previous reconciliation date." }
        return format("yyyy-MM-dd").format(Date(seconds*1000L))
    }
    private fun amount(text:String):GnuCashEditPlan.Fraction {
        val m=requireNotNull(Regex("(-?\\d{1,19})/(\\d{1,10})").matchEntire(text))
        val n=m.groupValues[1].toLong()
        val d=m.groupValues[2].toLong()
        require(d in 1..1000000000L && text=="$n/$d")
        return GnuCashEditPlan.Fraction.parse(text)
    }
    fun expected(ledger:EditLedger,plan:StatementReconciliation):EditLedger {
        GnuCashJournalPlan.date(plan.date)
        val account=requireNotNull(ledger.accounts[plan.accountId])
        require(account.type in allowed && Regex("CURRENCY:[A-Z]{3}").matches(account.commodity) && GnuCashEditPlan.posted(account.id,ledger))
        val selected=plan.selected.toSet()
        require(selected.size==plan.selected.size && selected.size<=5000 && selected.all { it==GnuCashEditPlan.guid(it) })
        val found=hashSetOf<String>()
        var opening=GnuCashEditPlan.Fraction(BigInteger.ZERO,BigInteger.ONE)
        var activity=opening
        val transactions=ledger.transactions.mapValues { (_,tx) ->
            val splits=tx.splits.mapValues split@{ (_,s) ->
                if(s.accountId!=account.id)return@split s
                val quantity=GnuCashEditPlan.Fraction.parse(s.quantity)
                val posted=GnuCashEditPlan.calendarDate(tx.date)
                if(s.reconciled=="v" && quantity.n.signum()==0)return@split s
                if(s.reconciled=="y"){
                    require(posted<=plan.date && (s.reconcileDate.isEmpty() || GnuCashEditPlan.calendarDate(s.reconcileDate)<=plan.date)) { "Later reconciliation already exists." }
                    opening=opening.plus(quantity)
                    return@split s
                }
                require(s.reconciled in setOf("n","c")) { "Frozen, voided or unknown account postings." }
                if(s.id !in selected)return@split s
                require(posted<=plan.date && found.add(s.id)) { "Invalid selected statement posting." }
                GnuCashEditPlan.checkTransaction(tx,ledger)
                activity=activity.plus(quantity)
                s.copy(reconciled="y",reconcileDate=GnuCashJournalPlan.postedDate(plan.date,ledger.format))
            }
            tx.copy(splits=splits)
        }
        require(found==selected && opening==amount(plan.opening) && opening.plus(activity)==amount(plan.ending)) { "Statement balances do not agree exactly." }
        return ledger.copy(transactions=transactions)
    }
}
