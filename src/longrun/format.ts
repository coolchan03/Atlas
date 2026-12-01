import type { LongJob } from './types';

const finished = (job: LongJob) => job.units.filter((u) => job.results[u.id]).length;
const failed = (job: LongJob) => job.units.filter((u) => job.results[u.id]?.error).length;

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
    paused: `Long run paused at ${done} of ${n} documents.${note}`,
    running: `Long run: ${done} of ${n} documents done.${now}`,
  };
  const head = heads[job.status];
  const bad = failed(job);
  const failures = bad ? `\n${bad} could not be done (see the notes below each one).` : '';
  return `${head}${failures}\nTask: ${job.instruction.slice(0, 200)}`;
}

/** One finished document as a chat message. Pure. */
export function unitMessage(job: LongJob, unitId: string): string {
  const unit = job.units.find((u) => u.id === unitId);
  const r = job.results[unitId];
  if (!unit || !r) return '';
  if (r.error) return `${unit.name}\nCould not be done: ${r.error}`;
  const check = r.unverified?.length ? `\nCheck against the document: these figures are not in it: ${r.unverified.join(', ')}.` : '';
  return `${unit.name}\n${r.summary}${check}`;
}
