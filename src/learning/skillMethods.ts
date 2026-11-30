/**
 * The skill that fits a learning task becomes the learner's METHOD, and the judge checks the report followed it. A task about tax
 * research is studied the way the tax-research skill says (facts, authority in order of weight, what each source can support, a
 * cited conclusion); a legal task the way the legal-research and case-brief skills say. The same matcher chat uses picks the skill, from
 * the skills the person installed, the ones the learning agent specialises in, and the research and exam methods that ship with Atlas.
 * The sources still decide what is true: a method says how to work, never what is correct.
 */
import { agentSkillNames, skillsFor } from '../skills/agentSkills';
import { EXAM_SKILL_LIBRARY } from '../skills/examSkills';
import { pickSkill } from '../skills/selectSkills';
import type { Skill } from '../skills/skillsStore';

/** The shipped skills that are about HOW to study or research a subject (not the ones about practice schedules or writing style). */
const RESEARCH_METHODS = ['cpa-tax-research', 'tax-position-memo', 'legal-research-plan', 'case-brief', 'financial-statement-reader', 'cpa-exam-tutor', 'bar-exam-tutor'];
/** Methods about law and tax: the judge also checks that every citation in the report is in the sources. */
const CITING_METHODS = ['cpa-tax-research', 'tax-position-memo', 'legal-research-plan', 'case-brief', 'bar-exam-tutor'];

const LEARNER_CHARS = 1100;
const JUDGE_CHARS = 500;

export interface Method { name: string; body: string; cites: boolean }

/** The method for this task, or null when no skill fits well enough (the same threshold chat uses). */
export function methodFor(task: string, agentId: string): Method | null {
  const shipped: Skill[] = EXAM_SKILL_LIBRARY.filter((s) => RESEARCH_METHODS.includes(s.name)).map((s) => ({ ...s, enabled: true, addedAt: 0 }));
  const mine = skillsFor(agentId);
  const all = [...mine, ...shipped.filter((s) => !mine.some((m) => m.name === s.name))];
  const found = pickSkill(task, all, agentSkillNames(agentId));
  return found ? { name: found.name, body: found.body, cites: CITING_METHODS.includes(found.name) } : null;
}

/** Added to the learner's instructions: how to work, with the sources still deciding what is true. */
export function learnerMethodNote(m: Method | null): string {
  return m ? `\n\nMETHOD for this kind of task (the skill "${m.name}"). Work this way when you research and write, but the sources decide what is true:\n${m.body.slice(0, LEARNER_CHARS)}` : '';
}

/** Added to the judge's instructions: did the report follow the method, and are its citations really in the sources. */
export function judgeMethodNote(m: Method | null): string {
  if (!m) return '';
  const cites = m.cites ? ' Check every case, section, ruling or citation the report names against the sources it had: one that is not in them is unverified, and counts against it.' : '';
  return `\nThe learner was told to follow the skill "${m.name}", which says: ${m.body.slice(0, JUDGE_CHARS)} Say in one line if the report did not follow it.${cites}`;
}
