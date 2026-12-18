/** Rewrites a stored resume or CV for one job posting, using only facts already in the resume and in About you, and keeps the result as a new file. */
import RNFS from 'react-native-fs';
import { completeSmallTask } from '../services/engines';
import { writePdf } from '../services/pdf/pdfExport';
import { useAboutMe, aboutMeNote } from '../stores/aboutMeStore';
import { useResumeFiles, type ResumeKind } from './resumeStore';
import type { Message } from '../types';

const POSTING_CHARS = 6000;
const RESUME_CHARS = 12000;

export function tailorPrompt(resume: string, posting: string, about: string): string {
  return [
    'Rewrite the resume below for the job posting. Rules:',
    '- Use only facts that are in the resume or in the personal notes. Never invent a job, date, degree, number or skill.',
    '- Put the experience that fits the posting first and use the posting\'s own words for skills the person really has.',
    '- Keep every date and employer exactly as written. Keep it to the same length or shorter.',
    '- Output only the finished resume in plain markdown, with a # heading for the name and ## headings for sections.',
    about ? `\nPERSONAL NOTES:${about}` : '',
    `\nJOB POSTING:\n${posting.slice(0, POSTING_CHARS)}`,
    `\nRESUME:\n${resume.slice(0, RESUME_CHARS)}`,
  ].join('\n');
}

/** Words that mean the model refused or wrote nothing useful; the stored resume is left alone. */
export const looksUsable = (text: string): boolean => text.trim().length > 200 && /^#\s*\S/m.test(text);

/** "Jane_CV.pdf" and a suffix give "Jane_CV - tailored". */
export const rewrittenTitle = (baseName: string, suffix: string): string => `${baseName.replace(/\.[a-z0-9]+$/i, '')} - ${suffix}`;

/** Saves a rewritten resume as a PDF in Atlas, next to the original, and returns the new file's id. */
export async function saveRewrittenResume(title: string, kind: ResumeKind, written: string): Promise<string> {
  const path = await writePdf(title, written);
  const kept = `${RNFS.DocumentDirectoryPath}/${path.split('/').pop()}`;
  await RNFS.copyFile(path, kept);
  return useResumeFiles.getState().add({ kind, name: `${title}.pdf`, uri: kept, text: written });
}

export interface TailorInput { resumeText: string; posting: string; baseName: string; kind: ResumeKind }

/** Returns the new file's id. The tailored text is saved as a PDF in Atlas and listed beside the original. */
/** Writes the tailored resume text without saving it, so the person can read it and decide first. */
export async function draftTailoredResume({ resumeText, posting }: Pick<TailorInput, 'resumeText' | 'posting'>): Promise<string> {
  if (!resumeText.trim()) throw new Error('Load a resume first.');
  if (!posting.trim()) throw new Error('Paste the job posting first.');
  const { about, memories } = useAboutMe.getState();
  const note = aboutMeNote(about, memories.slice(-40));
  const messages = [{ id: `tailor-${Date.now()}`, role: 'user', content: tailorPrompt(resumeText, posting, note), timestamp: Date.now() }] as Message[];
  const written = (await completeSmallTask(messages, 'Wait for the current reply to finish, then tailor the resume.')).trim();
  if (!looksUsable(written)) throw new Error('The model did not return a usable resume. Try again, or use a larger model.');
  return written;
}

export async function tailorResume({ resumeText, posting, baseName, kind }: TailorInput): Promise<string> {
  const written = await draftTailoredResume({ resumeText, posting });
  return saveRewrittenResume(rewrittenTitle(baseName, 'tailored'), kind, written);
}
