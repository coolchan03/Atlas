import {hasInvalidLedgerText} from '../utils/safeText';

export interface BookContact {id:string;kind:'customer'|'vendor';code:string;name:string;notes:string;active:boolean;currency?:string}
export interface ContactCreation {create:true;id:string;kind:BookContact['kind'];code:string;currency:string;after:ContactCorrection['after']}
export type ContactChange=ContactCorrection|ContactCreation;
export interface ContactCorrection {id:string;kind:BookContact['kind'];before:Pick<BookContact,'name'|'notes'|'active'>;after:Pick<BookContact,'name'|'notes'|'active'>}
function assert(ok:unknown,message:string):asserts ok {if(!ok)throw new Error(message);}
function validText(value:unknown,max:number,required=false):value is string {
  return typeof value==='string'&&value.length<=max&&(!required||!!value.trim());
}
export function decodeContacts(raw:unknown):BookContact[]|undefined {
  if(raw===undefined)return undefined;
  assert(Array.isArray(raw)&&raw.length<=10000,'Unsupported customer/vendor record list.');
  const ids=new Set<string>();
  return raw.map(row=>{
    assert(row&&typeof row==='object'&&typeof row.id==='string'&&/^[a-f0-9]{32}$/i.test(row.id),'Invalid business object identifier.');
    const id=row.id.toLowerCase();
    assert(!ids.has(id),'Duplicate business object identifier.');
    ids.add(id);
    assert(['customer','vendor'].includes(row.kind)&&validText(row.code,2048)&&validText(row.name,2048)&&validText(row.notes,16384)&&typeof row.active==='boolean','Invalid customer/vendor data.');
    assert(row.currency===undefined||validText(row.currency,256),'Invalid contact currency.');
    return {id,kind:row.kind,code:row.code,name:row.name,notes:row.notes,active:row.active,...(row.currency!==undefined?{currency:row.currency}:{})};
  });
}
export function contactFields(row:BookContact){return {name:row.name,notes:row.notes,active:row.active};}
function same(a:ContactCorrection['before'],b:ContactCorrection['before']):boolean{return a.name===b.name&&a.notes===b.notes&&a.active===b.active;}
function validateFields(next:ContactCorrection['after']):void{
  assert(validText(next.name,2048,true)&&next.name===next.name.trim()&&!hasInvalidLedgerText(next.name),'Enter a nonempty single-line name.');
  assert(validText(next.notes,2048)&&next.notes===next.notes.trim()&&!hasInvalidLedgerText(next.notes.replace(/[\n\t]/g,' ')),'Enter valid notes, at most 2,048 characters.');
  assert(typeof next.active==='boolean','Invalid active status.');
}
export function applyContactCorrection<T extends {contacts?: BookContact[]; accounts: Array<{id:string; commodity?: string}>; transactions: Array<{id:string; splits:Array<{id:string}>}>}>(book:T,edit:ContactChange):T{
  const contacts=book.contacts??[];
  const next=edit.after;
  validateFields(next);
  if('create' in edit){
    assert(edit.create===true&&['customer','vendor'].includes(edit.kind)&&/^[a-f0-9]{32}$/.test(edit.id),'Invalid new business record.');
    assert(validText(edit.code,2048,true)&&edit.code===edit.code.trim()&&!hasInvalidLedgerText(edit.code),'Enter a unique business ID.');
    assert(/^CURRENCY:[A-Z]{3}$/.test(edit.currency)&&book.accounts.some(a=>a.commodity===edit.currency),'Select a currency already used in this book.');
    assert(contacts.length<10000&&!contacts.some(c=>c.id===edit.id||(c.kind===edit.kind&&c.code===edit.code))&&!book.accounts.some(a=>a.id===edit.id)&&!book.transactions.some(t=>t.id===edit.id||t.splits.some(s=>s.id===edit.id)),'The identifier or business ID is already in use.');
    return {...book,contacts:[...contacts,{id:edit.id,kind:edit.kind,code:edit.code,currency:edit.currency,name:next.name,notes:next.notes,active:next.active}]} as T;
  }
  const current=contacts.find(c=>c.id===edit.id&&c.kind===edit.kind);
  assert(current&&same(contactFields(current),edit.before),'The contact changed or is no longer in this book.');
  assert(!same(edit.before,next),'Choose at least one changed contact field.');
  return {...book,contacts:contacts.map(c=>c.id===current.id?{...c,name:next.name,notes:next.notes,active:next.active}:c)} as T;
}
