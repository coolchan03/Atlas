import {ragDatabase} from './database';
import {embeddingService} from './embedding';
import {documentService} from '../documentService';
import {isProtectedProject} from './knowledgeSource';
import {IndexStopped} from './indexControl';
import type {Chunk} from './chunking';

type Progress=(p:{stage:'extracting'|'chunking'|'indexing'|'embedding'|'done';message:string})=>void;
interface ReplacementRequest {
  projectId:string;filePath:string;fileName:string;fileSize:number;
  replacesDocId?:number;onProgress?:Progress;gate?:()=>Promise<boolean>;readMixedScans?:boolean;
}
interface ReplacementDeps {
  read:(args:{fileName:string;filePath:string;attachment:{uri?:string;textContent?:string}|null|undefined;onProgress?:Progress;gate?:()=>Promise<boolean>;readMixedScans?:boolean;requireComplete?:boolean})=>Promise<{source:{uri:string};chunks:Chunk[];note:string}>;
  cleanup:(path:string|undefined)=>Promise<void>;
}
async function checkGate(gate?:()=>Promise<boolean>){
  if(gate&&!(await gate()))throw new IndexStopped();
}
async function prepareChunks(chunks:Chunk[],request:ReplacementRequest){
  if(!chunks.length)throw new Error('Document produced no indexable content');
  await embeddingService.load();
  const prepared:(Chunk&{embedding:ArrayBuffer})[]=[];
  let bytes=0;
  for(let at=0;at<chunks.length;at+=32){
    await checkGate(request.gate);
    const slice=chunks.slice(at,at+32);
    const vectors=await embeddingService.embedBatch(slice.map(c=>c.content));
    if(vectors.length!==slice.length||vectors.some(v=>!v?.length||v.some(x=>!Number.isFinite(x))))throw new Error('Embedding model returned an incomplete or invalid replacement batch.');
    for(let i=0;i<slice.length;i++){
      const embedding=new Float32Array(vectors[i]).buffer;
      bytes+=embedding.byteLength;
      if(bytes>64*1024*1024)throw new Error('Replacement exceeds the safe memory budget. Split the file; the original is unchanged.');
      prepared.push({...slice[i],embedding});
    }
    request.onProgress?.({stage:'embedding',message:`Embedding passages: ${prepared.length} of ${chunks.length}`});
  }
  return prepared;
}
/** Read/prepare outside the transaction, then swap all indexed passages and vectors atomically. */
export async function replaceIndexedFile(request:ReplacementRequest,deps:ReplacementDeps):Promise<number>{
  const {projectId,filePath,fileName,fileSize,onProgress}=request;
  if(isProtectedProject(projectId))throw new Error('File replacement in an encrypted project is not available yet. The original remains unchanged.');
  await ragDatabase.ensureReady();
  const existing=ragDatabase.getDocumentsByProject(projectId);
  const previous=existing.find(d=>d.id===request.replacesDocId);
  if(!previous||previous.path===filePath)throw new Error('Choose a separate replacement file for an existing document in this project.');
  if(existing.some(d=>d.id!==previous.id&&(d.path===filePath||d.name===fileName)))throw new Error('Another document already has this name or file path.');
  let copy:string|undefined;
  let note='';
  try{
    await checkGate(request.gate);
    onProgress?.({stage:'extracting',message:`Extracting text from ${fileName}...`});
    const attachment=await documentService.processDocumentFromPath(filePath,fileName,3_000_000);
    copy=attachment?.uri;
    const result=await deps.read({fileName,filePath,attachment,onProgress,gate:request.gate,readMixedScans:request.readMixedScans,requireComplete:true});
    copy=result.source.uri;
    note=result.note;
    const prepared=await prepareChunks(result.chunks,request);
    await checkGate(request.gate);
    if(isProtectedProject(projectId))throw new Error('The project became protected during replacement.');
    ragDatabase.replaceIndexedDocument(previous,{name:fileName,path:copy||filePath,size:fileSize,chunks:prepared});
  }catch(error){
    if(copy&&copy!==filePath)await deps.cleanup(copy);
    throw error;
  }
  onProgress?.({stage:'done',message:note?`Done. ${note}`:'Done'});
  return previous.id;
}
