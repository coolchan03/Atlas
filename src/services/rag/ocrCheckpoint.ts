import { logIgnored } from '../../utils/logIgnored';
import {NativeModules,Platform} from 'react-native';
import RNFS from 'react-native-fs';
import {sha256} from 'js-sha256';
import {isProtectedProject} from './knowledgeSource';
import {localUniqueId} from '../../utils/uniqueId';

export interface OcrCheckpoint {
  read:(index:number)=>Promise<string|null>;
  save:(index:number,text:string)=>Promise<void>;
  clear:()=>Promise<void>;
}
const VERSION=1;
const MAX_PAGE_TEXT=250_000;
const epoch=new Map<string,number>();
const root=()=>RNFS.DocumentDirectoryPath?`${RNFS.DocumentDirectoryPath}/atlas-ocr-checkpoints`:'';
const projectFolder=(id:string)=>`${root()}/${sha256(id)}`;
const validPage=(index:number)=>Number.isSafeInteger(index)&&index>=0;
interface Cipher {
  encryptChatState:(value:string)=>Promise<string>;
  decryptChatState:(value:string)=>Promise<string>;
}
function crypto():Cipher|undefined{
  const native=NativeModules.AtlasDevice;
  return Platform.OS==='android'&&typeof native?.encryptChatState==='function'&&typeof native?.decryptChatState==='function'?native:undefined;
}
export function checkpointPage(value:unknown,identity:{fingerprint:string;index:number}):string|null{
  if(!value||typeof value!=='object')return null;
  const row=value as {version?:number;fingerprint?:string;index?:number;text?:string};
  return row.version===VERSION&&row.fingerprint===identity.fingerprint&&row.index===identity.index&&typeof row.text==='string'&&row.text.length<=MAX_PAGE_TEXT&&row.text.replace(/\s/g,'').length>=30?row.text:null;
}
/** Project isolation + whole-file digest: a changed file never picks up stale OCR. The text is device-encrypted. */
export async function openOcrCheckpoint(projectId:string,path:string):Promise<OcrCheckpoint|undefined>{
  const cipher=crypto();
  if(!projectId||!root()||!cipher||typeof RNFS.hash!=='function'||isProtectedProject(projectId))return undefined;
  const generation=epoch.get(projectId)??0;
  const alive=()=>!isProtectedProject(projectId)&&(epoch.get(projectId)??0)===generation;
  const local=path.replace(/^file:\/\//,'');
  if(local.startsWith('content:'))return undefined;
  let digest:string;
  try{digest=(await RNFS.hash(local,'sha256')).toLowerCase();}catch{return undefined;}
  if(!/^[a-f0-9]{64}$/.test(digest)||!alive())return undefined;
  const fingerprint=sha256(`atlas-ocr-v${VERSION}|${projectId}|${digest}`);
  const directory=`${projectFolder(projectId)}/${fingerprint}`;
  const page=(index:number)=>`${directory}/page-${index}.sealed`;
  return {
    read:async(index)=>{
      if(!validPage(index)||!alive())return null;
      try{
        if(!await RNFS.exists(page(index)))return null;
        const sealed=await RNFS.readFile(page(index),'utf8');
        const value=JSON.parse(await cipher.decryptChatState(sealed));
        return alive()?checkpointPage(value,{fingerprint,index}):null;
      }catch{return null;}
    },
    save:async(index,text)=>{
      if(!validPage(index)||!alive()||!checkpointPage({version:VERSION,fingerprint,index,text},{fingerprint,index}))return;
      const target=page(index),temp=`${target}.${localUniqueId('part')}`;
      try{
        const sealed=await cipher.encryptChatState(JSON.stringify({version:VERSION,fingerprint,index,text}));
        if(!alive())return;
        await RNFS.mkdir(directory);
        if(!alive())return;
        await RNFS.writeFile(temp,sealed,'utf8');
        if(!alive())return;
        if(!await RNFS.exists(target))await RNFS.moveFile(temp,target);
        if(!alive())await RNFS.unlink(target).catch(()=>undefined);
      }catch (skippedError) { /* OCR remains usable if the phone has no space for a checkpoint. */ logIgnored('ocrCheckpoint.ts line 67')(skippedError); }
      finally{await RNFS.unlink(temp).catch(()=>undefined);}
    },
    clear:async()=>{if(alive()&&await RNFS.exists(directory))await RNFS.unlink(directory).catch(()=>undefined);},
  };
}
/** Invalidate running checkpoint handles before erasing the project's encrypted temporary records. */
export async function clearOcrCheckpoints(projectId:string):Promise<void>{
  epoch.set(projectId,(epoch.get(projectId)??0)+1);
  if(!root()||typeof RNFS.exists!=='function')return;
  const folder=projectFolder(projectId);
  if(await RNFS.exists(folder))await RNFS.unlink(folder);
}
