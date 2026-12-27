/**
 * The skills a chat specialises in. A specialist agent (Accountant, Repair Helper, Home Chef...) and a kind of project
 * (Accounting, Coding, Research...) each name skills from the library, so they apply the moment the agent or project is
 * chosen, without the person adding each one under Skills first. One place decides it, for the prompt note and for the two
 * tools that load a skill (activate_skill and work_in_steps), so a skill the prompt offers is always one those tools can load.
 */
import { useAgentStore } from '../stores/agentStore';
import { effectiveAgentIdForChatLive } from '../agents/effectiveAgentLive';
import { projectType } from '../projects/projectTypes';
import { findCatalogSkill } from './catalog';
import { useSkills, type Skill } from './skillsStore';
import { skillActivationCheck } from './skillGate';

/** What is needed of a chat to decide its skills. */
export type SkillChat = { agentId?: string | null; projectId?: string | null; isPrivate?: boolean } | null | undefined;

/** The built-in Accountant agent id, kept for callers that refer to it. */
export const ACCOUNTANT_AGENT_ID = 'accountant';

/** Names of the skills this agent specialises in (none for an ordinary agent). */
export const agentSkillNames = (agentId: string | null | undefined): string[] => {
  return (agentId ? useAgentStore.getState().getAgent(agentId)?.skills : undefined) ?? [];
};

/** Names of the skills the chat's kind of project specialises in. A private chat is not treated as part of a project. */
export function projectSkillNames(chat: SkillChat): string[] {
  const projectId = chat?.isPrivate ? undefined : chat?.projectId;
  if (!projectId) return [];
  // Required lazily: the project store pulls in storage and retrieval, which the skill modules do not otherwise need.
  const { useProjectStore } = require('../stores/projectStore') as typeof import('../stores/projectStore');
  const project = useProjectStore.getState().getProject(projectId);
  return project ? projectType(project.kind).skills ?? [] : [];
}

/** The agent's specialties first, then the project kind's, without repeats. */
export const chatSkillNames = (chat: SkillChat): string[] =>
  [...new Set([...agentSkillNames(effectiveAgentIdForChatLive(chat ?? null)), ...projectSkillNames(chat)])];

/** The installed skills, plus the catalog skills (curated or bundled pack) the given specialties name that are not installed yet (always on when their gate allows it). */
function withSpecialties(names: string[]): Skill[] {
  const installed = useSkills.getState().skills;
  const installedNames = new Set(installed.map((s) => s.name));
  const seen = new Set<string>();
  const own: Skill[] = [];
  for (const name of names) {
    if (installedNames.has(name) || seen.has(name)) continue;
    seen.add(name);
    const skill = findCatalogSkill(name);
    if (skill) own.push({ ...skill, enabled: skillActivationCheck(skill).allowed, addedAt: 0 });
  }
  return [...installed, ...own];
}

/** The installed skills, plus the agent's own library skills that are not installed yet. */
export const skillsFor = (agentId: string | null | undefined): Skill[] => withSpecialties(agentSkillNames(agentId));

/** Every skill a chat can use: installed ones, plus its agent's and its project kind's library skills. */
export const chatSkills = (chat: SkillChat): Skill[] => withSpecialties(chatSkillNames(chat));

/** The enabled skill of this name that the chat can use, or undefined. A leading slash and letter case are ignored. */
export function findChatSkill(chat: SkillChat, name: string): Skill | undefined {
  const wanted = name.trim().toLowerCase().replace(/^\//, '');
  return wanted ? chatSkills(chat).find((s) => s.enabled && s.name === wanted && skillActivationCheck(s).allowed) : undefined;
}
