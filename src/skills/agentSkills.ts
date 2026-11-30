/**
 * The skills a specialist agent (Accountant, Repair Helper, Home Chef...) works with. They come from the skill library, so
 * they apply the moment the agent is chosen, without the person adding each one under Skills first.
 */
import { DEFAULT_AGENTS, useAgentStore } from '../stores/agentStore';
import { SKILL_LIBRARY } from './library';
import { projectSkillNames } from './projectSkills';
import { examSkillNames } from './examSkills';
import type { ExamCode } from '../cpa/blueprints';
import { useSkills, type Skill } from './skillsStore';

/** Names of the skills this agent specialises in (none for an ordinary agent). */
export const agentSkillNames = (agentId: string | null | undefined): string[] =>
  (agentId ? useAgentStore.getState().getAgent(agentId)?.skills : undefined) ?? [];

/** The skills this agent specialises in, plus the ones the chat's project offers (an exam's project offers the exam's skills). */
export const specialistSkillNames = (agentId: string | null | undefined, projectId?: string | null, examCode?: string | null): string[] =>
  [...new Set([...agentSkillNames(agentId), ...projectSkillNames(projectId), ...(examCode ? examSkillNames(examCode as ExamCode) : [])])];

/** The installed skills, plus the agent's own and the project's library skills that are not installed yet (those are always on). */
export function skillsFor(agentId: string | null | undefined, projectId?: string | null, examCode?: string | null): Skill[] {
  const installed = useSkills.getState().skills;
  const own = specialistSkillNames(agentId, projectId, examCode)
    .filter((name) => !installed.some((s) => s.name === name))
    .flatMap((name) => SKILL_LIBRARY.filter((l) => l.name === name))
    .map((l): Skill => ({ ...l, enabled: true, addedAt: 0 }));
  return [...installed, ...own];
}

/**
 * The skills that belong to a built-in agent (Accountant, Code Helper, Repair Helper, Home Chef, Paperwork Reader). They live inside the agent: choosing the agent
 * switches them on, so the Skills list shows only the general ones and is not a pile of specialist names.
 */
const SPECIALIST_AGENTS = ['accountant', 'code-helper', 'repair-helper', 'home-chef', 'paperwork-reader'];
export const agentOwnedSkillNames = (): Set<string> => new Set(DEFAULT_AGENTS.filter((a) => SPECIALIST_AGENTS.includes(a.id)).flatMap((a) => a.skills ?? []));
