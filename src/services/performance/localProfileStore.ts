/** Saved performance profiles per device, model and engine version. Measured tuning results feed chooseStableProfile. */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { chooseStableProfile, profileKey, type LocalProfile, type ProfileTrial } from './localProfile';

interface LocalProfileState {
  profiles: LocalProfile[];
  trials: Record<string, ProfileTrial[]>;
  recordTuning: (input: {
    deviceId: string; modelId: string; engineVersion: string; trials: ProfileTrial[];
    overrideConfigId?: string; now?: number;
  }) => LocalProfile | null;
  setOverride: (key: string, configId?: string) => LocalProfile | null;
  forget: (key: string) => void;
}

export const useLocalProfiles = create<LocalProfileState>()(persist((set, get) => ({
  profiles: [],
  trials: {},
  recordTuning: (input) => {
    const key = profileKey(input.deviceId, input.modelId, input.engineVersion);
    const clean = input.trials
      .map((t) => ({ ...t, samples: t.samples.filter((n) => Number.isFinite(n) && n > 0) }))
      .filter((t) => t.samples.length > 0);
    const profile = chooseStableProfile({ ...input, trials: clean });
    set((s) => ({
      trials: { ...s.trials, [key]: clean },
      profiles: profile ? [...s.profiles.filter((p) => p.key !== key), profile] : s.profiles,
    }));
    return profile;
  },
  setOverride: (key, configId) => {
    const current = get().profiles.find((p) => p.key === key);
    const trials = get().trials[key] ?? [];
    if (!current || !trials.length) return null;
    const profile = chooseStableProfile({
      deviceId: current.deviceId, modelId: current.modelId, engineVersion: current.engineVersion,
      trials, ...(configId ? { overrideConfigId: configId } : {}), now: Date.now(),
    });
    if (!profile) return null;
    set((s) => ({ profiles: [...s.profiles.filter((p) => p.key !== key), profile] }));
    return profile;
  },
  forget: (key) => set((s) => {
    const { [key]: _removed, ...rest } = s.trials;
    return { trials: rest, profiles: s.profiles.filter((p) => p.key !== key) };
  }),
}), {
  name: 'atlas-local-profiles',
  storage: createJSONStorage(() => AsyncStorage),
  partialize: (s) => ({ profiles: s.profiles, trials: s.trials }),
}));
