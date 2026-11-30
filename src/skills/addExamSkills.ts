/** Putting an exam's skills into Skills with one tap. Kept apart from the skill texts so the library stays free of the store. */
import type { ExamCode } from '../cpa/blueprints';
import { EXAM_SKILL_LIBRARY, examSkillNames } from './examSkills';
import type { ParsedSkill } from './parseSkill';
import { useSkills } from './skillsStore';

const byName = (names: string[]): ParsedSkill[] => names.map((n) => EXAM_SKILL_LIBRARY.find((s) => s.name === n)).filter((s): s is ParsedSkill => !!s);

/** How many of the exam's skills the person has already added. */
export function examSkillsAdded(code: ExamCode, installed: string[]): { total: number; added: number } {
  const names = examSkillNames(code);
  return { total: names.length, added: names.filter((n) => installed.includes(n)).length };
}

/** Adds the exam's skills to Skills (ones already there keep their on/off choice). Returns how many were new. */
export function addExamSkills(code: ExamCode): number {
  const store = useSkills.getState();
  const have = new Set(store.skills.map((s) => s.name));
  const fresh = byName(examSkillNames(code)).filter((s) => !have.has(s.name));
  fresh.forEach((s) => store.add(s));
  return fresh.length;
}
