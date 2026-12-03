import {ragDatabase} from './database';
import {embeddingService} from './embedding';
import {documentService} from '../documentService';
import {isProtectedProject} from './knowledgeSource';
import {protectedVault,isVaultDocId} from '../../stores/protectedProjectVault';
import {IndexStopped} from './indexControl';
import type {Chunk} from './chunking';

type Progress=(p:{stage:'extracting'|'chunking'|'indexing'|'embedding'|'done';message:string})=>void;
interface ReplacementRequest {
  projectId:string;filePath:string;fileName:string;fileSize:number;
  replacesDocId?:number;onProgress?:Progress;gate?:()=>Promise<boolean>;readMixedScans?:boolean;replaceExisting?:boolean;sharedNote?:boolean;
}
interface ReplacementDeps {
  read:(args:{fileName:string;filePath:string;attachment:{uri?:string;textContent?:string}|null|undefined;onProgress?:Progress;gate?:()=>Promise<boolean>;readMixedScans?:boolean;requireComplete?:boolean;privateSource?:boolean;sharedNote?:boolean;projectId?:string})=>Promise<{source:{uri:string};chunks:Chunk[];note:string;finishCheckpoint?:()=>Promise<void>}>;
  cleanup:(path:string|undefined)=>Promise<void>;
}
function checkMode(projectId:string,encrypted:boolean) {
  if(isProtectedProject(projectId)!==encrypted)throw new Error('Project protection changed during replacement. The original remains unchanged.');
  if(encrypted&&!protectedVault.isOpen(projectId))throw new Error('Unlock the protected project before replacing its document.');
}
async function checkGate(gate?:()=>Promise<boolean>){
  if(gate&&!(await gate()))throw new IndexStopped();
}
async function prepareChunks(chunks:Chunk[],request:ReplacementRequest,encrypted:boolean){
  if(!chunks.length)throw new Error('Document produced no indexable content');
  await embeddingService.load();
  const prepared:(Chunk&{embedding:ArrayBuffer})[]=[];
  let bytes=0;
  const maxBytes=(encrypted?12:64)*1024*1024;
  for(let at=0;at<chunks.length;at+=32){
    await checkGate(request.gate);
    checkMode(request.projectId,encrypted);
    const slice=chunks.slice(at,at+32);
    const vectors=await embeddingService.embedBatch(slice.map(c=>c.content));
    if(vectors.length!==slice.length||vectors.some(v=>!v?.length||v.some(x=>!Number.isFinite(x))))throw new Error('Embedding model returned an incomplete or invalid replacement batch.');
    for(let i=0;i<slice.length;i++){
      const embedding=new Float32Array(vectors[i]).buffer;
      bytes+=embedding.byteLength;
      if(bytes>maxBytes)throw new Error('Replacement exceeds the safe memory budget. Split the file; the original is unchanged.');
      prepared.push({...slice[i],embedding});
    }
    request.onProgress?.({stage:'embedding',message:`Embedding passages: ${prepared.length} of ${chunks.length}`});
  }
  return prepared;
}
/** Read/prepare outside the transaction, then swap all indexed passages and vectors atomically. */
export async function replaceIndexedFile(request:ReplacementRequest,deps:ReplacementDeps):Promise<number>{
  const {projectId,filePath,fileName,fileSize,onProgress}=request;
  const id=request.replacesDocId;
  if(id===undefined||!Number.isSafeInteger(id))throw new Error('Select a valid existing document.');
  const encrypted=isVaultDocId(id);
  let copy:string|undefined;
  let note='';
  let committed=false;
  try{
    checkMode(projectId,encrypted);
    await ragDatabase.ensureReady();
    const existing=encrypted?protectedVault.list(projectId):ragDatabase.getDocumentsByProject(projectId);
    const previous=existing.find(d=>d.id===id);
    if(!previous||previous.path===filePath)throw new Error('Choose a separate replacement file for an existing document in this project.');
    if(existing.some(d=>d.id!==previous.id&&(d.path===filePath||d.name===fileName)))throw new Error('Another document already has this name or file path.');
    await checkGate(request.gate);
    checkMode(projectId,encrypted);
    onProgress?.({stage:'extracting',message:encrypted?'Reading protected replacement...':`Extracting text from ${fileName}...`});
    const attachment=await documentService.processDocumentFromPath(filePath,fileName,3_000_000);
    copy=attachment?.uri;
    checkMode(projectId,encrypted);
    const result=await deps.read({projectId,fileName,filePath,attachment,onProgress,gate:request.gate,readMixedScans:request.readMixedScans,requireComplete:true,privateSource:encrypted});
    copy=result.source.uri;
    note=result.note;
    const prepared=await prepareChunks(result.chunks,request,encrypted);
    await checkGate(request.gate);
    checkMode(projectId,encrypted);
    if(encrypted){
      const chunks=prepared.map(c=>({...c,embedding:Array.from(new Float32Array(c.embedding))}));
      await protectedVault.replaceDocument(projectId,previous,{name:fileName,path:`atlas-vault:${id}`,size:fileSize,chunks});
    }else{
      ragDatabase.replaceIndexedDocument(previous,{name:fileName,path:copy||filePath,size:fileSize,chunks:prepared});
    }
    committed=true;
    await result.finishCheckpoint?.().catch(()=>undefined);
  }finally{
    if(encrypted||!committed)await deps.cleanup(copy);
    await deps.cleanup(filePath);
  }
  onProgress?.({stage:'done',message:note?`Done. ${note}`:'Done'});
  return id;
}

/** Protected imports share the bounded embedding path with replacements; no plain index is created. */
export async function indexProtectedFile(request:ReplacementRequest,deps:ReplacementDeps):Promise<number>{
  const {projectId,filePath,fileName,fileSize,onProgress}=request;
  let copy:string|undefined;
  try{
    checkMode(projectId,true);
    await ragDatabase.ensureReady();
    const existing=protectedVault.list(projectId);
    if(!request.replaceExisting&&existing.some(d=>d.path===filePath||d.name===fileName))throw new Error('Document is already in the protected knowledge base.');
    await checkGate(request.gate);
    onProgress?.({stage:'extracting',message:'Reading protected document...'});
    const attachment=await documentService.processDocumentFromPath(filePath,fileName,3_000_000);
    copy=attachment?.uri;
    checkMode(projectId,true);
    const result=await deps.read({fileName,filePath,attachment,onProgress,gate:request.gate,readMixedScans:request.readMixedScans,sharedNote:request.sharedNote,privateSource:true});
    copy=result.source.uri;
    const prepared=await prepareChunks(result.chunks,request,true);
    await checkGate(request.gate);
    checkMode(projectId,true);
    const chunks=prepared.map(c=>({...c,embedding:Array.from(new Float32Array(c.embedding))}));
    onProgress?.({stage:'indexing',message:'Encrypting...'});
    const id=await protectedVault.addDocument(projectId,{name:fileName,path:filePath,size:fileSize,chunks});
    onProgress?.({stage:'done',message:result.note?`Done. ${result.note}`:'Done'});
    return id;
  }finally{
    await deps.cleanup(copy);
    await deps.cleanup(filePath);
  }
}
