/**
 * Reviews an existing book with the three editorial turns already used for new books:
 * the Literary Critic reads all of it, the Writer applies only stored findings, and the Final
 * Editor rechecks and sends at most two correction cycles back to the Writer. The original
 * files stay unchanged; the revised book and a report are saved as new project documents.
 */
import { withScreenAwake } from '../atlasTools/runtimePower';
import { completeSmallTask } from '../services/engines';
import type { BookBrief, Manuscript } from './manuscript';
import {
  criticCanPassToWriter, runLiteraryCritic, type CriticRawFinding, type CriticReader, type CriticRunState,
} from './literaryCritic';
import {
  runFinalEditor, runWriterTurn, useBookTurns,
  type FinalEditorReport, type Writer, type WriterRevision, type WriterTurnResult,
} from './bookTurns';
import { stripThinkingRemnants } from './bookTextClean';
import { loadBookManuscript } from './bookSource';
import { batchedWriter, resumableCritique, retryingReader, unreadParts } from './resilientTurns';
import { recordEditorialRelease } from './editorialRelease';

export const BOOK_REVIEWED_DOC = 'Book - Reviewed.md';
/** A revised book that still has open Final Editor items. It never replaces the reviewed copy. */
export const BOOK_REVISED_DRAFT_DOC = 'Book - Revised draft.md';
export const BOOK_REVIEW_REPORT_DOC = 'Book - Review report.md';

