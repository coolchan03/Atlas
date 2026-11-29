/**
 * Typing "/" at the start of a message lists the skills that can be called by name; typing more letters narrows the list. Pure, so it is
 * tested without a device. Only skills that are switched on and can be called with /name are offered.
 */
import type { Skill } from './skillsStore';

export interface SkillSuggestion { name: string; description: string }

/** The text typed after the "/" while the person is still on the skill's name (no space yet), or null when they are not choosing a skill. */
export function skillQuery(message: string): string | null {
  const m = /^\s*\/([a-z0-9-]*)$/i.exec(message);
  return m ? m[1].toLowerCase() : null;
}

/** Every callable skill whose name matches what has been typed: names that start with it first, then names that contain it, each group in alphabetical order. */
export function suggestSkills(message: string, skills: Skill[]): SkillSuggestion[] {
  const q = skillQuery(message);
  if (q === null) return [];
  const callable = skills.filter((s) => s.enabled && s.userInvocable);
  const rank = (s: Skill): number => (!q || s.name.startsWith(q) ? 0 : s.name.includes(q) ? 1 : 2);
  return callable.filter((s) => rank(s) < 2).sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name)).map((s) => ({ name: s.name, description: s.description }));
}

/** The message with the chosen skill filled in, and a space so the person can carry on typing the request. */
export const fillSkill = (name: string): string => `/${name} `;
