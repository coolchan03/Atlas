/**
 * What the screens call. It owns the one running study job, its stop flag and its progress, so the View holds no job state of its
 * own: it shows `useKnowledgeStatus` and dispatches intents here. Everything real is in the services (documents, study, cycles,
 * exchange); this only coordinates them.
 */
import { autoBackup, listBackups, restoreBackup, allReportsMarkdown } from './backups';
import { create } from 'zustand';
import { closeInterruptedCycles, addReview, searchFindings, type Query } from './cycles';
import { importPdf, listDocuments, removeDocument } from './documents';
import { studyDocument, type StudyProgress } from './study';
import { createExport, applyImport, previewImport, transferHistory, type ExportOptions, type ImportReport } from './exchange';
import { evaluateAgent, listProfiles } from './agents';
import { AUDIT_LIMIT, backlogSize, runAudit, type AuditResult } from './audit';
import { measureReviewer, reviewerHistory, tryChange, type ChangeVerdict, type HistoryRecord } from './goldSet';
import type { ReviewerId } from './panel';
import { useReviewerPrompts } from './reviewerPrompts';
import { modelAsker } from './model';
import type { CycleReport } from './schema';

export interface KnowledgeStatus {
  running: string | null;
  progress: StudyProgress | null;
  lastReport: CycleReport | null;
  lastError: string | null;
  /** The expert whose findings are being re-read against the original text, and what the last such review found. */
  auditing: string | null;
  lastAudit: (AuditResult & { agentId: string; left: number }) | null;
  /** True while the reviewer is being scored on the cases with known answers, and the last score. */
  testingReviewer: boolean;
  lastReviewerTest: HistoryRecord | null;
  /** Every scoring so far, oldest first, so a change to a model or a prompt can be compared with before. */
  reviewerRuns: HistoryRecord[];
  /** The last changed set of reviewer instructions that was tried, with whether it beat the current ones. */
  lastChange: (ChangeVerdict & { systems: Record<ReviewerId, string> }) | null;
  /** Bumped whenever stored knowledge changes, so open screens reload. */
  version: number;
}
export const useKnowledgeStatus = create<KnowledgeStatus>(() => ({ running: null, progress: null, lastReport: null, lastError: null, auditing: null, lastAudit: null, testingReviewer: false, lastReviewerTest: null, reviewerRuns: [], lastChange: null, version: 0 }));
const patch = (p: Partial<KnowledgeStatus>) => useKnowledgeStatus.setState(p);
const bump = () => useKnowledgeStatus.setState((s) => ({ version: s.version + 1 }));

let stopRequested = false;

/** Call once at app start: closes any cycle a killed app left open. @public */
export async function recoverKnowledge(): Promise<number> {
  const closed = await closeInterruptedCycles();
  if (closed) bump();
  return closed;
}

export async function addPdfs(files: Array<{ uri: string; name: string }>, agentId?: string): Promise<{ added: number; duplicates: number; failed: string[] }> {
  const out = { added: 0, duplicates: 0, failed: [] as string[] };
  for (const f of files) {
    try {
      const r = await importPdf({ uri: f.uri, name: f.name, agentId });
      if (r.duplicate) out.duplicates++; else out.added++;
    } catch (e: any) { out.failed.push(`${f.name}: ${String(e?.message || e)}`); }
  }
  bump();
  return out;
}

/** Starts (or resumes) studying a document. One job at a time; a second request is refused with a clear message. */
export async function startStudy(sourceId: string, agentId?: string): Promise<void> {
  const busy = useKnowledgeStatus.getState();
  if (busy.running) throw new Error('Another document is being studied. Pause it first.');
  if (busy.auditing || busy.testingReviewer) throw new Error('The reviewers are working. Stop them or wait, then study.');
  stopRequested = false;
  patch({ running: sourceId, lastError: null, progress: null });
  try {
    const out = await studyDocument(sourceId, { agentId, shouldStop: () => stopRequested, onProgress: (p) => { patch({ progress: p }); } });
    patch({ lastReport: out.report });
  } catch (e: any) {
    if (String(e?.message) !== 'stopped') patch({ lastError: String(e?.message || e) }); // Stop is not a failure
  } finally {
    patch({ running: null });
    bump();
    autoBackup().catch(() => undefined); // a daily copy of everything learned, kept in the app's storage
  }
}

export const pauseStudy = (): void => { stopRequested = true; };

