import {bookDate, type BookAccount, type BookSplit, type BookTransaction, type LedgerBook} from './book';
import {add, isZero, negate, rational, zero, type Rational} from './rational';

export interface StatementReconciliation {
  accountId: string;
  date: string;
  opening: string;
  ending: string;
  selected: string[];
}
export interface ReconciliationRow {transaction: BookTransaction; split: BookSplit}
export const MAX_RECONCILE_SPLITS = 5000;
export function reconciliationAccounts(book: LedgerBook): BookAccount[] {
  return book.accounts.filter(a => ['BANK','CASH','CREDIT','ASSET','LIABILITY'].includes(a.type) && /^CURRENCY:[A-Z]{3}$/.test(a.commodity));
}
function assert(ok: unknown, message: string): asserts ok { if (!ok) throw new Error(message); }
export function statementAmount(value: string): string {
  const text = value.trim();
  if (/^[+-]?0+(?:\.0{1,9})?$/.test(text)) return '0/1';
  const m=/^([+-]?)(\d{1,19})(?:\.(\d{1,9}))?$/.exec(text);
  assert(m,'Enter a signed decimal amount with at most nine decimal places.');
  const f=m[3]??'', n=BigInt(m[2]+f)*(m[1]==='-'?BigInt(-1):BigInt(1));
  const max=BigInt('9223372036854775807');
  assert(n>=-max-BigInt(1)&&n<=max,'Statement amount is outside the supported range.');
  return `${n}/${BigInt(10)**BigInt(f.length)}`;
}
function statementDate(date: string) {
  assert(/^\d{4}-\d{2}-\d{2}$/.test(date) && Number(date.slice(0,4))>=1900 && bookDate(date)===date,'Enter a valid statement date.');
}
function equal(a: Rational,b: Rational): boolean { return isZero(add(a,negate(b))); }
function verifyTransaction(tx: BookTransaction) {
  assert(tx.splits.length>=2 && isZero(tx.splits.reduce((sum,s)=>add(sum,rational(s.value)),zero())), 'The selected transaction is incomplete or unbalanced.');
}
export function reconciliationRows(book: LedgerBook, accountId: string, date: string) {
  statementDate(date);
  const account = reconciliationAccounts(book).find(a=>a.id===accountId);
  assert(account,'Select an ordinary currency account.');
  const candidates: ReconciliationRow[] = [];
  let opening=zero();
  for(const transaction of book.transactions){
    for(const split of transaction.splits){
      if(split.accountId!==accountId)continue;
      const quantity=rational(split.quantity);
      if(split.reconciled==='v'&&isZero(quantity))continue;
      if(split.reconciled==='y'){
        assert(transaction.date<=date&&(!split.reconcileDate||split.reconcileDate<=date),'The account contains a later reconciliation. Use a later statement date.');
        opening=add(opening,quantity);
      }else{
        assert(['n','c'].includes(split.reconciled),'This account has frozen, voided or unknown postings. Review them in GnuCash first.');
        if(transaction.date<=date)candidates.push({transaction,split});
      }
    }
  }
  candidates.sort((a,b)=>a.transaction.date.localeCompare(b.transaction.date)||a.split.id.localeCompare(b.split.id));
  return {account,opening,candidates};
}
export function evaluateReconciliation(book:LedgerBook, plan:StatementReconciliation) {
  const {opening,candidates}=reconciliationRows(book,plan.accountId,plan.date);
  const selected=new Set(plan.selected);
  assert(plan.selected.length===selected.size&&selected.size<=MAX_RECONCILE_SPLITS,'Duplicate selection or statement exceeds the supported posting count.');
  const matching=candidates.filter(row=>selected.has(row.split.id));
  assert(matching.length===selected.size,'A selected posting is missing, already reconciled or after the statement date.');
  matching.forEach(row=>verifyTransaction(row.transaction));
  const activity=matching.reduce((sum,row)=>add(sum,rational(row.split.quantity)),zero());
  const ending=add(opening,activity);
  const openingMatches=equal(opening,rational(plan.opening));
  const difference=add(ending,negate(rational(plan.ending)));
  return {opening,activity,ending,openingMatches,difference,matched:openingMatches&&isZero(difference),selected};
}
export function applyReconciliation(book:LedgerBook,plan:StatementReconciliation):LedgerBook {
  const result=evaluateReconciliation(book,plan);
  assert(result.matched,'Statement opening and ending balances must both agree exactly.');
  return {...book,transactions:book.transactions.map(t=>{
    if(!t.splits.some(s=>result.selected.has(s.id)))return t;
    return {...t,splits:t.splits.map(s=>result.selected.has(s.id)?{...s,reconciled:'y',reconcileDate:plan.date}:s)};
  })};
}
