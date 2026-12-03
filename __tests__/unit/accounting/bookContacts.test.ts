import {decodeBook} from '../../../src/accounting/book';
import {applyContactCorrection,contactFields,decodeContacts,type ContactCorrection} from '../../../src/accounting/bookContacts';
import {previewBookChanges} from '../../../src/accounting/bookJournalPlan';
import {verifyEditedBook} from '../../../src/accounting/bookEditPlan';
const id=(n:number)=>n.toString(16).padStart(32,'0');
const customer={id:id(20),kind:'customer' as const,code:'C001',name:'Customer',notes:'Existing note',active:true};
const vendor={...customer,id:id(21),kind:'vendor' as const,code:'V001',name:'Supplier'};
const book=()=>decodeBook(JSON.stringify({format:'xml',rootId:id(1),templateRootId:'',accounts:[{id:id(1),name:'Root',type:'ROOT',parentId:'',commodity:''}],transactions:[],contacts:[customer,vendor]}));
const edit:ContactCorrection={id:customer.id,kind:'customer',before:contactFields(customer),after:{name:'Renamed customer',notes:'New note\nSecond line',active:false}};
test('changes only reviewed customer metadata, leaving vendor, identifiers and ledger intact',()=>{
  const original=book(),copy=previewBookChanges(original,{edits:[],journals:[],contact:edit});
  expect(copy.contacts).toEqual([{...customer,...edit.after},vendor]);
  expect(original.contacts).toEqual([customer,vendor]);
  expect(copy.transactions).toEqual(original.transactions);
  verifyEditedBook(copy,{...copy,contacts:[...copy.contacts!].reverse()});
  expect(()=>verifyEditedBook(copy,original)).toThrow();
});
test('rejects stale and invalid metadata and mixed changes',()=>{
  const original=book();
  for(const bad of [{...edit,kind:'vendor' as const},{...edit,before:{...edit.before,name:'Stale'}},{...edit,after:{...edit.after,name:'Bad\nName'}},{...edit,after:{...edit.after,notes:'bad\u0000'}},{...edit,after:edit.before}])
    expect(()=>applyContactCorrection(original,bad)).toThrow();
  expect(()=>previewBookChanges(original,{edits:[{kind:'description',transactionId:id(99),splitId:'',before:'x',after:'y'}],journals:[],contact:edit})).toThrow();
  expect(()=>decodeContacts([customer,customer])).toThrow();
});
