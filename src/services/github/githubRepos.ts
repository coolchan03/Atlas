/** The repos the person allowed Atlas to use. Settings only: the token lives in the Keychain (githubToken.ts). */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { parseRepo } from './githubPolicy';

interface State {
  repos: string[];
  add: (full: string) => string | null;
  remove: (full: string) => void;
}

export const useGitHubRepos = create<State>()(persist((set, get) => ({
  repos: [],
  /** Adds a repo as "owner/name". Returns a problem message, or null when it was added. */
  add: (full) => {
    const parsed = parseRepo(full);
    if (!parsed) return 'Write the repo as owner/name, for example octocat/hello-world.';
    if (get().repos.some((r) => r.toLowerCase() === parsed.full.toLowerCase())) return null;
    set((s) => ({ repos: [...s.repos, parsed.full] }));
    return null;
  },
  remove: (full) => set((s) => ({ repos: s.repos.filter((r) => r !== full) })),
}), {
  name: 'atlas-github',
  storage: createJSONStorage(() => AsyncStorage),
  partialize: (s) => ({ repos: s.repos }),
}));
