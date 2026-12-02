import { ragService } from './rag';
import { useProjectStore } from '../stores/projectStore';
import { isProtectedProjectUnlocked } from '../stores/protectionState';
export type NotebookSource={id:number;name:string};
export function requireOpenNotebookProject(projectId:string):void {
  const p=useProjectStore.getState().getProject(projectId);
  if(!p) throw new Error('This project is no longer available.');
  if((p.pinVerifier||p.protectedBlob)&&!isProtectedProjectUnlocked(projectId)) throw new Error('Unlock this project before reading its sources.');
}
export async function notebookSources(projectId:string,excludeId?:number):Promise<NotebookSource[]> {
  requireOpenNotebookProject(projectId);
  const docs=await ragService.getDocumentsByProject(projectId);
  requireOpenNotebookProject(projectId);
  return docs.filter(d=>d.id!==excludeId).map(d=>({id:d.id,name:d.name})).sort((a,b)=>a.name.localeCompare(b.name));
}
export async function readNotebookSource(projectId:string,id:number):Promise<{source:NotebookSource;text:string}> {
  requireOpenNotebookProject(projectId);
  const docs=await notebookSources(projectId);
  const source=docs.find(d=>d.id===id);
  if(!source) throw new Error('The selected document is no longer in this project.');
  const text=await ragService.readDocumentText(projectId,id);
  requireOpenNotebookProject(projectId);
  if(!text.trim()) throw new Error('No readable text is stored for this document.');
  return {source,text};
}
