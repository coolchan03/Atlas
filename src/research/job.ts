/**
 * A research job that can be put down and picked up again: the question, the sub-questions to answer, the sources found (each with a
 * number), and the notes taken from them (each pointing at a source). Code keeps the state and builds the final report with numbered
 * citations, so a small model only has to ask good questions and write short notes; it cannot lose a source or invent a reference.
 * A note that names a source that does not exist is refused, and a report says plainly which sub-questions have no cited notes yet.
 */
interface Source { n: number; title: string; url: string; excerpt: string }
interface Note { id: number; question: number; text: string; sources: number[] }
export interface Job { question: string; questions: string[]; sources: Source[]; notes: Note[]; status: 'open' | 'done'; stopped?: boolean; /** The person has said the job may use the web. */ webAllowed?: boolean }

export const newJob = (question: string, questions: string[]): Job => ({ question: question.trim(), questions: questions.map((q) => q.trim()).filter(Boolean).slice(0, 12), sources: [], notes: [], status: 'open' });

const MAX_SOURCES = 60;
const MAX_NOTES = 200;

/** Adds a source (the same address is only kept once). Returns its number. */
export function addSource(job: Job, s: { title: string; url: string; excerpt?: string }): { job: Job; n: number } | { error: string } {
  const url = s.url.trim();
  const same = job.sources.find((x) => x.url === url && url);
  if (same) return { job, n: same.n };
  if (job.sources.length >= MAX_SOURCES) return { error: `A job keeps at most ${MAX_SOURCES} sources.` };
  const n = job.sources.length + 1;
  return { job: { ...job, sources: [...job.sources, { n, title: s.title.trim().slice(0, 160) || url, url, excerpt: (s.excerpt ?? '').trim().slice(0, 600) }] }, n };
}

/** Adds a note for a sub-question (numbered from 1), citing sources by number. */
export function addNote(job: Job, n: { question: number; text: string; sources: number[] }): { job: Job } | { error: string } {
  if (!job.questions[n.question - 1]) return { error: `There is no sub-question ${n.question}. There are ${job.questions.length}.` };
  const missing = n.sources.filter((s) => !job.sources.some((x) => x.n === s));
  if (missing.length) return { error: `Source ${missing.join(', ')} ${missing.length === 1 ? 'does' : 'do'} not exist yet. Add the source first.` };
  if (!n.sources.length) return { error: 'A note must cite at least one source.' };
  if (!n.text.trim()) return { error: 'The note is empty.' };
  if (job.notes.length >= MAX_NOTES) return { error: `A job keeps at most ${MAX_NOTES} notes.` };
  return { job: { ...job, notes: [...job.notes, { id: job.notes.length + 1, question: n.question, text: n.text.trim().slice(0, 800), sources: [...new Set(n.sources)] }] } };
}

/** What is done and what is still empty, so the model knows what to do next. */
export function progress(job: Job): { answered: number; total: number; next: string[]; sources: number; notes: number } {
  const open = job.questions.map((q, i) => ({ q, i })).filter(({ i }) => !job.notes.some((x) => x.question === i + 1));
  return { answered: job.questions.length - open.length, total: job.questions.length, next: open.slice(0, 3).map(({ q, i }) => `${i + 1}. ${q}`), sources: job.sources.length, notes: job.notes.length };
}

/** The report in markdown: a section per sub-question with its notes and [n] citations, then the numbered source list. */
export function buildReport(job: Job): string {
  const sections = job.questions.map((q, i) => {
    const notes = job.notes.filter((x) => x.question === i + 1);
    return `## ${q}\n${notes.length ? notes.map((x) => `- ${x.text} ${x.sources.map((s) => `[${s}]`).join('')}`).join('\n') : '- Nothing cited yet for this question.'}`;
  });
  const cited = new Set(job.notes.flatMap((x) => x.sources));
  const list = job.sources.map((s) => `${s.n}. ${s.title}${s.url ? ` - ${s.url}` : ''}${cited.has(s.n) ? '' : ' (not cited)'}`);
  const open = progress(job);
  return `# ${job.question}\n\n${open.answered < open.total ? `Unanswered so far: ${open.total - open.answered} of ${open.total} questions.\n\n` : ''}${sections.join('\n\n')}\n\n## Sources\n${list.join('\n') || 'None.'}\n`;
}
