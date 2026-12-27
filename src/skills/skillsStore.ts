import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { ParsedSkill } from './parseSkill';
import { skillActivationCheck } from './skillGate';
import {
  DEFAULT_SKILL_RETENTION, enforceSkillRetention, normalizeRetention, parseSkillsExport, restoreArchivedSkill,
  serializeSkillsExport,
  type ArchivedSkill, type SkillArchiveNotice, type SkillRetention,
} from './skillsRetention';

export interface Skill extends ParsedSkill { enabled: boolean; addedAt: number }

/** A stored skill may be enabled only while its requirement gate allows it. */
const allowedNow = (skill: ParsedSkill): boolean => skillActivationCheck(skill).allowed;
const enabledFor = (skill: ParsedSkill, old: Skill | undefined): boolean => (old?.enabled ?? true) && allowedNow(skill);

export interface SkillImportOutcome { ok: boolean; imported: number; skipped: number; error?: string }

interface SkillsState {
  skills: Skill[];
  archived: ArchivedSkill[];
  retention: SkillRetention;
  lastArchiveNotice: SkillArchiveNotice | null;
  /** Adds a skill, or replaces the one with the same name (keeping whether it was switched on). Overflow is archived. */
  add: (skill: ParsedSkill) => void;
  /** Adds many skills at once (an imported pack); a name already there keeps its on/off state. Overflow is archived. */
  addMany: (skills: ParsedSkill[]) => void;
  /** Moves a skill into the archive. Nothing is deleted. */
  remove: (name: string) => void;
  setEnabled: (name: string, on: boolean) => void;
  restore: (name: string) => { restored: boolean; reason?: string };
  deleteArchived: (name: string) => void;
  clearArchive: () => void;
  setRetention: (next: Partial<SkillRetention>) => void;
  exportData: () => string;
  importData: (raw: string) => SkillImportOutcome;
  dismissArchiveNotice: () => void;
}

/** Skills the person added. Text only: reference text files are kept for a skill; scripts are not run. */
export const useSkills = create<SkillsState>()(persist((set, get) => ({
  skills: [],
  archived: [],
  retention: DEFAULT_SKILL_RETENTION,
  lastArchiveNotice: null,
  add: (skill) => set((s) => {
    const old = s.skills.find((x) => x.name === skill.name);
    const next: Skill = { ...skill, enabled: enabledFor(skill, old), addedAt: old?.addedAt ?? Date.now() };
    const list = [...s.skills.filter((x) => x.name !== skill.name), next];
    const out = enforceSkillRetention({ skills: list, archived: s.archived, retention: s.retention });
    return {
      skills: out.active, archived: out.archived,
      lastArchiveNotice: out.moved.length ? { at: Date.now(), moved: out.moved } : s.lastArchiveNotice,
    };
  }),
  addMany: (skills) => set((s) => {
    const byName = new Map(s.skills.map((x) => [x.name, x] as const));
    for (const skill of skills) {
      const old = byName.get(skill.name);
      byName.set(skill.name, { ...skill, enabled: enabledFor(skill, old), addedAt: old?.addedAt ?? Date.now() });
    }
    const out = enforceSkillRetention({ skills: [...byName.values()], archived: s.archived, retention: s.retention });
    return {
      skills: out.active, archived: out.archived,
      lastArchiveNotice: out.moved.length ? { at: Date.now(), moved: out.moved } : s.lastArchiveNotice,
    };
  }),
  remove: (name) => set((s) => {
    const target = s.skills.find((x) => x.name === name);
    if (!target) return {};
    const archived = new Map(s.archived.map((x) => [x.name, x] as const));
    archived.set(name, { ...target, enabled: false, archivedAt: Date.now(), archiveReason: 'manual' });
    return { skills: s.skills.filter((x) => x.name !== name), archived: [...archived.values()] };
  }),
  // One gate for every switch: a blocked skill, or one needing an API key, stays off until it is ready.
  setEnabled: (name, on) => set((s) => ({
    skills: s.skills.map((x) => (x.name === name ? { ...x, enabled: on ? allowedNow(x) : false } : x)),
  })),
  restore: (name) => {
    const s = get();
    const out = restoreArchivedSkill({ skills: s.skills, archived: s.archived, retention: s.retention, name });
    if (!out.restored) return { restored: false, reason: out.reason };
    set({ skills: out.active, archived: out.archived });
    return { restored: true };
  },
  deleteArchived: (name) => set((s) => ({ archived: s.archived.filter((x) => x.name !== name) })),
  clearArchive: () => set({ archived: [], lastArchiveNotice: null }),
  setRetention: (next) => set((s) => {
    const retention = normalizeRetention({ ...s.retention, ...next });
    const out = enforceSkillRetention({ skills: s.skills, archived: s.archived, retention });
    return {
      retention, skills: out.active, archived: out.archived,
      lastArchiveNotice: out.moved.length ? { at: Date.now(), moved: out.moved } : s.lastArchiveNotice,
    };
  }),
  exportData: () => {
    const s = get();
    return serializeSkillsExport({ skills: s.skills, archived: s.archived, retention: s.retention });
  },
  importData: (raw) => {
    try {
      const s = get();
      const out = parseSkillsExport(raw, { skills: s.skills, archived: s.archived, retention: s.retention });
      const skills = out.skills.map((skill) => ({ ...skill, enabled: skill.enabled && allowedNow(skill) }));
      set({
        skills, archived: out.archived, retention: out.retention,
        lastArchiveNotice: out.archived.length ? { at: Date.now(), moved: [] } : s.lastArchiveNotice,
      });
      return { ok: true, imported: out.imported, skipped: out.skipped };
    } catch (error) {
      return { ok: false, imported: 0, skipped: 0, error: error instanceof Error ? error.message : String(error) };
    }
  },
  dismissArchiveNotice: () => set({ lastArchiveNotice: null }),
}), {
  name: 'atlas-skills', version: 3, storage: createJSONStorage(() => AsyncStorage),
  partialize: (s) => ({ skills: s.skills, archived: s.archived, retention: s.retention }),
  // Older versions could store blocked pack skills switched on. Turn them off once on upgrade.
  // Migration is transactional: bad rows are skipped, never thrown away silently.
  migrate: (persisted) => {
    const state = (persisted ?? {}) as { skills?: unknown; archived?: unknown; retention?: unknown };
    const rawSkills = Array.isArray(state.skills) ? state.skills : [];
    const clean = (value: unknown): value is ParsedSkill & { enabled?: boolean; addedAt?: number } => {
      const record = value as Record<string, unknown> | null;
      return !!record && typeof record.name === 'string' && typeof record.body === 'string' && typeof record.description === 'string';
    };
    const skills: Skill[] = rawSkills.filter(clean).map((skill) => ({
      ...(skill as ParsedSkill), enabled: !!skill.enabled && allowedNow(skill as ParsedSkill), addedAt: Number(skill.addedAt) || Date.now(),
    }));
    const archived: ArchivedSkill[] = (Array.isArray(state.archived) ? state.archived : []).filter(clean).map((item) => ({
      ...(item as ParsedSkill), enabled: false, addedAt: Number(item.addedAt) || Date.now(),
      archivedAt: Number((item as ArchivedSkill).archivedAt) || Date.now(),
      archiveReason: (item as ArchivedSkill).archiveReason === 'manual' ? 'manual' as const : 'retention' as const,
    }));
    const retention = normalizeRetention(state.retention);
    const out = enforceSkillRetention({ skills, archived, retention });
    return { skills: out.active, archived: out.archived, retention, lastArchiveNotice: null };
  },
}));
