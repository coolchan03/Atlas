/**
 * Resume tools: fill About me from a pasted resume, review it, and check it against a job posting. The work is done in
 * code by the pure helpers in this folder; the last result is kept for the result card under the tool call in chat.
 */
import { create } from 'zustand';
import { useAboutMe } from '../stores/aboutMeStore';
import { aboutFromResume } from './aboutFromResume';
import { reviewResume } from './review';
import { missingKeywords } from './tailor';

export const RESUME_TOOL_IDS = new Set(['fill_about_from_resume', 'review_resume', 'tailor_to_posting']);

export interface ResumeResult { title: string; lines: string[] }
/** The most recent resume tool result. The chat card reads this; the tools write it. */
export const useResumeResult = create<{ last: ResumeResult | null }>(() => ({ last: null }));

const show = (result: ResumeResult): string => {
  useResumeResult.setState({ last: result });
  return [result.title, ...result.lines].join('\n');
};

/** Fills only the empty About me fields, so anything the person already wrote is kept. */
function fillAbout(text: string): string {
  const found = aboutFromResume(text);
  const about = useAboutMe.getState();
  const lines: string[] = [];
  const fill = (key: 'name' | 'work', label: string) => {
    const value = found[key];
    if (!value) return;
    if (about.about[key]) lines.push(`${label} kept: ${about.about[key]}`);
    else { about.setField(key, value); lines.push(`${label} set: ${value}`); }
  };
  fill('name', 'Name');
  fill('work', 'What you do');
  if (!found.name && !found.work) return show({ title: 'About me', lines: ['No name or job title was found in this text. About me is unchanged.'] });
  return show({ title: 'About me filled from the resume', lines });
}

export function runResumeTool(name: string, args: Record<string, unknown>): string {
  const text = typeof args.text === 'string' ? args.text : '';
  if (name === 'fill_about_from_resume') return fillAbout(text);
  if (name === 'review_resume') {
    const findings = reviewResume(text);
    return show({ title: 'Resume review', lines: findings.length ? findings : ['No gaps found: the sections are there and the bullets have numbers.'] });
  }
  if (name === 'tailor_to_posting') {
    const posting = typeof args.posting === 'string' ? args.posting : '';
    const resume = typeof args.resume === 'string' ? args.resume : '';
    const missing = missingKeywords(resume, posting);
    return show({ title: 'Posting words missing from the resume', lines: missing.length ? [missing.join(', ')] : ['None: every main posting word is already in the resume.'] });
  }
  throw new Error(`Unknown resume tool: ${name}`);
}
