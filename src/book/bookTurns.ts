/* eslint-disable max-params, complexity -- Writer revisions and Final Editor rechecks keep their safety checks together. */
/**
 * Turn 2, the Writer, and Turn 3, the Final Editor. The Writer edits only against stored finding ids, makes a new
 * version, shows a readable diff and never changes locked passages. The Final Editor rechecks every finding against
 * the changed text, factual and continuity checks, voice, checklist results, chapter order and formatting, sends at
 * most two correction cycles back to the Writer and leaves any remaining issue visible for review. Older drafts stay.
 */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { manuscriptFromChapters, manuscriptText, type BookBrief, type Manuscript } from './manuscript';
import type { CriticFinding, CriticRunState } from './literaryCritic';
import { evaluateChecklist } from './writingChecklist';
import { stripThinkingRemnants } from './bookTextClean';

export interface WriterEdit { findingId: string; paragraphId: string; newText: string }
export interface WriterConflict { findingId: string; reason: string }
export interface WriterRevision {
  edits: WriterEdit[];
  conflicts?: WriterConflict[];
  notes?: string;
}
export interface WriterFindingResult { findingId: string; status: 'addressed' | 'conflict' | 'unaddressed'; detail: string; paragraphId?: string }
export interface DiffEntry { paragraphId: string; chapterIndex: number; removed: string; added: string }
export interface WriterTurnResult {
  manuscript: Manuscript;
  previousVersionId: string;
  changedParagraphIds: string[];
  untouchedParagraphIds: string[];
  diff: DiffEntry[];
  readableDiff: string;
  findingResults: WriterFindingResult[];
  findings: CriticFinding[];
  affectedContinuity: string[];
  complete: boolean;
  notes: string;
}
export type Writer = (input: { frozen: Manuscript; findings: CriticFinding[]; lockedParagraphIds: string[]; prompt: string; brief?: BookBrief }) => Promise<WriterRevision> | WriterRevision;

export const WRITER_PROMPT = [
  'You are the Writer. Address each finding id with the smallest useful change to its paragraph.',
  'Never change locked passages. If a finding conflicts with a locked passage or a fact in the book brief, report a conflict.',
  'Keep chapter order, chapter titles and paragraph structure. Return edits keyed by finding id and paragraph id.',
  'Keep the author’s voice and do not rewrite the whole book.',
].join(' ');

function isLocked(manuscript: Manuscript, paragraphId: string, lockedParagraphIds: readonly string[], brief?: BookBrief): boolean {
  if (lockedParagraphIds.includes(paragraphId)) return true;
  if (brief?.lockedParagraphIds?.includes(paragraphId)) return true;
  const paragraph = manuscript.paragraphs.find((p) => p.id === paragraphId);
  if (!paragraph) return false;
  const spans = [...(brief?.lockedPassages ?? []), ...(brief?.refrain ?? [])];
  return spans.some((span) => span && paragraph.text.includes(span));
}

