import {decodeBook} from '../../../src/accounting/book';
import {createBookAIContext,parseBookAIProposal} from '../../../src/accounting/bookAIProposal';
const gid=(n:number)=>n.toString(16).padStart(32,'0'),root=gid(1),bank=gid(2),expense=gid(3),other=gid(4),tx=gid(5),currency='CURRENCY:USD';
function fixture(){
  const account=(id:string,name:string,type:string)=>({id,name,type,parentId:root,commodity:currency});
  return decodeBook(JSON.stringify({format:'xml',rootId:root,templateRootId:'',accounts:[{id:root,name:'Root',type:'ROOT',parentId:'',commodity:''},account(bank,'Checking','BANK'),account(expense,'Expense','EXPENSE'),account(other,'Utilities','EXPENSE')],transactions:[{id:tx,date:'2026-11-01',description:'Water',currency,splits:[{id:gid(6),accountId:expense,value:'50/1',quantity:'50/1',memo:'',reconciled:'n'},{id:gid(7),accountId:bank,value:'-50/1',quantity:'-50/1',memo:'',reconciled:'y'}]}]}));
}
test('maps reviewed aliases to actual GUIDs and derives the before values from the selected record',()=>{
  const book=fixture(),ctx=createBookAIContext(book,{transactionId:tx,query:'',budget:5000}),alias=ctx.accounts.find(a=>a.account.id===other)!.alias;
  const proposal=parseBookAIProposal(JSON.stringify({kind:'corrections',reason:'Water utility',changes:[{field:'account',split:'S1',value:alias}]}),ctx);
  expect(proposal).toMatchObject({kind:'corrections',edits:[{kind:'account',transactionId:tx,splitId:gid(6),before:expense,after:other}]});
  expect(book.transactions[0].splits[0].accountId).toBe(expense);
});
test('rejects nonexistent aliases, reconciled moves, unsupported actions and extra fields',()=>{
  const ctx=createBookAIContext(fixture(),{transactionId:tx,query:'',budget:5000});
  const alias=ctx.accounts.find(a=>a.account.id===other)!.alias;
  for(const change of [{field:'account',split:'S9',value:alias},{field:'account',split:'S2',value:alias},{field:'account',split:'S1',value:'A999'},{field:'amount',split:'S1',value:'1.00'},{field:'memo',split:'S1',value:'test',execute:true}]){
    expect(()=>parseBookAIProposal(JSON.stringify({kind:'corrections',reason:'Review',changes:[change]}),ctx)).toThrow();
  }
});
test('validates new journal drafts through the ordinary exact-balance gate without changing the book',()=>{
  const book=fixture(),ctx=createBookAIContext(book,{transactionId:'',query:'',budget:5000}),alias=(id:string)=>ctx.accounts.find(a=>a.account.id===id)!.alias;
  const draft={kind:'journal',reason:'Explicit water bill',date:'2026-11-02',description:'Water',currency,splits:[{account:alias(expense),amount:'15.00',memo:''},{account:alias(bank),amount:'-15.00',memo:''}]};
  expect(parseBookAIProposal(JSON.stringify(draft),ctx)).toMatchObject({kind:'journal',input:{date:draft.date,splits:[{accountId:expense,amount:'15.00'},{accountId:bank,amount:'-15.00'}]}});
  expect(()=>parseBookAIProposal(JSON.stringify({...draft,splits:[draft.splits[0],{...draft.splits[1],amount:'-14.99'}]}),ctx)).toThrow();
  expect(book.transactions).toHaveLength(1);
});
test('supports a refusal to invent missing accounting information',()=>{
  const ctx=createBookAIContext(fixture(),{transactionId:'',query:'',budget:5000});
  expect(parseBookAIProposal('{"kind":"none","reason":"Please supply the amount."}',ctx)).toEqual({kind:'none',reason:'Please supply the amount.'});
});
