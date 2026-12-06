import { decodeBook } from '../../../src/accounting/book';
import { applyAccountChanges, type AccountChange } from '../../../src/accounting/bookAccountPlan';
import { applyBookEdits, verifyEditedBook, type BookEdit } from '../../../src/accounting/bookEditPlan';
import { previewBookChanges } from '../../../src/accounting/bookJournalPlan';
const gid=(n:number)=>n.toString(16).padStart(32,'0');
const root=gid(1),bank=gid(2),expense=gid(3),old=gid(4),tx=gid(10),debit=gid(11),credit=gid(12),currency='CURRENCY:USD';
const acc=(id:string,name:string,type:string,commodity=currency,parentId=root)=>({id,name,type,commodity,parentId});
function fixture(reconciled='n'){
  return decodeBook(JSON.stringify({format:'xml',rootId:root,templateRootId:'',accounts:[acc(root,'Root','ROOT','',''),acc(bank,'Checking','BANK'),acc(expense,'Expenses','EXPENSE'),acc(old,'Utilities','EXPENSE')],transactions:[{id:tx,date:'2026-12-02',description:'Water bill',currency,splits:[{id:debit,accountId:expense,value:'1250/100',quantity:'25/2',memo:'Water',reconciled:'n'},{id:credit,accountId:bank,value:'-25/2',quantity:'-1250/100',memo:'Bank',reconciled}]}]}));
}
const create:Extract<AccountChange,{kind:'create'}>={kind:'create',id:gid(100),name:'Office expenses',parentId:expense,type:'EXPENSE',commodity:currency};
const child:AccountChange={...create,id:gid(101),name:'Office supplies',parentId:create.id};
const rename:AccountChange={kind:'rename',id:old,name:'Utilities revised',before:'Utilities'};
const money:BookEdit[]=[{kind:'date',transactionId:tx,splitId:'',before:'2026-12-02',after:'2026-12-03'},{kind:'amount',transactionId:tx,splitId:debit,before:'1250/100',after:'2000/100'},{kind:'amount',transactionId:tx,splitId:credit,before:'-25/2',after:'-20/1'}];
const clear:BookEdit={kind:'cleared',transactionId:tx,splitId:credit,before:'n',after:'c'};
test('creates nested accounts and renames existing GUIDs without mutating the source',()=>{
  const book=fixture();const revised=applyAccountChanges(book,[create,child,rename]);
  expect(revised.accounts.find(a=>a.id===child.id)?.parentId).toBe(create.id);
  expect(revised.accounts.find(a=>a.id===old)?.name).toBe('Utilities revised');
  expect(book.accounts.length).toBe(4);expect(revised.transactions).toEqual(book.transactions);
});
test('new account is available immediately to a reviewed journal or reclassification',()=>{
  const book=fixture();const entry={id:gid(200),date:'2026-12-04',description:'Office supplies',currency,splits:[{id:gid(201),accountId:child.id,amount:'25/1',memo:''},{id:gid(202),accountId:bank,amount:'-25/1',memo:''}]};
  const revised=previewBookChanges(book,{accounts:[create,child],edits:[{kind:'account',transactionId:tx,splitId:debit,before:expense,after:child.id}],journals:[entry]});
  expect(revised.transactions[0].splits[0].accountId).toBe(child.id);expect(revised.transactions[1].splits[0].accountId).toBe(child.id);
  expect(()=>previewBookChanges(book,{accounts:[child],edits:[],journals:[entry]})).toThrow();
});
test('account plans reject collisions, incompatible parents, missing currencies, names and stale renames',()=>{
  const book=fixture();for(const bad of [{...create,id:tx},{...create,name:'Bad:Name'},{...create,name:'Orphan-USD'},{...create,commodity:'CURRENCY:EUR'},{...create,parentId:bank},{...create,name:'utilities',parentId:root},{...create,type:'STOCK'},{...rename,before:'wrong'}])expect(()=>applyAccountChanges(book,[bad])).toThrow();
  expect(()=>applyAccountChanges(book,[create,create])).toThrow();expect(()=>applyAccountChanges(book,[child,create])).toThrow();
});
test('reviews existing amount changes as a balanced group and preserves split identifiers',()=>{
  const book=fixture();const revised=applyBookEdits(book,money);const t=revised.transactions[0];
  expect(t.date).toBe('2026-12-03');expect(t.splits[0]).toEqual({...book.transactions[0].splits[0],value:'2000/100',quantity:'2000/100'});expect(t.splits[1].value).toBe('-20/1');expect(book.transactions[0].date).toBe('2026-12-02');
  verifyEditedBook(revised,{...revised,accounts:[...revised.accounts].reverse()});
});
test('refuses unbalanced, reconciled, stale, invalid date or unchanged amount edits',()=>{
  const book=fixture();expect(()=>applyBookEdits(book,[money[1]])).toThrow();expect(()=>applyBookEdits(fixture('y'),money)).toThrow();expect(()=>applyBookEdits(fixture('c'),money)).toThrow();expect(()=>applyBookEdits(book,[{...money[0],after:'2026-02-30'}])).toThrow();expect(()=>applyBookEdits(book,[{...money[0],before:'2026-12-01'}])).toThrow();expect(()=>applyBookEdits(book,[{...money[1],after:'25/2'}])).toThrow();
});
test('cleared status can toggle but cannot mark a split reconciled or change reconciled history',()=>{
  const book=fixture();const cleared=applyBookEdits(book,[clear]);expect(cleared.transactions[0].splits[1].reconciled).toBe('c');expect(applyBookEdits(cleared,[{...clear,before:'c',after:'n'}])).toEqual(book);
  expect(()=>applyBookEdits(book,[{...clear,after:'y'}])).toThrow();expect(()=>applyBookEdits(fixture('y'),[{...clear,before:'y',after:'n'}])).toThrow();expect(()=>applyBookEdits(book,[{...clear,splitId:debit}])).toThrow();expect(()=>applyBookEdits(book,[...money,clear])).toThrow();
});
