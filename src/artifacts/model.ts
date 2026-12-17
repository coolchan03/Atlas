import { hasControlCharacter } from '../utils/controlCharacters';
export type ArtifactFormat = 'markdown' | 'text' | 'csv' | 'html' | 'code';
export type ArtifactSource = { conversationId: string; messageId: string; projectId?: string };
export type ArtifactRevision = { id: string; text: string; createdAt: number };
/** `language` is kept only for code (for example 'typescript'); it picks the export extension and the viewer's colouring. */
/** `folder` is the person's own organisation ("Clients/Acme"); absent means the top of the library. */
export type Artifact = { id: string; title: string; format: ArtifactFormat; language?: string; source?: ArtifactSource; folder?: string; revisions: ArtifactRevision[] };
export const MAX_ARTIFACTS = 60;
export const MAX_REVISION_CHARS = 160000;
export const MAX_LIBRARY_CHARS = 2000000;
export const MAX_REVISIONS = 30;
export const ARTIFACT_FORMATS: ArtifactFormat[] = ['markdown','text','csv','html','code'];
const FORMATS = ARTIFACT_FORMATS;
export const ARTIFACT_EXT: Record<ArtifactFormat,string> = {markdown:'md',text:'txt',csv:'csv',html:'html',code:'txt'};
/** Export extensions for saved code, by language. A file name with one of these extensions keeps its own. */
const CODE_EXT: Record<string,string> = {
  typescript:'ts',javascript:'js',python:'py',json:'json',markdown:'md',html:'html',css:'css',shell:'sh',powershell:'ps1',kotlin:'kt',
  java:'java',sql:'sql',yaml:'yaml',rust:'rs',go:'go',csharp:'cs',cpp:'cpp',c:'c',ruby:'rb',php:'php',swift:'swift',
};
const SAFE_CODE_EXT = new Set([...Object.values(CODE_EXT),'tsx','jsx','mjs','cjs','yml','txt','xml','toml','ini','bat','h','hpp']);
const LANGUAGE = /^[a-z0-9+#-]{1,30}$/;
/** A folder path of up to 3 levels, each 1 to 40 plain characters, joined by "/". Undefined for the top level or anything else. */
export function cleanFolder(folder: unknown): string | undefined {
  if (typeof folder !== 'string') return undefined;
  const parts = folder.split('/').map((p) => p.trim()).filter(Boolean);
  if (!parts.length || parts.length > 3 || parts.some((p) => p.length > 40 || hasControlCharacter(p) || p === '.' || p === '..')) return undefined;
  return parts.join('/');
}
/** A stored language name, or undefined when it is missing or not a plain identifier. */
export function cleanLanguage(language: unknown): string | undefined {
  return typeof language === 'string' && LANGUAGE.test(language.toLowerCase()) ? language.toLowerCase() : undefined;
}
/** The extension an export of this artifact gets: a code file keeps its own extension when it is a known code type. */
export function artifactExtension(artifact: Pick<Artifact,'title'|'format'|'language'>): string {
  if (artifact.format !== 'code') return ARTIFACT_EXT[artifact.format];
  const own = /\.([A-Za-z0-9]{1,6})$/.exec(artifact.title.trim())?.[1]?.toLowerCase();
  if (own && SAFE_CODE_EXT.has(own)) return own;
  return CODE_EXT[artifact.language ?? ''] ?? 'txt';
}
/** The saved code artifact a code block with this file name from this chat becomes a new version of, if there is one. */
export function findCodeArtifact(artifacts: readonly Artifact[], conversationId: string, title: string): Artifact | undefined {
  const name = title.trim();
  return artifacts.find(a => a.format === 'code' && a.source?.conversationId === conversationId && a.title === name);
}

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

/** `format` may instead be `{ext}`, an extension already chosen (see artifactExtension); anything not a plain extension becomes txt. */
export function artifactFileName(title: string, format: ArtifactFormat | 'docx' | { ext: string }, stamp: string): string {
  const name = title.replace(/[^\p{L}\p{N} _.-]/gu, '_').replace(/^\.+|\.+$/g,'').trim().slice(0,55) || 'Atlantis';
  const suffix = stamp.replace(/[^a-zA-Z0-9-]/g,'').slice(0,50);
  const ext = typeof format === 'object' ? (/^[a-z0-9]{1,6}$/.test(format.ext) ? format.ext : 'txt') : format === 'docx' ? 'docx' : ARTIFACT_EXT[format];
  return `${name}-${suffix || 'export'}.${ext}`;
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
    const language = a.format === 'code' ? cleanLanguage(a.language) : undefined;
    if (language) clean.language = language;
    const folder = cleanFolder(a.folder);
    if (folder) clean.folder = folder;
    if (!libraryWithinBudget([...result,clean])) break;
    ids.add(a.id); result.push(clean);
  }
  return result;
}
