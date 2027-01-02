/**
 * Writing a whole book, stage by stage. A run is saved after every chapter, so it survives a restart and can be paused and resumed, and it
 * can run overnight as a step of the overnight plan. Each finished stage is written to the project as a document the person can read
 * and edit. The store holds the run; the runner below does the work and is the only writer.
 */
import { withScreenAwake } from '../atlasTools/runtimePower';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { registerProjectCleaner } from '../stores/storeRefs';
import { completeSmallTask } from '../services/engines';
import { stripThinkingRemnants } from './bookTextClean';
import { logIgnored } from '../utils/logIgnored';
import { PUBLISHED_DOC, REVIEW_FOR, SOURCE_STAGE, STAGES, bookLengthSpec, normalizeBookLength, parseChapters, stagePrompt, type BookLength, type StageId } from './stages';

export type BookStatus = 'ready' | 'running' | 'paused' | 'done' | 'failed';

export interface BookRun {
  id: string;
  projectId: string;
  title: string;
  premise: string;
  /** The person's own notes (journal and project notes) that shape the book, when any. */
  notes?: string;
  /** How long the story should be. Old saved runs without it use the novel length. */
  length?: BookLength;
  status: BookStatus;
  /** Index into STAGES of the stage being written. */
  stage: number;
  /** Index of the chapter being written inside a per-chapter stage. */
  unit: number;
  chapters: string[];
  /** The text of every finished stage: one entry for a whole-book stage, one per chapter otherwise. */
  texts: Partial<Record<StageId, string[]>>;
  error?: string;
  createdAt: number;
}

interface BookState {
  runs: BookRun[];
  add: (input: { projectId: string; title: string; premise: string; bible?: string; notes?: string; length?: BookLength | string }) => string;
  patch: (id: string, change: Partial<BookRun>) => void;
  remove: (id: string) => void;
}

export const useBookRuns = create<BookState>()(persist((set) => ({
  runs: [],
  add: ({ projectId, title, premise, bible, notes, length }) => {
    const id = `book-${Date.now().toString(36)}`;
    // A story bible the project already has is used as-is: the book starts at the outline and keeps the bible's text.
    const seed = (bible ?? '').trim();
    const texts = seed ? { bible: [seed] } : {};
    const own = (notes ?? '').trim();
    const size = normalizeBookLength(length);
    set((s) => ({ runs: [...s.runs, { id, projectId, title: title.trim() || 'Untitled book', premise, ...(own ? { notes: own } : {}), length: size, status: 'ready', stage: seed ? 1 : 0, unit: 0, chapters: [], texts, createdAt: Date.now() }] }));
    return id;
  },
  patch: (id, change) => set((s) => ({ runs: s.runs.map((r) => (r.id === id ? { ...r, ...change } : r)) })),
  remove: (id) => set((s) => ({ runs: s.runs.filter((r) => r.id !== id) })),
}), {
  name: 'atlas-book-runs',
  version: 1,
  storage: createJSONStorage(() => AsyncStorage),
  // A run that was going when the app closed has no driver now: it comes back paused.
  merge: (saved, current) => {
    const runs = ((saved as Partial<BookState> | undefined)?.runs ?? []).map((r) => (r.status === 'running' ? { ...r, status: 'paused' as const } : r));
    return { ...current, runs };
  },
}));

registerProjectCleaner('book-runs', (projectId) => {
  useBookRuns.setState((state: any) => ({
    runs: state.runs.filter((run: any) => run.projectId !== projectId),
  }));
});

const stopped = new Set<string>();
const driving = new Set<string>();

/** Asks a running book to stop after the chapter in progress. Finished chapters are kept. */
export const pauseBook = (id: string): void => { if (driving.has(id)) stopped.add(id); };
export const isBookDriving = (id: string): boolean => driving.has(id);

/** Busy or empty replies are tried again this many times, so one busy moment does not stop an overnight book. */
export const BOOK_RETRIES = 2;
export const BOOK_RETRY_DELAY_MS = 5000;
export interface RunBookOptions { retries?: number; retryDelayMs?: number }

const BUSY = 'The model is busy writing a chat answer. The book continues when it is free.';
const ask = (prompt: string): Promise<string> =>
  completeSmallTask([{ id: `book-${Date.now()}`, role: 'user', content: prompt, timestamp: Date.now() }], BUSY);

/** Saves a stage as a project document. A failed write never stops the book: the text is also kept in the run. */
async function saveDoc(run: BookRun, name: string, text: string): Promise<void> {
  try {
    const { ragService } = require('../services/rag');
    await ragService.saveProjectNote({ projectId: run.projectId, name, text, mode: 'replace' });
  } catch (e) { logIgnored(`saving ${name}`)(e); }
}

