import { logIgnored } from '../utils/logIgnored';
/** Durable recovery for ordinary chats and courses. Project protection also checks these separate copies. */
import {create} from 'zustand';
import {persist,createJSONStorage} from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {localUniqueId} from '../utils/uniqueId';
import {livePinScope,recoveryCopies,recoveryScopeAllowed,registerRecoveryReader} from '../pins/privacy';

export const TRASH_DAYS=7;
type TrashKind='chat'|'course';
export interface TrashItem {id:string;kind:TrashKind;title:string;originalId:string;deletedAt:number;payload:unknown}
type Source={id?:string;projectId?:string;pinVerifier?:string;isPrivate?:boolean;protectedBlob?:string};
interface State {
  items:TrashItem[];
  add:(item:{kind:TrashKind;originalId:string;title:string;payload:unknown})=>void;
  discard:(id:string)=>void;
  purgeExpired:(now?:number)=>void;
}
export const isExpired=(item:Pick<TrashItem,'deletedAt'>,now=Date.now())=>now-item.deletedAt>TRASH_DAYS*86400000;
export const chatRecoverable=(c:Source):boolean=>!c.pinVerifier&&!c.isPrivate&&!c.protectedBlob&&recoveryScopeAllowed({kind:'chat',id:c.id,projectId:c.projectId},livePinScope());
export const courseRecoverable=(c:Source):boolean=>!c.pinVerifier&&!c.isPrivate&&!c.protectedBlob&&recoveryScopeAllowed({kind:'course',id:c.id,projectId:c.projectId},livePinScope());
function sourceOf(item:Pick<TrashItem,'kind'|'originalId'|'payload'>):Source|null {
  if(!item.payload||typeof item.payload!=='object'||Array.isArray(item.payload))return null;
  const payload=item.payload as Source;
  if(payload.id!==item.originalId||(payload.projectId!=null&&typeof payload.projectId!=='string'))return null;
  return payload;
}
export function trashItemRecoverable(item:Pick<TrashItem,'kind'|'originalId'|'payload'>):boolean {
  const payload=sourceOf(item);
  return !!payload&&(item.kind==='chat'?chatRecoverable(payload):item.kind==='course'&&courseRecoverable(payload));
}
/** A deleted chat retains generated images during the recovery period. Restoring never removes them. */
function cleanup(item:TrashItem):void {
  if(item.kind!=='chat'||livePinScope().conversations.some(c=>c.id===item.originalId))return;
  try{
    const {useAppStore}=require('../stores/appStore');
    const {onnxImageGeneratorService}=require('../services');
    const ids:string[]=useAppStore.getState().removeImagesByConversationId(item.originalId);
    for(const id of ids)void onnxImageGeneratorService.deleteGeneratedImage(id).catch(()=>undefined);
  }catch (skippedError) { /* Cleanup is best effort; retained images remain visible in storage tools. */ logIgnored('trash.ts line 39')(skippedError); }
}
function validItem(item:unknown):item is TrashItem {
  if(!item||typeof item!=='object')return false;
  const v=item as TrashItem;
  const payload=sourceOf(v);
  return typeof v.id==='string'&&typeof v.title==='string'&&Number.isFinite(v.deletedAt)&&(v.kind==='chat'||v.kind==='course')&&!!payload&&!payload.pinVerifier&&!payload.protectedBlob&&!payload.isPrivate;
}
export const useTrash=create<State>()(persist((set,get)=>({
  items:[],
  add:input=>{
    if(!trashItemRecoverable(input))return;
    const item={...input,id:localUniqueId('trash'),title:input.title.slice(0,120),deletedAt:Date.now()};
    const next=[item,...get().items.filter(i=>!(i.kind===input.kind&&i.originalId===input.originalId))];
    set({items:next.slice(0,200)});
    next.slice(200).forEach(cleanup);
  },
  discard:id=>{
    const item=get().items.find(i=>i.id===id);
    if(!item)return;
    set(s=>({items:s.items.filter(i=>i.id!==id)}));cleanup(item);
  },
  purgeExpired:(now=Date.now())=>{
    const gone=get().items.filter(i=>isExpired(i,now));
    set(s=>({items:s.items.filter(i=>!isExpired(i,now))}));gone.forEach(cleanup);
  },
}),{name:'atlas-trash',storage:createJSONStorage(()=>AsyncStorage),partialize:s=>({items:s.items}),
  merge:(saved,current)=>({...current,items:Array.isArray((saved as Partial<State>|undefined)?.items)?(saved as State).items.filter(validItem).slice(0,200):[]})}));
registerRecoveryReader(()=>recoveryCopies(useTrash.getState().items),()=>useTrash.persist.hasHydrated());

export function restoreFromTrash(id:string):string|null {
  const item=useTrash.getState().items.find(i=>i.id===id);
  if(!item)return 'That item is no longer in Recently deleted.';
  if(isExpired(item)){useTrash.getState().discard(id);return `It was deleted more than ${TRASH_DAYS} days ago and is gone.`;}
  if(!trashItemRecoverable(item))return 'The original project is protected or unavailable. This copy cannot be restored into ordinary storage. Remove it permanently instead.';
  if(item.kind==='chat'){
    const {useChatStore}=require('../stores/chatStore');
    if(useChatStore.getState().conversations.some((c:{id:string})=>c.id===item.originalId)){useTrash.getState().discard(id);return 'This chat already exists, so nothing was restored twice.';}
    useChatStore.getState().restoreConversation(item.payload);
    require('../services/nearbySync').nearbySync.forgetDeletion('conversations',item.originalId);
  }else{
    const {useTopics}=require('../topics/store');
    if(useTopics.getState().courses.some((c:{id:string})=>c.id===item.originalId)){useTrash.getState().discard(id);return 'This course already exists, so nothing was restored twice.';}
    useTopics.setState((s:{courses:unknown[]})=>({courses:[item.payload,...s.courses]}));
  }
  useTrash.getState().discard(id);
  return null;
}