const BUSY = 'The model is busy writing a chat answer. The review continues when it is free.';
const ask = (prompt: string): Promise<string> =>
  completeSmallTask([{ id: `book-review-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, role: 'user', content: prompt, timestamp: Date.now() }], BUSY);

/** Extracts the JSON object or array from a model reply, even with thinking wrappers or code fences around it. */
export function parseModelJson(value: string): unknown {
  const clean = stripThinkingRemnants(value).trim();
  if (!clean) throw new Error('The model returned an empty reply.');
  const unfenced = clean.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  try { return JSON.parse(unfenced); } catch { /* try the first JSON block inside the reply */ }
  const start = unfenced.search(/[[{]/);
  if (start < 0) throw new Error('The model did not return JSON.');
  for (let end = unfenced.length - 1; end > start; end -= 1) {
    const last = unfenced[end];
    if (last !== '}' && last !== ']') continue;
    try { return JSON.parse(unfenced.slice(start, end + 1)); } catch { /* keep looking for the end of the JSON block */ }
  }
  throw new Error('The model returned JSON that could not be read.');
}

function asFindingsList(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (value && typeof value === 'object' && Array.isArray((value as { findings?: unknown }).findings)) {
    return (value as { findings: unknown[] }).findings;
  }
  throw new Error('The model did not return a list of findings.');
}

function asWriterRevision(value: unknown): WriterRevision {
  if (!value || typeof value !== 'object') throw new Error('The model did not return Writer edits.');
  const raw = value as { edits?: unknown; conflicts?: unknown; notes?: unknown };
  const edits = Array.isArray(raw.edits)
    ? raw.edits.filter((item): item is Record<string, unknown> => !!item && typeof item === 'object').map((item) => ({
      findingId: String(item.findingId ?? ''),
      paragraphId: String(item.paragraphId ?? ''),
      newText: stripThinkingRemnants(String(item.newText ?? '')),
    }))
    : [];
  const conflicts = Array.isArray(raw.conflicts)
    ? raw.conflicts.filter((item): item is Record<string, unknown> => !!item && typeof item === 'object').map((item) => ({
      findingId: String(item.findingId ?? ''),
      reason: stripThinkingRemnants(String(item.reason ?? '')).trim(),
    }))
    : [];
  return { edits, conflicts, notes: typeof raw.notes === 'string' ? stripThinkingRemnants(raw.notes) : undefined };
}

/** A Critic reader backed by the app's active text model. It only returns the model's proposed JSON findings; the critic validates each one. */
export function criticReaderFromModel(): CriticReader {
  return async ({ chunk, manuscript, prompt }) => {
    const lines = chunk.paragraphIds.map((id) => {
      const paragraph = manuscript.paragraphs.find((p) => p.id === id);
      return `${id}: ${paragraph?.text ?? ''}`;
    });
    const text = await ask([
      prompt,
      'Return ONLY a JSON array. Each item must have: paragraphId (an id listed below), evidence (an exact quote from that paragraph),',
      'severity ("blocking", "major" or "minor"), kind, readerImpact and requiredChange. Include relatedPassages only when they point to another listed id.',
      'If there are no findings, return [].',
      '',
      ...lines,
    ].join('\n'));
    return asFindingsList(parseModelJson(text)) as CriticRawFinding[];
  };
}

/** A Writer backed by the app's active text model. It receives only stored findings and paragraph ids. */
export function writerFromModel(): Writer {
  return async ({ frozen, findings, lockedParagraphIds, prompt }) => {
    if (!findings.length) return { edits: [], conflicts: [] };
    const paragraphs = findings.map((finding) => {
      const paragraph = frozen.paragraphs.find((p) => p.id === finding.paragraphId);
      return `${finding.paragraphId}${lockedParagraphIds.includes(finding.paragraphId) ? ' (locked)' : ''}: ${paragraph?.text ?? ''}`;
    });
    const text = await ask([
      prompt,
      'Return ONLY a JSON object: {"edits":[{"findingId":"...","paragraphId":"...","newText":"..."}],"conflicts":[{"findingId":"...","reason":"..."}],"notes":"..."}.',
      'Give one edit per finding whose paragraph needs a change. If a finding cannot be applied because of a locked passage or a known fact, put it in conflicts instead.',
      '',
      'Findings:',
      JSON.stringify(findings.map((finding) => ({
        id: finding.id, paragraphId: finding.paragraphId, evidence: finding.evidence,
        readerImpact: finding.readerImpact, requiredChange: finding.requiredChange, kind: finding.kind,
      })), null, 2),
      '',
      'Paragraphs:',
      [...new Set(paragraphs)].join('\n'),
    ].join('\n'));
    return asWriterRevision(parseModelJson(text));
  };
}

function chapterMarkdown(manuscript: Manuscript): string {
  const title = stripThinkingRemnants(manuscript.title).trim() || 'Untitled book';
  const chapters = manuscript.chapters.map((chapter) => [
    `## ${stripThinkingRemnants(chapter.title).trim()}`,
    '',
    chapter.paragraphs.map((paragraph) => stripThinkingRemnants(paragraph).trim()).filter(Boolean).join('\n\n'),
  ].join('\n'));
  return `# ${title}\n\n${chapters.join('\n\n')}\n`;
}

function reportMarkdown(input: {
  original: Manuscript; critic: CriticRunState; writer: WriterTurnResult; editor: FinalEditorReport;
}): string {
  const { original, critic, writer, editor } = input;
  const findingLines = critic.findings.length
    ? critic.findings.map((finding) => `- **${finding.id}** (${finding.severity}, ${finding.kind}) at ${finding.paragraphId}: ${finding.requiredChange}\n  - Evidence: "${finding.evidence}"\n  - Impact: ${finding.readerImpact}`)
    : ['- No critic findings. Every paragraph was read.'];
  const checkLines = editor.checks.map((check) => `- ${check.ok ? 'PASS' : 'FAIL'} ${check.label}: ${check.detail}`);
  return [
    `# Book review report: ${stripThinkingRemnants(original.title).trim()}`,
    '',
    `Status: ${editor.status === 'approved' ? 'Approved by the Final Editor' : 'Needs another look'}`,
    '',
    '## Critic report',
    '',
    `Coverage: ${critic.coverage.coveragePercent}% (${critic.chunksRead.length} of ${critic.chunks.length} chunks).`,
    ...findingLines,
    '',
    '## Writer changes',
    '',
    writer.readableDiff || 'No paragraph changes were made.',
    '',
    '## Final Editor checks',
    '',
    editor.summary,
    ...checkLines,
    '',
  ].join('\n');
}

