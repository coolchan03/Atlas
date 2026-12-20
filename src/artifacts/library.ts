/**
 * The artifact library as a file workspace: which editor opens a file, searching titles and contents, folders, sorting and
 * the kind filters. Pure, so the library screen, the library widget and tests share one answer.
 */
import type { Artifact, ArtifactFormat } from './model';

/** The editor a file opens in. Every kind edits directly; none needs AI. */
export type EditorKind = 'document' | 'sheet' | 'code';

export const EDITOR_WIDGET: Record<EditorKind, string> = { document: 'document-editor', sheet: 'spreadsheet', code: 'code-editor' };

export function editorFor(format: ArtifactFormat): EditorKind {
  if (format === 'csv') return 'sheet';
  if (format === 'code') return 'code';
  return 'document';
}

export type KindFilter = 'all' | EditorKind | 'image' | 'book';
export const KIND_FILTERS: Array<{ id: KindFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'document', label: 'Documents' },
  { id: 'sheet', label: 'Spreadsheets' },
  { id: 'code', label: 'Code' },
  { id: 'image', label: 'Images' },
  { id: 'book', label: 'Books' },
];

export type LibrarySort = 'recent' | 'name' | 'kind';
export const LIBRARY_SORTS: Array<{ id: LibrarySort; label: string }> = [
  { id: 'recent', label: 'Recent' },
  { id: 'name', label: 'Name' },
  { id: 'kind', label: 'Type' },
];

/** What a file is, in words a person uses. */
export function kindLabel(a: Pick<Artifact, 'format' | 'language'>): string {
  switch (a.format) {
    case 'csv': return 'Spreadsheet';
    case 'markdown': return 'Document';
    case 'html': return 'Web page source';
    case 'text': return 'Plain text';
    default: return a.language ? `Code (${a.language})` : 'Code';
  }
}

export const updatedAt = (a: Artifact): number => a.revisions.at(-1)?.createdAt ?? 0;

export interface LibraryEntry { artifact: Artifact; /** A line of the contents around the first match, when the match was not in the title. */ snippet?: string }

export interface LibraryQuery { query?: string; kind?: KindFilter; /** Exact folder, '' for the top level; undefined for every folder. */ folder?: string; sort?: LibrarySort }

const SNIPPET = 90;

function snippetFor(text: string, words: string[]): string | undefined {
  const lower = text.toLowerCase();
  const at = Math.min(...words.map((w) => lower.indexOf(w)).filter((i) => i >= 0));
  if (!Number.isFinite(at)) return undefined;
  const start = Math.max(0, at - 30);
  const line = text.slice(start, start + SNIPPET).replace(/\s+/g, ' ').trim();
  return `${start > 0 ? '…' : ''}${line}${start + SNIPPET < text.length ? '…' : ''}`;
}

/** Search, filter and sort. Every word must appear in the title, folder or the latest version's text. */
export function searchLibrary(artifacts: readonly Artifact[], q: LibraryQuery = {}): LibraryEntry[] {
  const words = (q.query ?? '').toLowerCase().split(/\s+/).filter(Boolean);
  const out: LibraryEntry[] = [];
  for (const a of artifacts) {
    if (q.kind && q.kind !== 'all' && editorFor(a.format) !== q.kind) continue;
    if (q.folder !== undefined && (a.folder ?? '') !== q.folder) continue;
    if (!words.length) { out.push({ artifact: a }); continue; }
    const head = `${a.title} ${a.folder ?? ''}`.toLowerCase();
    const text = a.revisions.at(-1)?.text ?? '';
    const body = text.toLowerCase();
    if (!words.every((w) => head.includes(w) || body.includes(w))) continue;
    const inTitle = words.every((w) => head.includes(w));
    out.push({ artifact: a, snippet: inTitle ? undefined : snippetFor(text, words.filter((w) => body.includes(w))) });
  }
  const sort = q.sort ?? 'recent';
  const byName = (x: LibraryEntry, y: LibraryEntry) => x.artifact.title.localeCompare(y.artifact.title);
  return out.sort((x, y) => {
    if (sort === 'name') return byName(x, y);
    if (sort === 'kind') return editorFor(x.artifact.format).localeCompare(editorFor(y.artifact.format)) || byName(x, y);
    return updatedAt(y.artifact) - updatedAt(x.artifact);
  });
}

/** Every folder in use, including the parents of nested ones, sorted. */
export function foldersOf(artifacts: readonly Artifact[]): string[] {
  const set = new Set<string>();
  for (const a of artifacts) {
    if (!a.folder) continue;
    const parts = a.folder.split('/');
    for (let i = 1; i <= parts.length; i += 1) set.add(parts.slice(0, i).join('/'));
  }
  return [...set].sort((a, b) => a.localeCompare(b));
}

/** The format a new file of this kind is saved as. */
export function formatForNew(kind: EditorKind | 'text'): ArtifactFormat {
  if (kind === 'sheet') return 'csv';
  if (kind === 'code') return 'code';
  if (kind === 'text') return 'text';
  return 'markdown';
}
