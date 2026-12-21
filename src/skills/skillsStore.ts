import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { ParsedSkill } from './parseSkill';

export interface Skill extends ParsedSkill { enabled: boolean; addedAt: number }

/** How many skills can be kept on the device at once (a big imported pack still fits). */
const SKILL_LIMIT = 600;

interface SkillsState {
  skills: Skill[];
  /** Adds a skill, or replaces the one with the same name (keeping whether it was switched on). */
  add: (skill: ParsedSkill) => void;
  /** Adds many skills at once (an imported pack); a name already there keeps its on/off state. */
  addMany: (skills: ParsedSkill[]) => void;
  remove: (name: string) => void;
  setEnabled: (name: string, on: boolean) => void;
}

/** Skills the person added. Text only: the text files that came with a skill (references, examples) are kept for it; scripts are not run. */
export const useSkills = create<SkillsState>()(persist((set) => ({
  skills: [],
  add: (skill) => set((s) => {
    const old = s.skills.find((x) => x.name === skill.name);
    const next: Skill = { ...skill, enabled: old?.enabled ?? true, addedAt: old?.addedAt ?? Date.now() };
    return { skills: [...s.skills.filter((x) => x.name !== skill.name), next].slice(-SKILL_LIMIT) };
  }),
  addMany: (skills) => set((s) => {
    const byName = new Map(s.skills.map((x) => [x.name, x] as const));
    for (const skill of skills) {
      const old = byName.get(skill.name);
      byName.set(skill.name, { ...skill, enabled: old?.enabled ?? true, addedAt: old?.addedAt ?? Date.now() });
    }
    return { skills: [...byName.values()].slice(-SKILL_LIMIT) };
  }),
  remove: (name) => set((s) => ({ skills: s.skills.filter((x) => x.name !== name) })),
  setEnabled: (name, on) => set((s) => ({ skills: s.skills.map((x) => (x.name === name ? { ...x, enabled: on } : x)) })),
}), { name: 'atlas-skills', storage: createJSONStorage(() => AsyncStorage), partialize: (s) => ({ skills: s.skills }) }));
