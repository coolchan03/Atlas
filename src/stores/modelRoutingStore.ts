import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { DEFAULT_ROUTING, normalizeRouting, type RoutingConfig } from '../services/modelRouting';

type State = RoutingConfig & { setRouting: (patch: Partial<RoutingConfig>) => void };
export const useModelRouting = create<State>()(persist((set) => ({
  ...DEFAULT_ROUTING,
  setRouting: patch => set(s => normalizeRouting({ ...s, ...patch })),
}), {
  name: 'atlas-model-routing',
  storage: createJSONStorage(() => AsyncStorage),
  partialize: s => normalizeRouting(s),
  merge: (saved, current) => ({ ...current, ...normalizeRouting(saved) }),
}));