/** Applies validated paragraph edits to a frozen manuscript and makes a new version. Pure. */
export function applyWriterRevision(input: {
  frozen: Manuscript;
  findings: readonly CriticFinding[];
  revision: WriterRevision;
  lockedParagraphIds?: readonly string[];
  brief?: BookBrief;
  versionLabel?: string;
}): WriterTurnResult {
  const { frozen, findings, revision } = input;
  const locked = input.lockedParagraphIds ?? [];
  const findingById = new Map(findings.map((f) => [f.id, f]));
  const paragraphs = new Map(frozen.paragraphs.map((p) => [p.id, p.text]));
  const changed = new Set<string>();
  const diff: DiffEntry[] = [];
  const results = new Map<string, WriterFindingResult>();
  const editsByFinding = new Map<string, WriterEdit[]>();
  for (const edit of revision.edits ?? []) {
    if (!findingById.has(edit.findingId)) {
      results.set(`invalid-${edit.findingId}`, { findingId: edit.findingId, status: 'unaddressed', detail: 'The edit does not match a stored finding id, so it was not applied.' });
      continue;
    }
    const old = paragraphs.get(edit.paragraphId);
    if (old === undefined) {
      results.set(edit.findingId, { findingId: edit.findingId, status: 'unaddressed', detail: `The paragraph ${edit.paragraphId} does not exist.`, paragraphId: edit.paragraphId });
      continue;
    }
    const nextText = stripThinkingRemnants(String(edit.newText ?? '')).trim();
    if (!nextText) {
      results.set(edit.findingId, { findingId: edit.findingId, status: 'unaddressed', detail: 'The edit produced empty text, so it was not applied.', paragraphId: edit.paragraphId });
      continue;
    }
    if (isLocked(frozen, edit.paragraphId, locked, input.brief)) {
      results.set(edit.findingId, { findingId: edit.findingId, status: 'conflict', detail: `The paragraph ${edit.paragraphId} is locked. The original text was kept.`, paragraphId: edit.paragraphId });
      continue;
    }
    editsByFinding.set(edit.findingId, [...(editsByFinding.get(edit.findingId) ?? []), edit]);
    const current = paragraphs.get(edit.paragraphId)!;
    if (normalize(current) !== normalize(nextText)) {
      if (!changed.has(edit.paragraphId)) diff.push({ paragraphId: edit.paragraphId, chapterIndex: frozen.paragraphs.find((p) => p.id === edit.paragraphId)?.chapterIndex ?? 0, removed: current, added: nextText });
      else {
        const entry = diff.find((d) => d.paragraphId === edit.paragraphId);
        if (entry) entry.added = nextText;
      }
      paragraphs.set(edit.paragraphId, nextText);
      changed.add(edit.paragraphId);
    }
  }
  for (const conflict of revision.conflicts ?? []) {
    if (!findingById.has(conflict.findingId)) continue;
    results.set(conflict.findingId, { findingId: conflict.findingId, status: 'conflict', detail: conflict.reason || 'The Writer reported a conflict with a locked passage or fact.' });
  }
  for (const finding of findings) {
    if (results.has(finding.id)) continue;
    if (editsByFinding.has(finding.id) && changed.size > 0) {
      const edits = editsByFinding.get(finding.id)!;
      const applied = edits.some((edit) => changed.has(edit.paragraphId));
      if (applied) results.set(finding.id, { findingId: finding.id, status: 'addressed', detail: `Revised ${[...new Set(edits.map((e) => e.paragraphId))].join(', ')}.`, paragraphId: edits[0]?.paragraphId });
      else results.set(finding.id, { findingId: finding.id, status: 'unaddressed', detail: 'The proposed text was the same as the frozen text.', paragraphId: edits[0]?.paragraphId });
    } else {
      results.set(finding.id, { findingId: finding.id, status: 'unaddressed', detail: 'The Writer did not address this finding.', paragraphId: finding.paragraphId });
    }
  }
  const chapters = frozen.chapters.map((chapter, chapterIndex) => ({
    title: chapter.title,
    paragraphs: frozen.paragraphs.filter((p) => p.chapterIndex === chapterIndex).map((p) => paragraphs.get(p.id) ?? p.text),
  }));
  const manuscript = changed.size > 0 ? manuscriptFromChapters(frozen.title, chapters, input.versionLabel ?? `v${countVersions(frozen.versionId) + 1}`) : frozen;
  const changedParagraphIds = [...changed];
  const untouchedParagraphIds = frozen.paragraphs.filter((p) => !changed.has(p.id)).map((p) => p.id);
  const readableDiff = [
    `--- ${frozen.versionId}`, `+++ ${manuscript.versionId}`,
    ...diff.flatMap((entry) => [`@@ ${entry.paragraphId} @@`, `- ${entry.removed}`, `+ ${entry.added}`]),
  ].join('\n');
  const changedText = diff.map((entry) => entry.added).join(' ').toLowerCase();
  const wordsOf = (value: string): string[] => value.toLowerCase().match(/[a-z0-9]{4,}/g) ?? [];
  const changedWords = new Set(wordsOf(changedText));
  const overlaps = (value: string): boolean => wordsOf(value).some((word) => changedWords.has(word));
  const affectedContinuity: string[] = [];
  for (const fact of input.brief?.timeline ?? []) if (overlaps(fact.fact)) affectedContinuity.push(`timeline:${fact.id}`);
  for (const location of input.brief?.locations ?? []) if (changedText.includes(location.toLowerCase())) affectedContinuity.push(`location:${location}`);
  for (const [character, knowledge] of Object.entries(input.brief?.characterKnowledge ?? {})) if (overlaps(character) || overlaps(knowledge)) affectedContinuity.push(`character:${character}`);
  for (const promise of input.brief?.promises ?? []) if (overlaps(promise)) affectedContinuity.push(`promise:${promise}`);
  const findingResults = [...results.values()];
  const findingsOut = findings.map((finding) => {
    const result = results.get(finding.id);
    return { ...finding, status: result?.status === 'addressed' ? 'addressed' as const : 'unresolved' as const };
  });
  const invalid = findingResults.some((r) => r.findingId.startsWith('invalid-'));
  return {
    manuscript, previousVersionId: frozen.versionId, changedParagraphIds, untouchedParagraphIds, diff, readableDiff,
    findingResults, findings: findingsOut, affectedContinuity, complete: !invalid && findingResults.every((r) => r.status === 'addressed'), notes: revision.notes ?? '',
  };
}