export type ReviewStage = 'load' | 'critic' | 'writer' | 'editor' | 'saving';

export interface ExistingBookReviewOptions {
  projectId: string;
  runId?: string;
  brief?: BookBrief;
  /** Tests may supply deterministic critic/writer functions. By default the active text model is used. */
  reader?: CriticReader;
  writer?: Writer;
  /** A book brought in from a file, instead of the project's own book. */
  manuscript?: Manuscript;
  /** Run all three turns to the end even when the model could not manage some parts. The report says which. */
  finishAnyway?: boolean;
  /** Wait between tries of one request. Tests set it to zero. */
  retryPauseMs?: number;
  onProgress?: (stage: ReviewStage, detail: string) => void;
}

export interface ExistingBookReviewResult {
  ok: boolean;
  stage: ReviewStage;
  message: string;
  original?: Manuscript;
  critic?: CriticRunState;
  writer?: WriterTurnResult;
  editor?: FinalEditorReport;
  revisedDocument?: string;
  reportDocument?: string;
  blockers?: string[];
}

/** The names of the files one review saves. A brought-in book is named after itself, so two books never overwrite each other. */
function reviewDocNames(manuscript: Manuscript, approved: boolean, imported: boolean): { revised: string; report: string } {
  if (!imported) return { revised: approved ? BOOK_REVIEWED_DOC : BOOK_REVISED_DRAFT_DOC, report: BOOK_REVIEW_REPORT_DOC };
  const title = manuscript.title.slice(0, 50);
  return { revised: `${title} - ${approved ? 'Reviewed' : 'Revised draft'}.md`, report: `${title} - Review report.md` };
}

/** A book brought in from a file is not the project's own book, so its progress is kept apart. */
const stateKey = (options: ExistingBookReviewOptions): string => (options.manuscript ? `${options.projectId}::${options.manuscript.title}` : options.projectId);

/** The writer for one review. Forced to the end, a writer that cannot answer changes nothing and the editor reports the findings as still open. */
function writerFor(options: ExistingBookReviewOptions): Writer {
  const batched = batchedWriter(options.writer ?? writerFromModel(), options.retryPauseMs);
  if (!options.finishAnyway) return batched;
  return async (input) => { try { return await batched(input); } catch { return { edits: [], conflicts: [] }; } };
}

/** Strictly, every part must have been read well. Forced to the end, it is enough that every part was tried. */
const mayGoToWriter = (critic: CriticRunState, original: Manuscript, finishAnyway?: boolean): boolean =>
  criticCanPassToWriter(critic, original) || (!!finishAnyway && critic.coverage.complete);

/** The critic's turn, saved after every part and carried on from a stopped run of the same text. */
function readWholeBook(options: ExistingBookReviewOptions, original: Manuscript, brief: BookBrief): Promise<CriticRunState> {
  const key = stateKey(options);
  return runLiteraryCritic(original, {
    brief,
    reader: retryingReader(options.reader ?? criticReaderFromModel(), options.retryPauseMs),
    resumeState: resumableCritique(useBookTurns.getState().projects[key]?.criticState, original.versionId),
    onState: (state) => {
      useBookTurns.getState().save(key, { original, criticState: state });
      if (state.chunks.length > 1) options.onProgress?.('critic', `Critic has read ${state.chunksRead.length} of ${state.chunks.length} parts`);
    },
  });
}

/** Runs critic -> writer -> editor on an old or existing book, then saves the revised book and report. */
export const reviewExistingBook = (options: ExistingBookReviewOptions): Promise<ExistingBookReviewResult> =>
  withScreenAwake('book-review', () => reviewBook(options));

