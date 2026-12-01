/**
 * A long run: one instruction done over many documents, one document at a time, without the person being there. The state is plain data,
 * saved after every document, so a closed app or a crash loses at most the document being read. Document text is kept in files (a set of
 * statutes is megabytes: too much for the settings store), the store holds only what the screen and the chat need.
 */
export interface LongUnit {
  id: string;
  name: string;
  /** Where the text is kept on the phone. */
  path: string;
  chars: number;
  /** 'file': read from this path when its turn comes (a folder run), not copied up front. Otherwise the text was saved with the run. */
  origin?: 'file';
}

export interface UnitResult {
  summary?: string;
  /** Plain reason this document could not be done; the run carries on with the next one. */
  error?: string;
  /** Figures in the summary that are not in the document: the person is told to check them. */
  unverified?: string[];
  /** Quoted phrases that were not in the document and were taken out of the summary. */
  droppedQuotes?: number;
  /** Other documents of the run that this one names (a case that cites a statute). Found by code, not by the AI. */
  cites?: string[];
  /** The file could not be opened (moved, no access any more). Resuming or retrying tries it again. */
  unreadable?: true;
  /** Milliseconds this document took, so the screen can say how long the rest will take. */
  ms?: number;
  /** The result of checking this summary against its document (the Review button). */
  review?: { ok: boolean; note: string };
}

export type LongStatus = 'running' | 'paused' | 'done' | 'cancelled';

export interface LongJob {
  id: string;
  instruction: string;
  units: LongUnit[];
  results: Record<string, UnitResult>;
  /** Units already written into the chat, so a resumed run never posts one twice. */
  posted: string[];
  status: LongStatus;
  /** Why it is not running, when that needs saying ("Paused when the app was closed"). */
  note?: string;
  /** Every time the person changed course while it ran, newest last. */
  history?: Array<{ at: number; text: string }>;
  /** The folder this run reads from, when it is a folder run. */
  folder?: string;
  /** Where the finished report was saved (a Word file, with a Markdown copy beside it). */
  reportPath?: string;
  overview?: string;
  /** Where the documents disagree, repeat each other, or depend on each other. */
  conflicts?: string;
  /** Hard terms from the summaries, in plain words. */
  glossary?: string;
  conversationId: string;
  progressMessageId: string;
  startedAt: number;
}

/** How a run asks the model (one call), reads a document, and says what happened. The service supplies these; tests supply fakes. */
export interface RunDeps {
  ask: (system: string, user: string, label: string) => Promise<string>;
  readText: (unit: LongUnit) => Promise<string>;
  /** Says what the run is doing now, for the screen ("Opening Smith v Jones"). Optional: the engine works without anyone watching. */
  onActivity?: (text: string, unitId?: string) => void;
  /** Called with the new state after every document. */
  save: (job: LongJob) => void;
  /** True when the person paused or cancelled: the run stops before the next model call. */
  shouldStop: () => boolean;
  /** Characters one prompt may use (from the model's memory). */
  budget: number;
}