/**
 * Re-reads a batch of an expert's findings against the ORIGINAL text, strictly: the ones picked by the 1-in-50 sample (more of the risky
 * ones) and the oldest unreviewed ones. Approves what two independent reads support, sends the rest to review, and rejects only what
 * two reads both find unsupported. Run again to work through more of the pile.
 */
/**
 * Scores the judge and manager on ten cases whose right answers are known (about 24 questions to the model), and keeps the score in the
 * history, so a change to how they review can be compared with before. One run: the score is a measurement, not a verdict.
 */
/** Loads the past scorings (the card calls this when it opens). */
export async function loadReviewerRuns(): Promise<void> { patch({ reviewerRuns: await reviewerHistory() }); }

/**
 * Tries a changed set of reviewer instructions against the current ones on the ten known cases (the current ones are scored again each time,
 * so both are measured on the same model today). Nothing is kept: the person decides after seeing whether it was really better.
 */
export async function tryReviewerChange(systems: Record<ReviewerId, string>, runs: 1 | 2): Promise<void> {
  const s = useKnowledgeStatus.getState();
  if (s.running || s.auditing || s.testingReviewer) throw new Error('Something else is being reviewed. Wait for it to finish.');
  stopRequested = false;
  patch({ testingReviewer: true, lastError: null, lastChange: null });
  try {
    const verdict = await tryChange({ ask: modelAsker(() => stopRequested), label: 'changed instructions', systems, runs });
    patch({ lastChange: { ...verdict, systems }, reviewerRuns: await reviewerHistory() });
  } catch (e: any) {
    if (String(e?.message) !== 'stopped') patch({ lastError: String(e?.message || e) }); // Stop is not a failure
  } finally {
    patch({ testingReviewer: false });
  }
}

/** Keeps a tried set of instructions: every audit uses it from now on. */
export const keepReviewerPrompts = (systems: Record<ReviewerId, string>): void => { useReviewerPrompts.getState().keep(systems); patch({ lastChange: null }); };
/** Puts the built-in instructions back. */
export const resetReviewerPrompts = (): void => { useReviewerPrompts.getState().reset(); patch({ lastChange: null }); };

export async function testReviewer(): Promise<void> {
  const s = useKnowledgeStatus.getState();
  if (s.running || s.auditing || s.testingReviewer) throw new Error('Something else is being reviewed. Wait for it to finish.');
  stopRequested = false;
  patch({ testingReviewer: true, lastError: null });
  try {
    const { record } = await measureReviewer({ ask: modelAsker(() => stopRequested), label: 'current', runs: 1 });
    patch({ lastReviewerTest: record, reviewerRuns: await reviewerHistory() });
  } catch (e: any) {
    if (String(e?.message) !== 'stopped') patch({ lastError: String(e?.message || e) }); // Stop is not a failure
  } finally {
    patch({ testingReviewer: false });
  }
}

export async function reviewBacklog(agentId: string): Promise<void> {
  if (useKnowledgeStatus.getState().running || useKnowledgeStatus.getState().auditing) throw new Error('Something else is being reviewed. Wait for it to finish.');
  stopRequested = false;
  patch({ auditing: agentId, lastError: null });
  try {
    const result = await runAudit(agentId, { ask: modelAsker(() => stopRequested), limit: AUDIT_LIMIT, strict: true });
    patch({ lastAudit: { ...result, agentId, left: await backlogSize(agentId) } });
  } catch (e: any) {
    if (String(e?.message) !== 'stopped') patch({ lastError: String(e?.message || e) }); // Stop is not a failure
  } finally {
    patch({ auditing: null });
    bump();
  }
}

export async function deleteDocument(sourceId: string): Promise<number> {
  const { erasedFindings } = await removeDocument(sourceId);
  bump();
  return erasedFindings;
}

/** A person's own decision on a finding: it counts as both reviews, recorded as theirs. */
export async function decide(recordId: string, decision: 'approved' | 'rejected', reason = 'Decided by you.'): Promise<void> {
  await addReview({ recordId, role: 'judge', decision, reason, by: 'person' });
  await addReview({ recordId, role: 'manager', decision, reason, by: 'person' });
  bump();
}

export { listBackups, autoBackup, restoreBackup, allReportsMarkdown };
export async function exportKnowledge(opts: ExportOptions) { const r = await createExport(opts); bump(); return r; }
export async function previewPackage(path: string): Promise<ImportReport> { return previewImport(path); }
export async function importPackage(path: string): Promise<ImportReport> { const r = await applyImport(path); bump(); return r; }

export async function snapshotFor(query: Query) { return searchFindings(query); }
export { listProfiles, listDocuments, transferHistory, evaluateAgent };
