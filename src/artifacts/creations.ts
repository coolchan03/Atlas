/**
 * The library's other results: images made in chat and books written for a project. They sit beside the files so one list
 * answers "what did the AI make". Pure: the screen gathers the records, these functions filter, sort and describe them.
 */
import type { Artifact } from './model';
import type { GeneratedImage } from '../types';
import type { BookRun } from '../book/bookRun';
import type { KindFilter, LibraryEntry, LibrarySort } from './library';
import { updatedAt } from './library';
import { isProjectLocked, isProtectedProject } from './projectFiles';

export type CreationKind = 'artifact' | 'image' | 'book';

export interface CreationRow {
  key: string;
  kind: CreationKind;
  title: string;
  sortAt: number;
  meta?: string;
  artifact?: Artifact;
  snippet?: string;
  image?: GeneratedImage;
  book?: BookRun;
}

interface ProjectLike { id: string; name: string; parentId?: string; pinVerifier?: string }
interface ChatLike { id: string; projectId?: string }

const wordsOf = (query: string): string[] => query.toLowerCase().split(/\s+/).filter(Boolean);
const matches = (words: string[], text: string): boolean => {
  if (!words.length) return true;
  const lower = text.toLowerCase();
  return words.every((w) => lower.includes(w));
};

export const imageTitle = (image: GeneratedImage): string => image.prompt.trim() || 'Untitled image';

const BOOK_STATUS: Record<BookRun['status'], string> = {
  ready: 'Ready', running: 'Writing', paused: 'Paused', done: 'Done', failed: 'Stopped with an error',
};

const protectedIds = (projects: readonly ProjectLike[]): Set<string> =>
  new Set(projects.filter((p) => p.pinVerifier || isProtectedProject(p.id)).map((p) => p.id));

/** Books to show: one project's own books while it is unlocked, or every book outside protected projects. */
export function visibleBooks(runs: readonly BookRun[], projects: readonly ProjectLike[], projectId?: string): BookRun[] {
  if (projectId) {
    if (isProjectLocked(projectId)) return [];
    return runs.filter((r) => r.projectId === projectId);
  }
  const blocked = protectedIds(projects);
  return runs.filter((r) => !blocked.has(r.projectId));
}

interface ImageScope { images: readonly GeneratedImage[]; chats: readonly ChatLike[]; projects: readonly ProjectLike[]; projectId?: string }

/** Images to show: one project's own images while it is unlocked, or every image outside protected projects. */
export function visibleImages({ images, chats, projects, projectId }: ImageScope): GeneratedImage[] {
  if (projectId) {
    if (isProjectLocked(projectId)) return [];
    const ids = new Set(chats.filter((c) => c.projectId === projectId).map((c) => c.id));
    return images.filter((img) => !!img.conversationId && ids.has(img.conversationId));
  }
  const blocked = protectedIds(projects);
  const protectedChatIds = new Set(chats.filter((c) => c.projectId && blocked.has(c.projectId)).map((c) => c.id));
  return images.filter((img) => !img.conversationId || !protectedChatIds.has(img.conversationId));
}

export interface CreationQuery {
  query?: string;
  kind?: KindFilter;
  /** Exact folder; images and books have no folder and are left out when a folder is picked. */
  folder?: string;
  sort?: LibrarySort;
}

export interface BuildRowsInput extends CreationQuery {
  entries: readonly LibraryEntry[];
  images: readonly GeneratedImage[];
  books: readonly BookRun[];
  projects: readonly ProjectLike[];
}

function imageRows(images: readonly GeneratedImage[], words: string[]): CreationRow[] {
  const rows: CreationRow[] = [];
  for (const image of images) {
    if (!matches(words, `${imageTitle(image)} ${image.negativePrompt ?? ''}`)) continue;
    const stamp = Number(image.createdAt);
    rows.push({
      key: `image-${image.id}`, kind: 'image', title: imageTitle(image), image,
      sortAt: Number.isFinite(stamp) ? stamp : Date.parse(image.createdAt) || 0, meta: `Image · ${image.width}×${image.height}`,
    });
  }
  return rows;
}

function bookRows(books: readonly BookRun[], projects: readonly ProjectLike[], words: string[]): CreationRow[] {
  const rows: CreationRow[] = [];
  for (const book of books) {
    const project = projects.find((p) => p.id === book.projectId)?.name ?? '';
    if (!matches(words, `${book.title} ${book.premise} ${project}`)) continue;
    const chapters = book.chapters.length ? `${book.chapters.length} ${book.chapters.length === 1 ? 'chapter' : 'chapters'}` : '';
    const meta = ['Book', project, BOOK_STATUS[book.status], chapters].filter(Boolean).join(' · ');
    rows.push({ key: `book-${book.id}`, kind: 'book', title: book.title.trim() || 'Untitled book', book, sortAt: book.createdAt, meta });
  }
  return rows;
}

/** Merge files, images and books into one list that follows the chosen kind, folder, search words and sort. */
export function buildCreationRows({ entries, images, books, projects, ...q }: BuildRowsInput): CreationRow[] {
  const kind = q.kind ?? 'all';
  const folder = q.folder;
  const sort = q.sort ?? 'recent';
  const words = wordsOf(q.query ?? '');
  const rows: CreationRow[] = [];
  if (kind !== 'image' && kind !== 'book') {
    for (const entry of entries) {
      const a = entry.artifact;
      rows.push({ key: `artifact-${a.id}`, kind: 'artifact', title: a.title, artifact: a, snippet: entry.snippet, sortAt: updatedAt(a) });
    }
  }
  const wantsImages = kind === 'image' || (kind === 'all' && folder === undefined);
  const wantsBooks = kind === 'book' || (kind === 'all' && folder === undefined);
  if (wantsImages) rows.push(...imageRows(images, words));
  if (wantsBooks) rows.push(...bookRows(books, projects, words));
  const byName = (x: CreationRow, y: CreationRow) => x.title.localeCompare(y.title);
  const kindOrder: Record<CreationKind, number> = { artifact: 0, image: 1, book: 2 };
  return rows.sort((x, y) => {
    if (sort === 'name') return byName(x, y);
    if (sort === 'kind') return kindOrder[x.kind] - kindOrder[y.kind] || byName(x, y);
    return y.sortAt - x.sortAt;
  });
}
