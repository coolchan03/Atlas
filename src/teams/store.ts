import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { generateId } from '../utils/generateId';
import { cloneTeam, instantiatePreset, TEAM_PRESETS } from './presets';
import type { Team, TeamRunResult } from './types';

/** A finished run: its result, the task, and the project chat its transcript was saved to. */
export interface TeamRunRecord extends TeamRunResult {
  teamId: string;
  task: string;
  at: string;
  conversationId?: string;
}

interface TeamState {
  teams: Team[];
  /** The latest run per team. */
  runs: Record<string, TeamRunRecord>;
  createFromPreset: (presetId: string) => Team | null;
  saveTeam: (team: Team) => void;
  cloneTeam: (teamId: string) => Team | null;
  deleteTeam: (teamId: string) => void;
  recordRun: (record: TeamRunRecord) => void;
}

const now = (): string => new Date().toISOString();

export const useTeamStore = create<TeamState>()(
  persist(
    (set, get) => ({
      teams: [],
      runs: {},
      createFromPreset: (presetId) => {
        const preset = TEAM_PRESETS.find((p) => p.id === presetId);
        if (!preset) return null;
        const team = instantiatePreset(preset, () => generateId(), now());
        set((s) => ({ teams: [...s.teams, team] }));
        return team;
      },
      saveTeam: (team) =>
        set((s) => ({
          teams: s.teams.some((t) => t.id === team.id)
            ? s.teams.map((t) => (t.id === team.id ? { ...team, updatedAt: now() } : t))
            : [...s.teams, { ...team, updatedAt: now() }],
        })),
      cloneTeam: (teamId) => {
        const source = get().teams.find((t) => t.id === teamId);
        if (!source) return null;
        const copy = cloneTeam(source, () => generateId(), now());
        set((s) => ({ teams: [...s.teams, copy] }));
        return copy;
      },
      deleteTeam: (teamId) =>
        set((s) => {
          const runs = { ...s.runs };
          delete runs[teamId];
          return { teams: s.teams.filter((t) => t.id !== teamId), runs };
        }),
      recordRun: (record) => set((s) => ({ runs: { ...s.runs, [record.teamId]: record } })),
    }),
    {
      name: 'atlas-teams-storage',
      storage: createJSONStorage(() => AsyncStorage),
    },
  ),
);