const joinChapters = (run: BookRun, id: StageId): string =>
  (run.texts[id] ?? []).map((t, i) => `## Chapter ${i + 1}: ${stripThinkingRemnants(run.chapters[i] ?? '').trim()}\n\n${stripThinkingRemnants(t).trim()}`).join('\n\n');

/** One unit of work: the whole-book stage, or one chapter of a per-chapter stage. Returns the text written. */
async function writeUnit(run: BookRun): Promise<string> {
  const stage = STAGES[run.stage];
  const source = SOURCE_STAGE[stage.id];
  const reviewStage = REVIEW_FOR[stage.id];
  return ask(stagePrompt(stage.id, {
    premise: run.premise,
    notes: run.notes ?? '',
    bible: (run.texts.bible ?? [''])[0],
    outline: (run.texts.outline ?? [''])[0],
    chapterNumber: run.unit + 1,
    chapterTitle: run.chapters[run.unit] ?? '',
    chapterCount: run.chapters.length,
    previous: source ? (run.texts[source] ?? [])[run.unit] ?? '' : '',
    review: reviewStage ? (run.texts[reviewStage] ?? [])[run.unit] ?? '' : '',
    length: run.length ?? 'novel',
  }));
}

/**
 * One unit of work, tried again when the model is busy or writes nothing. A real answer returns at once; a short retry
 * saves a long overnight run from stopping at a busy moment. The last error is thrown when every try fails.
 */
async function writeUnitWithRetry(run: BookRun, opts: RunBookOptions): Promise<string> {
  const retries = opts.retries ?? BOOK_RETRIES;
  const delay = opts.retryDelayMs ?? BOOK_RETRY_DELAY_MS;
  let last: Error = new Error('The model wrote nothing.');
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      const text = stripThinkingRemnants(await writeUnit(run)).trim();
      if (text) return text;
      last = new Error(`The model wrote nothing for ${STAGES[run.stage].title}. Run it again to retry.`);
    } catch (e) {
      last = e instanceof Error ? e : new Error(String(e));
    }
    if (attempt < retries && delay > 0) await new Promise((resolve) => setTimeout(resolve, delay));
  }
  throw last;
}

/**
 * Runs the book until it is finished, paused or fails. Safe to call again after a pause: it carries on from the saved stage and chapter.
 * Resolves with the status it ended on.
 */
export const runBook = (id: string, opts: RunBookOptions = {}): Promise<BookStatus> => withScreenAwake('book', () => driveBook(id, opts));

async function driveBook(id: string, opts: RunBookOptions): Promise<BookStatus> {
  const get = () => useBookRuns.getState().runs.find((r) => r.id === id);
  const patch = (c: Partial<BookRun>) => useBookRuns.getState().patch(id, c);
  if (!get() || driving.has(id)) return get()?.status ?? 'failed';
  driving.add(id); stopped.delete(id);
  patch({ status: 'running', error: undefined });
  try {
    for (let run = get(); run && run.stage < STAGES.length; run = get()) {
      if (stopped.has(id)) { patch({ status: 'paused' }); return 'paused'; }
      const stage = STAGES[run.stage];
      const text = await writeUnitWithRetry(run, opts);
      const texts = { ...run.texts, [stage.id]: [...(run.texts[stage.id] ?? []), text] };
      let chapters = run.chapters;
      if (stage.id === 'outline') {
        chapters = parseChapters(text).slice(0, bookLengthSpec(run.length).maxChapters);
        if (chapters.length === 0) throw new Error('The outline has no chapter list. Run it again to retry.');
      }
      const lastUnit = !stage.perChapter || run.unit + 1 >= chapters.length;
      patch({ texts, chapters, stage: lastUnit ? run.stage + 1 : run.stage, unit: lastUnit ? 0 : run.unit + 1 });
      if (lastUnit) await saveDoc({ ...run, texts, chapters }, stage.doc, stage.perChapter ? joinChapters({ ...run, texts, chapters }, stage.id) : text);
    }
    const done = get();
    if (done) await saveDoc(done, PUBLISHED_DOC, `# ${done.title}\n\n${joinChapters(done, 'revision2')}`);
    patch({ status: 'done' });
    return 'done';
  } catch (e) {
    patch({ status: 'failed', error: String((e as Error)?.message || e) });
    return 'failed';
  } finally {
    driving.delete(id); stopped.delete(id);
  }
}
