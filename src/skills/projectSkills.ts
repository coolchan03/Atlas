/**
 * The skills that belong to the project a chat is in. A person who has set up an exam (the CPA exams, the bar exam) works on it in the
 * exam's project, so that project's chats get the exam's skills without the person adding each one: they apply there and nowhere else.
 * A skill the person installed and switched off stays off.
 */
import type { ExamCode } from '../cpa/blueprints';
import { useCpa } from '../cpa/store';
import { chatStoreRef } from '../stores/storeRefs';
import { examSkillNames } from './examSkills';

/** The exams whose own project this is (the shared "CPA Study" project counts for every CPA exam that has been set up). */
export function examCodesForProject(projectId: string | null | undefined): ExamCode[] {
  if (!projectId) return [];
  const { exams, groupProjectId } = useCpa.getState();
  const codes = (Object.keys(exams) as ExamCode[]).filter((code) => exams[code]?.projectId === projectId || (projectId === groupProjectId && CPA_CODES.includes(code)));
  return codes;
}
const CPA_CODES: ExamCode[] = ['FAR', 'AUD', 'REG', 'TCP'];

/** Names of the skills the exam(s) that use this project offer. None for a project that is not an exam's. */
export function projectSkillNames(projectId: string | null | undefined): string[] {
  const names = new Set<string>();
  for (const code of examCodesForProject(projectId)) examSkillNames(code).forEach((n) => names.add(n));
  // The shared CPA project gets the CPA set even before an exam in it has its own project.
  if (projectId && projectId === useCpa.getState().groupProjectId) examSkillNames('FAR').forEach((n) => names.add(n));
  return [...names];
}

/** The exam a course teaches, or undefined for a course that is not an exam's. */
export function examCodeOfCourse(courseId: string | null | undefined): ExamCode | undefined {
  if (!courseId) return undefined;
  const { exams } = useCpa.getState();
  return (Object.keys(exams) as ExamCode[]).find((code) => exams[code]?.courseId === courseId);
}

/** Marks a chat opened from an exam's course, so the exam's skills apply in it (and in no other chat). */
export function markChatForExam(conversationId: string, courseId: string | null | undefined): void {
  const examCode = examCodeOfCourse(courseId);
  if (!examCode) return;
  const chat = chatStoreRef();
  chat.setState((s: any) => ({ conversations: s.conversations.map((c: any) => (c.id === conversationId ? { ...c, examCode } : c)) }));
}
