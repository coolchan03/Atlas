import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { FirstRunStepId } from '../services/firstRun/firstRunSteps';

/** Which first-run steps the person chose to skip. Done steps need no record: they are read from the app's state. */
interface FirstRunState {
  skipped: FirstRunStepId[];
  skipStep: (id: FirstRunStepId) => void;
}

export const useFirstRunStore = create<FirstRunState>()(persist((set, get) => ({
  skipped: [],
  skipStep: (id) => {
    if (!get().skipped.includes(id)) set({ skipped: [...get().skipped, id] });
  },
}), { name: 'atlas-first-run', storage: createJSONStorage(() => AsyncStorage) }));
