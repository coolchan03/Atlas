import { hasControlCharacter } from '../utils/controlCharacters';
export type ArtifactFormat = 'markdown' | 'text' | 'csv' | 'html';
export type ArtifactSource = { conversationId: string; messageId: string; projectId?: string };
export type ArtifactRevision = { id: string; text: string; createdAt: number };
export type Artifact = { id: string; title: string; format: ArtifactFormat; source?: ArtifactSource; revisions: ArtifactRevision[] };
export const MAX_ARTIFACTS = 60;
export const MAX_REVISION_CHARS = 160000;
export const MAX_LIBRARY_CHARS = 2000000;
export const MAX_REVISIONS = 30;
const FORMATS: ArtifactFormat[] = ['markdown','text','csv','html'];
export const ARTIFACT_EXT: Record<ArtifactFormat,string> = {markdown:'md',text:'txt',csv:'csv',html:'html'};

export function validateArtifactInput(input: {title: string; format: ArtifactFormat; text: string}) {
  const title = input.title.trim();
  if (!title || title.length > 100 || hasControlCharacter(title)) throw new Error('Enter a title of 1 to 100 characters.');
  if (!FORMATS.includes(input.format)) throw new Error('Unknown artifact format.');
  if (!input.text.trim() || input.text.length > MAX_REVISION_CHARS) throw new Error('Enter nonempty text of up to 160,000 characters.');
  return {title,format:input.format,text:input.text};
}

export function appendRevision(artifact: Artifact, expected: string, revision: ArtifactRevision & { title: string }): Artifact {
  if (artifact.revisions[artifact.revisions.length - 1]?.id !== expected) throw new Error('This artifact changed. Reopen it before saving.');
  const checked = validateArtifactInput({title:revision.title,format:artifact.format,text:revision.text});
  if (artifact.title === checked.title && artifact.revisions[artifact.revisions.length-1]?.text === checked.text) return artifact;
  if (artifact.revisions.length >= MAX_REVISIONS) throw new Error('This artifact has 30 versions. Create a new artifact before continuing.');
  return {...artifact,title:checked.title,revisions:[...artifact.revisions,{id:revision.id,createdAt:revision.createdAt,text:checked.text}]};
}

export function libraryWithinBudget(artifacts: Artifact[]): boolean {
  return artifacts.length <= MAX_ARTIFACTS && artifacts.reduce((total,a)=>total+a.revisions.reduce((sum,r)=>sum+r.text.length,0),0) <= MAX_LIBRARY_CHARS;
}

export function artifactFileName(title: string, format: ArtifactFormat | 'docx', stamp: string): string {
  const name = title.replace(/[^\p{L}\p{N} _.-]/gu, '_').replace(/^\.+|\.+$/g,'').trim().slice(0,55) || 'Atlas';
  const suffix = stamp.replace(/[^a-zA-Z0-9-]/g,'').slice(0,50);
  return `${name}-${suffix || 'export'}.${format === 'docx' ? 'docx' : ARTIFACT_EXT[format]}`;
}

/** Persisted input is not trusted to be valid; never execute HTML or load external references. */
export function hydrateArtifacts(raw: unknown): Artifact[] {
  if (!Array.isArray(raw)) return [];
  const result: Artifact[] = [];
  const ids = new Set<string>();
  for (const a of raw) {
    if (!a || typeof a.id !== 'string' || ids.has(a.id) || typeof a.title !== 'string' || !FORMATS.includes(a.format) || !Array.isArray(a.revisions)) continue;
    const revisions = a.revisions.filter((r: any) => r && typeof r.id === 'string' && typeof r.text === 'string' && Number.isFinite(r.createdAt) && r.text.length <= MAX_REVISION_CHARS).slice(-MAX_REVISIONS);
    if (!revisions.length) continue;
    const source = a.source && typeof a.source.conversationId === 'string' && typeof a.source.messageId === 'string'
      ? {conversationId:a.source.conversationId,messageId:a.source.messageId,projectId:typeof a.source.projectId === 'string' ? a.source.projectId : undefined} : undefined;
    const clean: Artifact = {id:a.id,title:a.title.slice(0,100),format:a.format,source,revisions};
    if (!libraryWithinBudget([...result,clean])) break;
    ids.add(a.id); result.push(clean);
  }
  return result;
}
