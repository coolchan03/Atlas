import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { ParsedSkill } from './parseSkill';
import { skillActivationCheck } from './skillGate';

export interface Skill extends ParsedSkill { enabled: boolean; addedAt: number }

/** A stored skill may be enabled only while its requirement gate allows it. */
const allowedNow = (skill: ParsedSkill): boolean => skillActivationCheck(skill).allowed;
const enabledFor = (skill: ParsedSkill, old: Skill | undefined): boolean => (old?.enabled ?? true) && allowedNow(skill);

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
    const next: Skill = { ...skill, enabled: enabledFor(skill, old), addedAt: old?.addedAt ?? Date.now() };
    return { skills: [...s.skills.filter((x) => x.name !== skill.name), next].slice(-SKILL_LIMIT) };
  }),
  addMany: (skills) => set((s) => {
    const byName = new Map(s.skills.map((x) => [x.name, x] as const));
    for (const skill of skills) {
      const old = byName.get(skill.name);
      byName.set(skill.name, { ...skill, enabled: enabledFor(skill, old), addedAt: old?.addedAt ?? Date.now() });
    }
    return { skills: [...byName.values()].slice(-SKILL_LIMIT) };
  }),
  remove: (name) => set((s) => ({ skills: s.skills.filter((x) => x.name !== name) })),
  // One gate for every switch: a blocked skill, or one needing an API key, stays off until it is ready.
  setEnabled: (name, on) => set((s) => ({
    skills: s.skills.map((x) => (x.name === name ? { ...x, enabled: on ? allowedNow(x) : false } : x)),
  })),
}), {
  name: 'atlas-skills', version: 2, storage: createJSONStorage(() => AsyncStorage),
  partialize: (s) => ({ skills: s.skills }),
  // Older versions could store blocked pack skills switched on. Turn them off once on upgrade.
  migrate: (persisted) => {
    const state = (persisted ?? {}) as { skills?: Skill[] };
    return { ...state, skills: (state.skills ?? []).map((skill) => ({ ...skill, enabled: !!skill.enabled && allowedNow(skill) })) };
  },
}));
