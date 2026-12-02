import { ragService } from './index';
import { useProjectStore } from '../../stores/projectStore';

/** A temporary document workspace must never expose locked projects or another project's documents. */
function assertProject(projectId: string): void {
  const project = useProjectStore.getState().getProject(projectId);
  if (!project || project.pinVerifier || project.protectedBlob) throw new Error('Choose an existing unprotected project for this workspace.');
}
export async function workspaceDocuments(projectId: string) {
  assertProject(projectId);
  const docs = await ragService.getDocumentsByProject(projectId);
  assertProject(projectId);
  return docs;
}
export async function workspaceDocument(projectId: string, docId: number, limit: number): Promise<string> {
  const docs = await workspaceDocuments(projectId);
  if (!docs.some(d => d.id === docId)) throw new Error('This document is no longer in the project.');
  const text = await ragService.readDocumentText(projectId, docId);
  assertProject(projectId);
  if (text.length > limit) throw new Error(`This document exceeds the ${limit.toLocaleString()} character workspace limit. Split it into sections first.`);
  if (!text.trim()) throw new Error('There is no indexed text to read.');
  return text;
}
