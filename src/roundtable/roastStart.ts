/** Validates the Resume Roast intake, builds its local context notes and starts the session. */
import { Alert } from 'react-native';
import type { Job } from '../jobs/jobs';
import type { ResumeFile } from '../resume/resumeStore';
import { newSession, type Session } from './engine';
import type { RoundtableFormat } from './formats';
import { buildResumeRoastNotes, topicFromPosting, validateResumeRoastIntake, type ResumeRoastIntake } from './resumeRoast';
import type { RoundtableThinkingMap } from './thinking';
import type { AnswerLength } from './types';

interface StartResumeRoastInput {
  format: RoundtableFormat;
  topic: string;
  rounds: number;
  notes: string;
  intake: ResumeRoastIntake;
  resumeFiles: ResumeFile[];
  jobs: Job[];
  aboutText: string;
  pictures: boolean;
  roleModels: Record<string, string>;
  answerLength: AnswerLength;
  roleThinking: RoundtableThinkingMap;
  research: boolean;
  clearDraft: () => void;
  onStart: (session: Session) => void;
}

export function startResumeRoast(input: StartResumeRoastInput): void {
  const resume = input.resumeFiles.find((file) => file.id === input.intake.resumeId) ?? null;
  const errors = validateResumeRoastIntake(input.intake, { resumeSelected: !!resume });
  const topic = input.topic.trim() || topicFromPosting(input.intake.posting);
  if (!topic) errors.push('Add a topic or a target job posting.');
  if (errors.length) { Alert.alert('Check the Resume roast details', errors.join('\n')); return; }
  const coverLetter = input.jobs.find((job) => job.id === input.intake.coverLetterJobId)?.coverLetter;
  const profile = input.intake.useProfile ? input.aboutText : '';
  const notes = buildResumeRoastNotes({
    baseNotes: input.notes,
    intake: input.intake,
    resume: resume ? { name: resume.name, kind: resume.kind, text: resume.text } : null,
    coverLetter,
    profile,
  });
  let session: Session;
  try {
    session = newSession(input.format, {
      topic, rounds: input.rounds, notes, pictures: input.pictures, roleModels: input.roleModels,
      answerLength: input.answerLength, roleThinking: input.roleThinking, research: input.research,
    });
  } catch (error) {
    Alert.alert('Could not start the Resume roast', String((error as Error)?.message || error));
    return;
  }
  try {
    input.onStart(session);
  } catch (error) {
    Alert.alert('Could not start the Resume roast', String((error as Error)?.message || error));
    return;
  }
  // The handoff is complete: only now drop the draft so a failed start never loses the person's work.
  input.clearDraft();
}