async function reviewBook(options: ExistingBookReviewOptions): Promise<ExistingBookReviewResult> {
  const { projectId, brief = { genre: 'fiction' } } = options;
  const progress = options.onProgress ?? (() => undefined);
  let original: Manuscript;
  try {
    progress('load', 'Reading the book');
    original = options.manuscript ?? await loadBookManuscript(projectId, options.runId);
  } catch (error) {
    return { ok: false, stage: 'load', message: error instanceof Error ? error.message : 'The book could not be read.' };
  }
  progress('critic', 'Critic is reading every part of the book');
  const writer = writerFor(options);
  let critic: CriticRunState;
  try {
    critic = await readWholeBook(options, original, brief);
  } catch (error) {
    return { ok: false, stage: 'critic', original, message: error instanceof Error ? error.message : 'The critic could not read the book.' };
  }
  useBookTurns.getState().save(stateKey(options), { original, criticState: critic });
  const skipped = unreadParts(critic);
  if (!mayGoToWriter(critic, original, options.finishAnyway)) {
    const blockers = critic.blockers.length ? critic.blockers : ['The critic did not finish reading every paragraph.'];
    return {
      ok: false, stage: 'critic', original, critic, blockers,
      message: `The critic could not finish: ${blockers.join(' ')}`,
    };
  }

  progress('writer', 'Writer is applying the critic findings');
  let writerResult: WriterTurnResult;
  try {
    writerResult = await runWriterTurn({ frozen: original, findings: critic.findings, brief, writer });
  } catch (error) {
    return { ok: false, stage: 'writer', original, critic, message: error instanceof Error ? error.message : 'The writer could not revise the book.' };
  }
  useBookTurns.getState().save(stateKey(options), { writerState: writerResult });

  progress('editor', 'Final Editor is rechecking the revised book');
  let editor: FinalEditorReport;
  try {
    editor = await runFinalEditor({
      original, originalFindings: critic.findings, brief, writerResult, writer,
    });
  } catch (error) {
    return { ok: false, stage: 'editor', original, critic, writer: writerResult, message: error instanceof Error ? error.message : 'The final editor could not finish the review.' };
  }
  useBookTurns.getState().save(stateKey(options), { editorReport: editor });

  progress('saving', 'Saving the revised book and review report');
  const revised = chapterMarkdown(editor.manuscript);
  if (skipped) editor = { ...editor, status: 'needs-review', summary: `${editor.summary} The model could not read ${skipped} part(s); only the built-in checks covered them.` };
  const report = reportMarkdown({ original, critic, writer: writerResult, editor });
  const approved = editor.status === 'approved';
  const names = reviewDocNames(original, approved, !!options.manuscript);
  const revisedDocument = names.revised;
  try {
    const { ragService } = require('../services/rag') as typeof import('../services/rag');
    await ragService.saveProjectNote({ projectId, name: revisedDocument, text: revised, mode: 'replace' });
    await ragService.saveProjectNote({ projectId, name: names.report, text: report, mode: 'replace' });
  } catch (error) {
    return {
      ok: false, stage: 'saving', original, critic, writer: writerResult, editor,
      message: `The review finished, but its files could not be saved: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
  if (!options.manuscript) recordEditorialRelease(projectId, {
    critic, writer: writerResult, review: editor, manuscriptVersion: editor.manuscript.versionId,
  });
  const verdict = approved ? 'approved by the Final Editor' : 'finished with open items for review; the revised book is a draft, not an approved copy';
  return {
    ok: true, stage: 'saving', original, critic, writer: writerResult, editor,
    revisedDocument, reportDocument: names.report,
    message: `Review ${verdict}: ${critic.findings.length} critic finding${critic.findings.length === 1 ? '' : 's'}, ${writerResult.changedParagraphIds.length} paragraph${writerResult.changedParagraphIds.length === 1 ? '' : 's'} revised. Saved "${revisedDocument}" and "${names.report}".`,
  };
}

