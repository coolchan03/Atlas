/**
 * Reads a resume or CV when it is added and works out what should change. The person sees the list and chooses whether
 * to have it applied; nothing is rewritten until they ask. Rule checks always run; the model adds the rest when it can.
 */
import { completeSmallTask } from '../services/engines';
import type { Message } from '../types';
import { reviewResume } from './review';
import { useResumeFiles, type ResumeFile, type ResumeKind } from './resumeStore';
import { looksUsable, rewrittenTitle, saveRewrittenResume } from './tailorResume';

const RESUME_CHARS = 12000;
const MAX_MODEL_CHANGES = 6;
const MAX_CHANGES = 10;

const message = (content: string): Message[] => [{ id: `resume-${Date.now()}`, role: 'user', content, timestamp: Date.now() }] as Message[];

export function changesPrompt(text: string): string {
  return [
    'Read the resume below and list the changes that would most improve it for a job application. Rules:',
    '- One change per line, starting with "- ". At most 6 lines, most important first.',
    '- Each line says what to change and why, in plain words, under 25 words.',
    '- Only point at what is in the resume. Never suggest a fact the person may not have.',
    '- If it needs no change, write only: No changes needed.',
    `\nRESUME:\n${text.slice(0, RESUME_CHARS)}`,
  ].join('\n');
}

/** The "- " lines the model wrote, trimmed and capped. "No changes needed" gives none. */
export function parseChanges(reply: string): string[] {
  if (/^\W*no changes needed/i.test(reply.trim())) return [];
  return reply
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => /^[-*•]\s+/.test(l))
    .map((l) => l.replace(/^[-*•]\s+/, '').slice(0, 200))
    .slice(0, MAX_MODEL_CHANGES);
}

/** Reads the file and stores what should change. A failed model call leaves the rule checks in place. */
export async function reviewResumeFile(file: ResumeFile): Promise<string[]> {
  const rules = reviewResume(file.text);
  let suggested: string[] = [];
  try {
    const reply = await completeSmallTask(message(changesPrompt(file.text)), 'Wait for the current reply to finish, then read the resume.');
    suggested = parseChanges(reply);
  } catch { /* no model loaded or busy: the rule checks still stand */ }
  const changes = [...rules, ...suggested].slice(0, MAX_CHANGES);
  useResumeFiles.getState().setChanges(file.id, changes);
  return changes;
}

/** Adds an uploaded file and reads it straight away, so the changes are there when the person looks. */
export function addResumeAndReview(input: { kind: ResumeKind; name: string; uri: string; text: string }): string {
  const id = useResumeFiles.getState().add(input);
  const file = useResumeFiles.getState().files.find((f) => f.id === id);
  if (file) void reviewResumeFile(file).catch(() => undefined);
  return id;
}

export function applyPrompt(text: string, changes: string[]): string {
  return [
    'Rewrite the resume below with these changes made. Rules:',
    '- Use only facts that are in the resume. Never invent a job, date, degree, number or skill.',
    '- Keep every date and employer exactly as written.',
    '- Output only the finished resume in plain markdown, with a # heading for the name and ## headings for sections.',
    '\nCHANGES TO MAKE:',
    ...changes.map((c) => `- ${c}`),
    `\nRESUME:\n${text.slice(0, RESUME_CHARS)}`,
  ].join('\n');
}

/** Writes the changed resume as a new file beside the original and returns its name. Throws, and keeps the original, when the model fails. */
export async function applyResumeChanges(file: ResumeFile): Promise<string> {
  if (!file.changes?.length) throw new Error('Nothing is listed to change. Read the file again first.');
  const written = (await completeSmallTask(message(applyPrompt(file.text, file.changes)), 'Wait for the current reply to finish, then make the changes.')).trim();
  if (!looksUsable(written)) throw new Error('The model did not return a usable resume. Try again, or use a larger model.');
  const title = rewrittenTitle(file.name, 'updated');
  const id = await saveRewrittenResume(title, file.kind, written);
  useResumeFiles.getState().setInUse(id);
  return `${title}.pdf`;
}
