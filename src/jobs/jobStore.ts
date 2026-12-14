/** The person's job applications, kept on the phone. */
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { setStage, type Job, type JobStage } from './jobs';

export const MAX_JOBS = 300;

interface JobState {
  jobs: Job[];
  add: (job: Job) => boolean;
  update: (id: string, patch: Partial<Job>) => void;
  stage: (id: string, stage: JobStage) => void;
  remove: (id: string) => void;
}

export const useJobs = create<JobState>()(persist((set, get) => ({
  jobs: [],
  add: (job) => { if (get().jobs.length >= MAX_JOBS) return false; set((s) => ({ jobs: [job, ...s.jobs] })); return true; },
  update: (id, patch) => set((s) => ({ jobs: s.jobs.map((j) => (j.id === id ? { ...j, ...patch, id, updatedAt: Date.now() } : j)) })),
  stage: (id, stage) => set((s) => ({ jobs: s.jobs.map((j) => (j.id === id ? setStage(j, stage) : j)) })),
  remove: (id) => set((s) => ({ jobs: s.jobs.filter((j) => j.id !== id) })),
}), { name: 'atlas-jobs', storage: createJSONStorage(() => AsyncStorage) }));
