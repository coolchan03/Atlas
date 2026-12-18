/**
 * Prepares one job's application: the resume tailored to its posting, with questions for anything the resume and the notes
 * do not say. Then it opens the posting and fills the empty fields from the autofill profile, one field at a time, each one
 * confirmed. Atlantis never presses Submit: that is the person's press, on the page.
 */
import { completeSmallTask } from '../services/engines';
import { runBrowserTool } from '../services/browser/browserTools';
import { useAboutMe, aboutMeNote } from '../stores/aboutMeStore';
import { tailorPrompt, rewrittenTitle, saveRewrittenResume, looksUsable } from '../resume/tailorResume';
import { useResumeFiles, type ResumeFile } from '../resume/resumeStore';
import type { Message } from '../types';
import type { ApplicationPacket, Job } from './jobs';
import { useJobs } from './jobStore';

export const MAX_QUESTIONS = 3;
const ASK = /\[ask:\s*([^\]]+)\]/gi;

/** The questions the model marked in its reply, unique, plain, at most MAX_QUESTIONS. */
export function parseQuestions(reply: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const m of reply.matchAll(ASK)) {
    const q = m[1].replace(/\s+/g, ' ').trim().slice(0, 160);
    if (!q || seen.has(q.toLowerCase())) continue;
    seen.add(q.toLowerCase());
    out.push(q);
    if (out.length >= MAX_QUESTIONS) break;
  }
  return out;
}

/** The tailoring prompt plus the job's own answers and the rule for asking. */
export function applyPrompt(input: { resume: string; job: Job; answers: Record<string, string>; about: string }): string {
  const { resume, job, answers, about } = input;
  const answered = Object.entries(answers).filter(([, a]) => a.trim()).map(([q, a]) => `- ${q} ${a.trim()}`);
  return [
    tailorPrompt(resume, job.posting, [about, answered.length ? `ANSWERS FROM THE PERSON FOR THIS JOB:\n${answered.join('\n')}` : ''].filter(Boolean).join('\n')),
    '- If the posting asks for a fact the resume, the personal notes and the answers do not give, write [ask: the question in plain words] where it goes, instead of guessing. At most 3.',
  ].join('\n');
}

export type PrepareResult = { status: 'questions'; questions: string[] } | { status: 'ready'; resumeId: string; resumeName: string };

/** Tailors the resume for the job. Returns the questions to ask first, or saves the tailored resume and returns it. */
export async function prepareApplication(job: Job, answers: Record<string, string> = {}): Promise<PrepareResult> {
  const resume: ResumeFile | undefined = useResumeFiles.getState().files.find((f) => f.id === job.resumeId) ?? useResumeFiles.getState().files[0];
  if (!resume) throw new Error('Add a resume in Resume tools first.');
  const { about, memories } = useAboutMe.getState();
  const note = aboutMeNote(about, memories.slice(-40));
  const messages = [{ id: `apply-${Date.now()}`, role: 'user', content: applyPrompt({ resume: resume.text, job, answers, about: note }), timestamp: Date.now() }] as Message[];
  const reply = (await completeSmallTask(messages, 'Wait for the current reply to finish, then prepare the application.')).trim();
  const questions = parseQuestions(reply).filter((q) => !(answers[q] ?? '').trim());
  if (questions.length > 0) return { status: 'questions', questions };
  const written = reply.replace(ASK, '').trim();
  if (!looksUsable(written)) throw new Error('The model did not return a usable resume. Try again, or use a larger model.');
  const title = rewrittenTitle(resume.name, `${job.company} tailored`);
  const resumeId = await saveRewrittenResume(title, resume.kind, written);
  return { status: 'ready', resumeId, resumeName: `${title}.pdf` };
}

/** Records what came back on the job: the questions, or the tailored resume as ready. */
export function recordPreparation(job: Job, input: { answers: Record<string, string>; result: PrepareResult }): void {
  const { answers, result } = input;
  const now = Date.now();
  const packet: ApplicationPacket = result.status === 'questions'
    ? { status: 'questions', questions: result.questions, answers, preparedAt: now }
    : { status: 'ready', questions: [], answers, preparedAt: now };
  useJobs.getState().update(job.id, result.status === 'ready' ? { packet, resumeId: result.resumeId } : { packet });
}

/**
 * Opens the posting and fills its empty fields from the autofill profile. The browser asks before each field; it does not
 * press Submit. Throws when the job has no link.
 */
export async function openAndFill(job: Job): Promise<string> {
  if (!job.link) throw new Error('This job has no link to open. Paste the link in the job, then try again.');
  await runBrowserTool('browse_open', { url: job.link });
  return runBrowserTool('browse_autofill', {});
}
