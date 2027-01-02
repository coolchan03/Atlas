import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { localUniqueId } from '../utils/uniqueId';
import { dependencyChoice } from './dependencies';
import type { ScheduledTask } from './types';
import { registerProjectCleaner } from '../stores/storeRefs';
export type { ScheduledTask, TaskKind, OvernightPlanChoice } from './types';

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

registerProjectCleaner('schedule', (projectId) => {
  useSchedule.setState((state: any) => ({
    tasks: state.tasks.filter((task: any) => task.lead?.projectId !== projectId),
  }));
});
