/**
 * A run journal for a team: it caches each member turn by a stable key and saves each tool receipt and checkpoint as
 * it happens. A resumed run uses the same journal, so a completed turn (and the external action inside it) is read
 * from the journal instead of being done again. Pure data plus an optional onChange callback; the runner saves it.
 */
import type { Finding, TeamCheckpoint, TeamDeliverable, TeamPhase, TeamReceipt, TranscriptEntry, WorkstreamSummary } from './types';

export interface RunJournalSnapshot {
  steps: Record<string, string>;
  receipts: TeamReceipt[];
  checkpoint: TeamCheckpoint;
}

export interface RunJournalOptions {
  steps?: Record<string, string>;
  receipts?: TeamReceipt[];
  checkpoint?: Partial<TeamCheckpoint>;
  modelId?: string;
  onCheckpoint?: (snapshot: RunJournalSnapshot) => void;
}

export interface RunJournal {
  run(key: string, work: () => Promise<string>): Promise<string>;
  hasStep(key: string): boolean;
  getStep(key: string): string | undefined;
  recordReceipt(receipt: TeamReceipt): boolean;
  receiptFor(key: string, argsHash: string): TeamReceipt | undefined;
  turnReceipts(prefix: string): TeamReceipt[];
  setPhase(phase: TeamPhase, patch?: Partial<TeamCheckpoint>): void;
  setActive(patch: { memberId?: string | null; tool?: string | null }): void;
  addEntry(entry: TranscriptEntry): void;
  setFindings(findings: Finding[], round?: number): void;
  setWorkstreams(items: WorkstreamSummary[]): void;
  setDeliverable(deliverable: TeamDeliverable): void;
  setError(error: string): void;
  snapshot(): RunJournalSnapshot;
}

const copyCheckpoint = (c: TeamCheckpoint): TeamCheckpoint => ({
  ...c,
  transcript: c.transcript.map((e) => ({ ...e })),
  findings: c.findings.map((f) => ({ ...f })),
  receipts: c.receipts.map((r) => ({ ...r })),
  ...(c.workstreams ? { workstreams: c.workstreams.map((w) => ({ ...w, dependsOn: [...w.dependsOn], files: [...w.files] })) } : {}),
});

const nowIso = (): string => new Date().toISOString();

/** Builds a journal, optionally from a saved snapshot. */
export function createRunJournal(options: RunJournalOptions = {}): RunJournal {
  const steps: Record<string, string> = { ...(options.steps ?? {}) };
  const receipts: TeamReceipt[] = (options.receipts ?? options.checkpoint?.receipts ?? []).map((r) => ({ ...r }));
  let checkpoint: TeamCheckpoint = {
    phase: 'idle',
    round: 0,
    transcript: [],
    findings: [],
    stepsDone: Object.keys(steps).length,
    updatedAt: nowIso(),
    ...(options.modelId ? { activeModel: options.modelId } : {}),
    ...options.checkpoint,
    receipts: receipts.map((r) => ({ ...r })),
  };
  checkpoint = copyCheckpoint(checkpoint);

  const snapshot = (): RunJournalSnapshot => ({
    steps: { ...steps },
    receipts: receipts.map((r) => ({ ...r })),
    checkpoint: copyCheckpoint(checkpoint),
  });
  const emit = (): void => { options.onCheckpoint?.(snapshot()); };
  const patch = (next: Partial<TeamCheckpoint>): void => {
    checkpoint = { ...checkpoint, ...next, updatedAt: nowIso() };
    emit();
  };

  return {
    async run(key, work) {
      if (Object.prototype.hasOwnProperty.call(steps, key)) return steps[key];
      const value = await work();
      steps[key] = value;
      checkpoint = { ...checkpoint, stepsDone: Object.keys(steps).length, updatedAt: nowIso() };
      emit();
      return value;
    },
    hasStep: (key) => Object.prototype.hasOwnProperty.call(steps, key),
    getStep: (key) => steps[key],
    recordReceipt(receipt) {
      if (receipts.some((r) => r.key === receipt.key)) return false;
      receipts.push({ ...receipt });
      checkpoint = { ...checkpoint, receipts: receipts.map((r) => ({ ...r })), updatedAt: nowIso() };
      emit();
      return true;
    },
    receiptFor: (key, hash) => receipts.find((r) => r.key === key && r.argsHash === hash && r.status === 'ok'),
    turnReceipts: (prefix) => receipts.filter((r) => r.key.startsWith(prefix)),
    setPhase: (phase, extra = {}) => patch({ ...extra, phase }),
    setActive(p) {
      const next: Partial<TeamCheckpoint> = { ...checkpoint };
      if ('memberId' in p) next.activeMemberId = p.memberId ?? undefined;
      if ('tool' in p) next.activeTool = p.tool ?? undefined;
      patch(next);
    },
    addEntry(entry) {
      checkpoint = { ...checkpoint, transcript: [...checkpoint.transcript, { ...entry }], updatedAt: nowIso() };
      emit();
    },
    setFindings(findings, round) {
      patch({
        findings: findings.map((f) => ({ ...f })),
        ...(round === undefined ? {} : { round }),
      });
    },
    setWorkstreams(items) {
      patch({ workstreams: items.map((w) => ({ ...w, dependsOn: [...w.dependsOn], files: [...w.files] })) });
    },
    setDeliverable(deliverable) { patch({ deliverable }); },
    setError(error) { patch({ error, phase: 'failed' }); },
    snapshot,
  };
}

/** True when a saved checkpoint shows the app closed in the middle of the run. */
export function isInterruptedTeamRun(running: boolean | undefined, checkpoint: TeamCheckpoint | undefined): boolean {
  return running === true || !!checkpoint && (checkpoint.phase === 'thinking' || checkpoint.phase === 'running');
}
