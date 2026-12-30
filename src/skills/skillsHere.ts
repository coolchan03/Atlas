/**
 * Which skills this version of the app can run at all. A skill that can never work here is not listed: one that
 * needs a script or program on anything but the Windows app (or a script it does not include), an app tool this version does
 * not have, or that names other platforms. Nothing is deleted; a hidden skill stays stored and syncs as before.
 * A skill that only needs setting up, such as a key or an MCP server, is still listed.
 */
import { currentTarget, type BuildTarget } from '../platform/featureSupport';
import { declaredToolIds, toolAvailableOnTarget } from '../platform/toolAvailability';
import { analyzeSkillCapability } from './skillCapabilities';
import type { ParsedSkill } from './parseSkill';

const PLATFORM_ALIAS: Record<string, BuildTarget> = { win32: 'windows', windows: 'windows', android: 'android', web: 'web', browser: 'web' };
const seen = new Map<BuildTarget, WeakMap<ParsedSkill, boolean>>();
const tools = new Map<BuildTarget, string[]>();

function toolsOn(target: BuildTarget): string[] {
  let list = tools.get(target);
  if (!list) { list = declaredToolIds().filter((id) => toolAvailableOnTarget(id, target)); tools.set(target, list); }
  return list;
}

function check(skill: ParsedSkill, target: BuildTarget): boolean {
  const named = (skill.platforms ?? []).map((p) => PLATFORM_ALIAS[p.trim().toLowerCase()]).filter(Boolean);
  if (named.length && !named.includes(target)) return false;
  const need = analyzeSkillCapability(skill, { platform: target, availableTools: toolsOn(target), runsScripts: target === 'windows' });
  if (need.scripts.length && !need.scriptsRun) return false;
  if (target === 'windows') return true;
  return need.programs.length === 0 && need.missingTools.length === 0;
}

/** True when the skill can be used on this version. The answer is kept, since a skill's text does not change. */
export function runsOnThisBuild(skill: ParsedSkill, target: BuildTarget = currentTarget()): boolean {
  let byTarget = seen.get(target);
  if (!byTarget) { byTarget = new WeakMap(); seen.set(target, byTarget); }
  let answer = byTarget.get(skill);
  if (answer === undefined) { answer = check(skill, target); byTarget.set(skill, answer); }
  return answer;
}

export const skillsForThisBuild = <T extends ParsedSkill>(skills: readonly T[], target: BuildTarget = currentTarget()): T[] => skills.filter((s) => runsOnThisBuild(s, target));
