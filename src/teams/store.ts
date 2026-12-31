import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { generateId } from '../utils/generateId';
import { cloneTeam, instantiatePreset, TEAM_PRESETS } from './presets';
import { uniqueName } from '../utils/uniqueName';
import type { RunJournalSnapshot } from './journal';
import type { Team, TeamCheckpoint, TeamPhase, TeamRunResult } from './types';

/** One line in the saved checkpoint history of a run, shown in the team panel and the workbench. */
export interface TeamCheckpointMark {
  at: string;
  phase: TeamPhase;
  label: string;
  transcriptCount?: number;
  stepsDone?: number;
}

/** A run of a team: its result, the task, checkpoints saved while it runs, and the project chat its transcript used. */
export interface TeamRunRecord extends TeamRunResult {
  teamId: string;
  task: string;
  at: string;
  conversationId?: string;
  /** True while the run is active. A saved record with true after an app close means the run was interrupted. */
  running?: boolean;
  /** The active model when the run started, for the workbench. */
  modelId?: string;
  checkpoint?: TeamCheckpoint;
  checkpoints?: TeamCheckpointMark[];
  /** Saved steps and receipts, used to resume without repeating a member turn or an action. */
  journal?: RunJournalSnapshot;
  /** The shared durable ledger job that mirrors this run (audit A01). */
  jobId?: string;
}

interface TeamState {
  teams: Team[];
  /** The latest run per team. */
  runs: Record<string, TeamRunRecord>;
  createFromPreset: (presetId: string) => Team | null;
  /** An empty team the person fills with their own members. */
  createBlank: () => Team;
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
        const made = instantiatePreset(preset, () => generateId(), now());
        const team = { ...made, name: uniqueName(made.name, get().teams.map((t) => t.name)) };
        set((s) => ({ teams: [...s.teams, team] }));
        return team;
      },
      createBlank: () => {
        const stamp = now();
        const team: Team = { id: generateId(), name: uniqueName('My team', get().teams.map((t) => t.name)), members: [], checks: [], roundLimit: 2, createdAt: stamp, updatedAt: stamp };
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
        const made = cloneTeam(source, () => generateId(), now());
        const copy = { ...made, name: uniqueName(made.name, get().teams.map((t) => t.name)) };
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
