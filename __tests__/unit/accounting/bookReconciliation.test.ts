import {decodeBook} from '../../../src/accounting/book';
import {applyReconciliation,evaluateReconciliation,reconciliationRows,statementAmount,type StatementReconciliation} from '../../../src/accounting/bookReconciliation';
import {previewBookChanges} from '../../../src/accounting/bookJournalPlan';
const gid=(n:number)=>n.toString(16).padStart(32,'0');
const bank=gid(2),expense=gid(3),other=gid(4),root=gid(1),currency='CURRENCY:USD';
function book(){
  const account=(id:string,type:string)=>({id,type,name:type,parentId:root,commodity:currency});
  const txn=(n:number,date:string,amount:string,state:string,reconcileDate='')=>({id:gid(n),date,currency,description:'Test',splits:[{id:gid(n+1),accountId:bank,value:amount,quantity:amount,memo:'',reconciled:state,reconcileDate},{id:gid(n+2),accountId:expense,value:amount.startsWith('-')?amount.slice(1):`-${amount}`,quantity:amount.startsWith('-')?amount.slice(1):`-${amount}`,memo:'',reconciled:'n'}]});
  return decodeBook(JSON.stringify({format:'xml',rootId:root,templateRootId:'',accounts:[{id:root,type:'ROOT',name:'Root',parentId:'',commodity:''},account(bank,'BANK'),account(expense,'EXPENSE'),account(other,'BANK')],transactions:[txn(10,'2026-10-01','10000/100','y','2026-10-31 11:00:00 +0000'),txn(20,'2026-11-01','-1250/100','c'),txn(30,'2026-11-02','250/100','n'),txn(40,'2026-12-01','100/1','n'),txn(50,'2026-11-03','-40/1','n')]}));
}
const plan:StatementReconciliation={accountId:bank,date:'2026-11-30',opening:'100/1',ending:'90/1',selected:[gid(21),gid(31)]};
test('matches signed opening and ending using exact quantities; leaves outstanding and later postings untouched',()=>{
  const src=book();expect(reconciliationRows(src,bank,plan.date).candidates.length).toBe(3);
  expect(evaluateReconciliation(src,plan).matched).toBe(true);
  const out=applyReconciliation(src,plan);
  expect(out.transactions[1].splits[0]).toMatchObject({reconciled:'y',reconcileDate:plan.date});
  expect(out.transactions[2].splits[0].reconciled).toBe('y');
  expect(out.transactions[0]).toEqual(src.transactions[0]);expect(out.transactions[3]).toEqual(src.transactions[3]);expect(out.transactions[4]).toEqual(src.transactions[4]);
  expect(src.transactions[1].splits[0].reconciled).toBe('c');
});
test('refuses stale, future, duplicate, mismatched and unknown selections',()=>{
  const b=book();
  for(const p of [{...plan,opening:'101/1'},{...plan,ending:'91/1'},{...plan,selected:[gid(21),gid(21)]},{...plan,selected:[gid(11)]},{...plan,selected:[gid(41)]},{...plan,selected:[gid(999)]},{...plan,date:'2026-10-30'}])expect(()=>applyReconciliation(b,p)).toThrow();
});
test('cannot combine reconciliation with uncommitted edits',()=>{
  expect(()=>previewBookChanges(book(),{edits:[{kind:'description',transactionId:gid(20),splitId:'',before:'Test',after:'Edited'}],journals:[],reconciliation:plan})).toThrow();
});
test('supports exact zero and negative statement balances without floating point',()=>{
  expect(statementAmount('-0.00')).toBe('0/1');expect(statementAmount('-125.34')).toBe('-12534/100');
  expect(()=>statementAmount('1.0000000001')).toThrow();
});
test('rejects unbalanced selected postings and frozen account history',()=>{
  const src=book();src.transactions[1].splits[1].value='1/1';
  expect(()=>applyReconciliation(src,plan)).toThrow();
  const frozen=book();frozen.transactions[0].splits[0].reconciled='f';expect(()=>applyReconciliation(frozen,plan)).toThrow();
});
