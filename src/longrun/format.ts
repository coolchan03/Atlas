import type { LongJob, UnitResult } from './types';
import { budgetSummaryLine } from './contextBudget';

const finished = (job: LongJob) => job.units.filter((u) => job.results[u.id]).length;
const failed = (job: LongJob) => job.units.filter((u) => job.results[u.id]?.error).length;

export function longRunProgress(job: LongJob) {
  const total = job.units.length;
  const completed = finished(job);
  const keys = ['overview', 'conflicts', 'glossary'] as const;
  return { total, completed, failed: failed(job), remaining: total - completed,
    closingRemaining: job.status === 'done' ? 0 : keys.filter((key) => job[key] === undefined && !job.closingPasses?.includes(key)).length };
}

/** A rough document-only estimate from completed successful attempts. No ETA until two real samples. */
export function remainingDocumentMinutes(job: LongJob): number | null {
  const durations = Object.values(job.results).filter((r) => !r.error && typeof r.elapsedMs === 'number' && Number.isFinite(r.elapsedMs) && r.elapsedMs > 0).map((r) => r.elapsedMs!).sort((a, b) => a - b);
  const remaining = job.units.filter((u) => !job.results[u.id]).length;
  if (durations.length < 2 || remaining === 0 || job.status !== 'running') return null;
  const mid = Math.floor(durations.length / 2);
  const median = durations.length % 2 ? durations[mid] : (durations[mid - 1] + durations[mid]) / 2;
  return Math.max(1, Math.ceil(median * remaining / 60000));
}

/** The progress message kept at the top of the run in the chat. Plain text: the chat renders it like any reply. Pure. */
export function progressText(job: LongJob): string {
  const n = job.units.length;
  const done = finished(job);
  const current = job.units.find((u) => !job.results[u.id]);
  const note = job.note ? ` ${job.note}` : '';
  const now = current ? ` Now reading: ${current.name}` : ' Writing the overview.';
  const heads: Record<LongJob['status'], string> = {
    done: `Long run finished: ${done} of ${n} documents.`,
    cancelled: `Long run cancelled after ${done} of ${n} documents.`,
    paused: job.savedDraft ? `Long run draft saved with ${n} documents.${note}` : `Long run paused at ${done} of ${n} documents.${note}`,
    running: `Long run: ${done} of ${n} documents done.${now}`,
  };
  const head = heads[job.status];
  const bad = failed(job);
  const saved = job.status === 'done' && job.reportPath ? `\nReport saved: ${job.reportPath}` : '';
  const failures = bad ? `\n${bad} could not be done (see the notes below each one).` : '';
  const live = job.activity ? `\nCurrent step: ${job.activity}` : '';
  const left = job.status === 'running' || job.status === 'paused'
    ? `\nRemaining: ${n - done} documents; ${longRunProgress(job).closingRemaining} closing checks.` : '';
  const context = budgetSummaryLine(job);
  return `${head}${failures}${saved}${live}${left}${context ? `\n${context}` : ''}\nTask: ${job.instruction.slice(0, 200)}`;
}

/** What the person should check in one summary: figures not in the document, quotes taken out, other documents it names. Pure. */
function checks(r: UnitResult): string {
  const lines: string[] = [];
  if (r.unverified?.length) lines.push(`Check against the document: these figures are not in it: ${r.unverified.join(', ')}.`);
  if (r.droppedQuotes) lines.push(`${r.droppedQuotes} quoted phrase${r.droppedQuotes > 1 ? 's were' : ' was'} removed because it was not word for word in the document.`);
  if (r.cites?.length) lines.push(`Names: ${r.cites.join(', ')}.`);
  return lines.length ? `\n${lines.join('\n')}` : '';
}

/** The closing sections of a run, in the order they are posted and written. */
export const EXTRAS = [['overview', 'Overview'], ['conflicts', 'Conflicts and overlaps'], ['glossary', 'Plain-English glossary']] as const;

/** Preserve the original task for results retained after a plan edit. */
export function resultTaskNote(job: LongJob, result: UnitResult): string {
  const original = result.instructionUsed;
  return original !== undefined && original !== job.instruction ? `\nResult produced under earlier instructions: ${original}` : '';
}

/** One finished document as a chat message. Pure. */
export function unitMessage(job: LongJob, unitId: string): string {
  const unit = job.units.find((u) => u.id === unitId);
  const r = job.results[unitId];
  if (!unit || !r) return '';
  const body = r.error ? `Could not be done: ${r.error}` : `${r.summary}${checks(r)}`;
  return `${unit.name}\n${body}${resultTaskNote(job, r)}`;
}

/** The whole run as one document (markdown, saved as Word): the task, the overview, conflicts, a contents list with what each names, every summary, the glossary. Pure. */
export function reportMarkdown(job: LongJob): string {
  const section = (title: string, body?: string) => body ? [`## ${title}`, body, ''] : [];
  const contents = job.units.map((u, i) => {
    const r = job.results[u.id];
    const names = r?.cites?.length ? ` (names ${r.cites.join(', ')})` : '';
    const duplicate = u.duplicateOf ? ` (same picked input as ${job.units.find((x) => x.id === u.duplicateOf)?.name ?? 'another document'})` : '';
    return `- ${i + 1}. ${u.name}${duplicate}${r?.error ? ' (could not be done)' : ''}${names}`;
  }).join('\n');
  const docs = job.units.flatMap((u) => {
    const r = job.results[u.id];
    if (!r) return [];
    const body = r.error ? `Could not be done: ${r.error}` : `${r.summary}${checks(r)}`;
    return [`### ${u.name}`, `${body}${resultTaskNote(job, r)}`, ''];
  });
  return [`# Long run report`, `Task: ${job.instruction}`, '', ...section('Overview', job.overview), ...section('Conflicts and overlaps', job.conflicts), '## Contents', contents, '', '## Documents', ...docs, ...section('Plain-English glossary', job.glossary)].join('\n');
}
