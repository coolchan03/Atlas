import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { localUniqueId } from '../utils/uniqueId';
import type { Repeat } from './due';
import type { RunCondition } from './conditions';
import { dependencyChoice } from './dependencies';
import type { LegacyOvernightPlan, PlanItem } from '../overnight/plan';

export type TaskKind = 'prompt' | 'briefing' | 'overnight' | 'routine' | 'watch' | 'github' | 'coding' | 'youtube' | 'earnings' | 'news' | 'leads';

/** The steps of an overnight plan to run at the scheduled time, in order. Tasks saved before ordering hold the old shape, which still runs. */
export type OvernightPlanChoice = PlanItem[] | LegacyOvernightPlan;

export interface ScheduledTask {
  id: string;
  name: string;
  kind: TaskKind;
  /** What the AI is asked (a prompt task). Starting with /skill-name uses that skill. */
  prompt: string;
  /** A web page read (text only, nothing pressed) before the AI is asked. */
  url?: string;
  repeat: Repeat;
  hour: number;
  minute: number;
  weekday?: number;
  onceAt?: number;
  enabled: boolean;
  /** Defer a due task until the chosen device-power condition is satisfied. */
  condition?: RunCondition;
  /** Wait for a new successful occurrence of this prerequisite, in addition to the normal schedule. */
  afterTaskId?: string;
  /** Last prerequisite occurrence consumed by a successful run. */
  lastDependencyRunAt?: number;
  /** A routine runs these steps in order, each one given the answer before it. */
  steps?: string[];
  /** A watch keeps the page text it saw last, to tell whether it changed. A GitHub watch keeps its last snapshot here too (digest/githubWatch.ts). */
  lastText?: string;
  /** A briefing task also makes the briefing as one audio file, so it is ready to play or share. */
  saveAudio?: boolean;
  /** An overnight task runs these steps (see overnight/scheduled.ts). */
  plan?: OvernightPlanChoice;
  /** A daily lead check: the kind of lead, optional Craigslist area and the project it belongs to. */
  lead?: { kind: 'clients' | 'jobs'; area?: string; projectId?: string };
  createdAt: number;
  /** The time it last finished for (a scheduled time, not "now"), so it runs once per scheduled time. */
  lastRunAt?: number;
  /** The last attempt, so a failed run is tried again later, not in a loop. */
  lastTriedAt?: number;
  lastError?: string;
  /** The chat holding the last result, and whether the person has opened it. */
  lastChatId?: string;
  resultSeen?: boolean;
}

interface ScheduleState {
  tasks: ScheduledTask[];
  add: (t: Omit<ScheduledTask, 'id' | 'createdAt' | 'enabled'>) => string;
  update: (id: string, patch: Partial<ScheduledTask>) => void;
  remove: (id: string) => void;
}

export const useSchedule = create<ScheduleState>()(persist((set) => ({
  tasks: [],
  add: (t) => {
    const id = localUniqueId('task');
    set((s) => {
      if (t.afterTaskId !== undefined && !dependencyChoice(id, t.afterTaskId, s.tasks)) throw new Error('Invalid task dependency.');
      const lastDependencyRunAt = s.tasks.find(p => p.id === t.afterTaskId)?.lastRunAt;
      return { tasks: [...s.tasks, { ...t, id, enabled: true, createdAt: Date.now(), lastDependencyRunAt }] };
    });
    return id;
  },
  update: (id, patch) => set((s) => ({
    tasks: s.tasks.map(x => {
      if (x.id !== id) return x;
      if (!Object.prototype.hasOwnProperty.call(patch, 'afterTaskId') || patch.afterTaskId === x.afterTaskId) return { ...x, ...patch };
      if (patch.afterTaskId !== undefined && !dependencyChoice(id, patch.afterTaskId, s.tasks)) throw new Error('Invalid task dependency.');
      return { ...x, ...patch, lastDependencyRunAt: s.tasks.find(p => p.id === patch.afterTaskId)?.lastRunAt };
    }),
  })),
  remove: (id) => set((s) => ({ tasks: s.tasks.filter((x) => x.id !== id) })),
}), { name: 'atlas-schedule', storage: createJSONStorage(() => AsyncStorage), partialize: (s) => ({ tasks: s.tasks }) }));