const normalize = (text: string): string => String(text ?? '').replace(/\s+/g, ' ').trim();

function countVersions(versionId: string): number {
  const match = /-v(\d+)-/.exec(versionId) ?? /^v(\d+)-/.exec(versionId);
  return match ? Number(match[1]) : 1;
}

/** Runs Turn 2 once with the supplied Writer. Findings without a valid edit or explicit conflict stay unresolved. */
export async function runWriterTurn(input: {
  frozen: Manuscript;
  findings: readonly CriticFinding[];
  brief?: BookBrief;
  lockedParagraphIds?: readonly string[];
  writer: Writer;
  versionLabel?: string;
}): Promise<WriterTurnResult> {
  const locked = [...new Set([...(input.lockedParagraphIds ?? []), ...(input.brief?.lockedParagraphIds ?? [])])];
  const revision = await input.writer({
    frozen: input.frozen, findings: [...input.findings], lockedParagraphIds: locked, prompt: WRITER_PROMPT, brief: input.brief,
  });
  return applyWriterRevision({ frozen: input.frozen, findings: input.findings, revision, lockedParagraphIds: locked, brief: input.brief, versionLabel: input.versionLabel });
}

export interface FinalCheck { id: string; label: string; ok: boolean; detail: string }
export interface FinalEditorReport {
  status: 'approved' | 'needs-review' | 'blocked';
  manuscript: Manuscript;
  versions: Array<{ versionId: string; label: string; manuscript: Manuscript }>;
  findingResults: Array<{ findingId: string; status: 'addressed' | 'open' | 'unresolved'; detail: string }>;
  checklistReports: Array<{ cycle: number; report: ReturnType<typeof evaluateChecklist> }>;
  checks: FinalCheck[];
  correctionCycles: number;
  unresolvedFindingIds: string[];
  summary: string;
}

export interface FinalEditorOptions {
  original: Manuscript;
  originalFindings: readonly CriticFinding[];
  brief?: BookBrief;
  writerResult: WriterTurnResult;
  writer: Writer;
  lockedParagraphIds?: readonly string[];
  preserve?: readonly string[];
  verifyFinding?: (finding: CriticFinding, manuscript: Manuscript) => { addressed: boolean; detail: string };
  extraChecks?: (manuscript: Manuscript) => FinalCheck[];
  maxCorrectionCycles?: number;
  signal?: AbortSignal;
}

function defaultVerifyFinding(finding: CriticFinding, manuscript: Manuscript): { addressed: boolean; detail: string } {
  const paragraph = manuscript.paragraphs.find((p) => p.id === finding.paragraphId);
  if (!paragraph) return { addressed: false, detail: `The paragraph ${finding.paragraphId} is missing.` };
  if (normalize(paragraph.text).includes(finding.evidence)) return { addressed: false, detail: `The evidence "${finding.evidence}" is still in ${finding.paragraphId}.` };
  const relatedOpen = finding.relatedPassages.find((related) => {
    const other = manuscript.paragraphs.find((p) => p.id === related.paragraphId);
    return !other || normalize(other.text).includes(related.evidence);
  });
  if (relatedOpen) return { addressed: false, detail: `The related passage in ${relatedOpen.paragraphId} still carries the conflict.` };
  return { addressed: true, detail: `The evidence is gone from ${finding.paragraphId} and the related passage was checked.` };
}

