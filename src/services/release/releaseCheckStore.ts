import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import type { ReleaseCheckStatus } from './releaseChecklist';

export interface ReleaseCheckState {
  statuses: Record<string, ReleaseCheckStatus>;
  setStatus: (key: string, status: ReleaseCheckStatus) => void;
  reset: () => void;
}

/** Stays on this device. The release evidence files still need real logs and screenshots. */
export const useReleaseCheck = create<ReleaseCheckState>()(persist((set) => ({
  statuses: {},
  setStatus: (key, status) => set((state) => ({ statuses: { ...state.statuses, [key]: status } })),
  reset: () => set({ statuses: {} }),
}), { name: 'atlas-release-check-v1', storage: createJSONStorage(() => AsyncStorage) }));
