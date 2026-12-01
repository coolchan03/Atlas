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
}

export interface UnitResult {
  summary?: string;
  /** Plain reason this document could not be done; the run carries on with the next one. */
  error?: string;
  /** Figures in the summary that are not in the document: the person is told to check them. */
  unverified?: string[];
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
  overview?: string;
  conversationId: string;
  progressMessageId: string;
  startedAt: number;
}

/** How a run asks the model (one call), reads a document, and says what happened. The service supplies these; tests supply fakes. */
export interface RunDeps {
  ask: (system: string, user: string, label: string) => Promise<string>;
  readText: (unit: LongUnit) => Promise<string>;
  /** Called with the new state after every document. */
  save: (job: LongJob) => void;
  /** True when the person paused or cancelled: the run stops before the next model call. */
  shouldStop: () => boolean;
  /** Characters one prompt may use (from the model's memory). */
  budget: number;
}