function checklistContext(brief?: BookBrief) {
  return { genre: brief?.genre ?? 'fiction' as const };
}

function structuralChecks(original: Manuscript, current: Manuscript, locked: readonly string[], preserve: readonly string[]): FinalCheck[] {
  const checks: FinalCheck[] = [];
  checks.push({
    id: 'chapter-order', label: 'Chapter order and headings', ok: current.chapters.length === original.chapters.length && original.chapters.every((chapter, i) => chapter.title === current.chapters[i]?.title),
    detail: current.chapters.map((chapter) => chapter.title).join(' / '),
  });
  checks.push({
    id: 'all-chapters', label: 'Every chapter and paragraph remains', ok: original.paragraphs.length === current.paragraphs.length && current.chapters.every((chapter) => chapter.paragraphs.length > 0 && chapter.paragraphs.every((p) => p.trim().length > 0)),
    detail: `${current.chapters.length} chapter(s), ${current.paragraphs.length} paragraph(s).`,
  });
  const lockedOk = locked.every((id) => {
    const before = original.paragraphs.find((p) => p.id === id)?.text;
    const after = current.paragraphs.find((p) => p.id === id)?.text;
    return before === after;
  });
  checks.push({ id: 'locked-passages', label: 'Locked passages are unchanged', ok: lockedOk, detail: lockedOk ? 'All locked passages match the frozen version.' : 'A locked passage changed.' });
  const preserveOk = preserve.every((span) => current.paragraphs.some((p) => p.text.includes(span)));
  checks.push({ id: 'quotes-and-refrains', label: 'Quotes and deliberate refrains are kept', ok: preserveOk, detail: preserveOk ? 'All preserved quotes and refrains remain.' : 'A preserved quote or refrain is missing.' });
  const lastAfter = current.paragraphs[current.paragraphs.length - 1]?.text;
  checks.push({ id: 'final-chapter', label: 'The final chapter is present', ok: !!lastAfter && lastAfter.trim().length > 0, detail: lastAfter ? `Last paragraph: ${current.paragraphs[current.paragraphs.length - 1].id}` : 'The last paragraph is missing.' });
  return checks;
}

