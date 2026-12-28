import type { LongToolReceipt } from './toolReceipts';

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
  /** Exact same picked text or file path as another item; never silently omitted. */
  duplicateOf?: string;
  /** 'file': read from this path when its turn comes (a folder run), not copied up front. Otherwise the text was saved with the run. */
  origin?: 'file';
}

export interface UnitResult {
  /** Explicitly retained when the run's task is changed after this result was produced. */
  instructionUsed?: string;
  summary?: string;
  /** Observed processing time for this attempt, used only for rough estimates. */
  elapsedMs?: number;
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
}

export type LongStatus = 'running' | 'paused' | 'done' | 'cancelled';

/** A durable artifact a context checkpoint refers to: the source document, its result or the shared ledger record. */
export type LongArtifactKind = 'document' | 'index' | 'result' | 'report';
export interface LongArtifactCitation {
  kind: LongArtifactKind;
  id: string;
  label: string;
  /** File path or ledger reference that lets a person find the full item. */
  location?: string;
}

/** A short summary kept for prompt context, with citations to the durable artifact it came from. */
export interface LongContextCheckpoint {
  id: string;
  unitId: string;
  createdAt: number;
  summary: string;
  /** True when the summary was shortened to fit the context budget; the full result stays in the run record. */
  truncated?: boolean;
  citations: LongArtifactCitation[];
}

export type LongMilestoneKind = 'started' | 'unit-done' | 'unit-failed' | 'pass-done' | 'paused' | 'done' | 'budget' | 'steering';
export interface LongMilestone {
  at: number;
  kind: LongMilestoneKind;
  /** Plain words for the person (for example "Finished policy.pdf"). */
  label: string;
}

/** Measured counters for one run. Tokens are estimated from characters (4 characters per token); work units are one per model call. */
export interface LongBudgetUsage {
  modelCalls: number;
  promptChars: number;
  completionChars: number;
  estimatedTokens: number;
  energyUnits: number;
}

export interface LongRunLimits {
  tokenBudget: number;
  energyUnits: number;
  maxModelCalls: number;
}

/** Bounded context and budget state kept with the run so a pause keeps its checkpoints and milestones. */
export interface LongContextState {
  checkpoints: LongContextCheckpoint[];
  /** Older checkpoints dropped from the prompt list; their results remain in `results`. */
  omittedCheckpoints: number;
  omittedCitations: LongArtifactCitation[];
  omittedCitationsTruncated?: number;
  milestones: LongMilestone[];
  omittedMilestones?: number;
  usage: LongBudgetUsage;
  limits: LongRunLimits;
}

export interface LongJob {
  id: string;
  /** Android device-encrypted, local inference only, without ordinary chat or exported copies. */
  privateRun?: boolean;
  /** Set when routing chose a hosted model for this run. Off means every model call stays on the phone. */
  routeRemote?: boolean;
  /** Pause between model calls if the configured battery threshold or heat guard is reached. */
  pauseOnPowerPressure?: boolean;
  instruction: string;
  /** New instructions waiting for the next safe checkpoint between documents or closing passes. */
  steering?: string[];
  /** Steering instructions already applied to prompts, newest last, bounded. */
  appliedSteering?: string[];
  /** A saved plan that has never started. It has no chat or model requirement yet. */
  savedDraft?: boolean;
  updatedAt?: number;
  units: LongUnit[];
  results: Record<string, UnitResult>;
  /** Units already written into the chat, so a resumed run never posts one twice. */
  posted: string[];
  status: LongStatus;
  /** Structured receipts for document reads and model calls, oldest first (bounded in the engine). */
  receipts?: LongToolReceipt[];
  /** Bounded prompt checkpoints, milestones and token/work budgets (audit AG-017). */
  context?: LongContextState;
  /** Actual driver activity and the most recent completed or active steps. */
  activity?: string;
  activityLog?: string[];
  /** Closing passes attempted, including those skipped for lack of usable summaries. */
  closingPasses?: Array<'overview' | 'conflicts' | 'glossary'>;
  /** Why it is not running, when that needs saying ("Paused when the app was closed"). */
  note?: string;
  /** The folder this run reads from, when it is a folder run. */
  folder?: string;
  /** Where the finished report was saved (a Word file, with a Markdown copy beside it). */
  reportPath?: string;
  overview?: string;
  /** Where the documents disagree, repeat each other, or depend on each other. */
  conflicts?: string;
  /** Hard terms from the summaries, in plain words. */
  glossary?: string;
  /** Source projects whose documents were copied into this run. */
  sourceProjectIds?: string[];
  conversationId: string;
  progressMessageId: string;
  startedAt: number;
}

/** How a run asks the model (one call), reads a document, and says what happened. The service supplies these; tests supply fakes. */
export interface RunDeps {
  ask: (system: string, user: string, label: string) => Promise<string>;
  readText: (unit: LongUnit) => Promise<string>;
  activity?: (label: string) => void;
  checkpoint?: (unitId: string) => import('../workflows/longText').DigestCheckpoint;
  /** Called with the new state after every document. */
  save: (job: LongJob) => void;
  /** Called with a document's full text once it is read, so a durable chunk index can be saved for later questions. */
  onSource?: (unit: LongUnit, source: string) => void | Promise<void>;
  /** True when the person paused or cancelled: the run stops before the next model call. */
  shouldStop: () => boolean;
  /** Takes queued steering instructions at a safe checkpoint. */
  takeSteering?: () => string[];
  /** Receives a structured receipt for each document read, model attempt and closing pass. */
  onReceipt?: (receipt: LongToolReceipt) => void;
  /** Characters one prompt may use (from the model's memory). */
  budget: number;
  /** Optional overrides for the token/work/call limits; tests use small values to prove the run stays bounded. */
  limits?: Partial<LongRunLimits>;
  /** Clock for milestones and checkpoints; defaults to Date.now. */
  now?: () => number;
}