/** Turn 3. Rechecks findings independently and sends at most maxCorrectionCycles corrections back to the Writer. */
export async function runFinalEditor(options: FinalEditorOptions): Promise<FinalEditorReport> {
  const { original, originalFindings, brief, writer } = options;
  const locked = [...new Set([...(options.lockedParagraphIds ?? []), ...(brief?.lockedParagraphIds ?? [])])];
  const preserve = [...(options.preserve ?? []), ...(brief?.refrain ?? [])];
  const maxCycles = Math.max(0, Math.min(2, options.maxCorrectionCycles ?? 2));
  const versions: FinalEditorReport['versions'] = [
    { versionId: original.versionId, label: 'Frozen manuscript', manuscript: original },
    { versionId: options.writerResult.manuscript.versionId, label: 'Writer revision', manuscript: options.writerResult.manuscript },
  ];
  let current = options.writerResult.manuscript;
  let cycle = 0;
  let report: FinalEditorReport | null = null;
  while (cycle <= maxCycles) {
    if (options.signal?.aborted) {
      return {
        status: 'blocked', manuscript: current, versions, findingResults: [], checklistReports: [], checks: [{ id: 'cancelled', label: 'Run state', ok: false, detail: 'The Final Editor stopped before finishing. Saved versions are kept.' }],
        correctionCycles: cycle, unresolvedFindingIds: originalFindings.map((f) => f.id), summary: 'Stopped before review finished. All drafts are kept.',
      };
    }
    const verify = options.verifyFinding ?? defaultVerifyFinding;
    const findingResults = originalFindings.map((finding) => {
      const verdict = verify(finding, current);
      return { findingId: finding.id, status: verdict.addressed ? 'addressed' as const : 'unresolved' as const, detail: verdict.detail };
    });
    const checklist = evaluateChecklist(manuscriptText(current), {
      context: checklistContext(brief),
      lockedPassages: brief?.lockedPassages ?? [],
      preserve: [...preserve, ...(brief?.lockedPassages ?? [])],
    });
    const checks: FinalCheck[] = [
      ...structuralChecks(original, current, locked, preserve),
      ...(options.extraChecks ? options.extraChecks(current) : []),
      ...checklist.results.map((result) => ({
        id: `checklist:${result.checkId}`, label: `Checklist ${result.checkId}: ${result.title}`,
        ok: result.status === 'clear' || result.status === 'justified-exception' || result.status === 'inapplicable',
        detail: `${result.status}: ${result.detail}`,
      })),
    ];
    const unresolvedFindingIds = findingResults.filter((r) => r.status !== 'addressed').map((r) => r.findingId);
    const failedChecks = checks.filter((check) => !check.ok);
    const approved = unresolvedFindingIds.length === 0 && failedChecks.length === 0;
    const checklistReports: FinalEditorReport['checklistReports'] = [...(report?.checklistReports ?? []), { cycle, report: checklist }];
    report = {
      status: approved ? 'approved' : 'needs-review',
      manuscript: current, versions, findingResults, checklistReports, checks, correctionCycles: cycle, unresolvedFindingIds,
      summary: approved
        ? `Approved after ${cycle} correction cycle(s). All ${originalFindings.length} finding(s) are addressed and every check passes.`
        : `Not approved after ${cycle} correction cycle(s). Open findings: ${unresolvedFindingIds.join(', ') || 'none'}. Failed checks: ${failedChecks.map((c) => c.id).join(', ') || 'none'}.`,
    };
    if (approved) return report;
    if (cycle >= maxCycles) return report;
    // Send unresolved findings and checklist findings back to the Writer; never loop more than two times.
    const pendingFindings: CriticFinding[] = originalFindings
      .filter((f) => unresolvedFindingIds.includes(f.id))
      .map((f) => ({ ...f, status: 'open' as const }));
    for (const result of checklist.results.filter((r) => r.status === 'finding')) {
      result.matches.slice(0, 3).forEach((match, index) => {
        const matched = match.matched || '';
        if (!matched) return;
        const paragraph = current.paragraphs.find((p) => p.text.includes(matched));
        if (!paragraph) return;
        pendingFindings.push({
          id: `CHECK-${cycle + 1}-${result.checkId}-${index + 1}`, severity: 'major', kind: `checklist:${result.checkId}`, manuscriptVersion: current.versionId,
          paragraphId: paragraph.id, chapterIndex: paragraph.chapterIndex, evidence: matched,
          readerImpact: result.detail, requiredChange: `Fix checklist item ${result.checkId}: ${result.title}.`, relatedPassages: [], status: 'open', source: 'built-in',
        });
      });
    }
    const revision = await writer({ frozen: current, findings: pendingFindings, lockedParagraphIds: locked, prompt: WRITER_PROMPT, brief });
    const applied = applyWriterRevision({ frozen: current, findings: pendingFindings, revision, lockedParagraphIds: locked, brief, versionLabel: `v${versions.length + 1}` });
    cycle += 1;
    versions.push({ versionId: applied.manuscript.versionId, label: `Correction cycle ${cycle}`, manuscript: applied.manuscript });
    // A correction that changes nothing cannot pass the next recheck; the loop stops at the cap.
    current = applied.manuscript;
  }
  return report!;
}

export interface BookTurnProjectState {
  projectId: string;
  original?: Manuscript;
  criticState?: CriticRunState;
  writerState?: WriterTurnResult;
  editorReport?: FinalEditorReport;
  updatedAt: number;
}

interface BookTurnStoreState {
  projects: Record<string, BookTurnProjectState>;
  save: (projectId: string, patch: Partial<BookTurnProjectState>) => void;
  clear: (projectId: string) => void;
}

/** Saves critic, writer and editor state with the book project so a run survives an app restart. */
export const useBookTurns = create<BookTurnStoreState>()(persist((set) => ({
  projects: {},
  save: (projectId, patch) => set((state) => ({
    projects: { ...state.projects, [projectId]: { ...(state.projects[projectId] ?? { projectId, updatedAt: Date.now() }), ...patch, projectId, updatedAt: Date.now() } },
  })),
  clear: (projectId) => set((state) => {
    const next = { ...state.projects };
    delete next[projectId];
    return { projects: next };
  }),
}), {
  name: 'atlas-book-turns',
  storage: createJSONStorage(() => AsyncStorage),
  partialize: (state) => ({ projects: state.projects }),
}));
