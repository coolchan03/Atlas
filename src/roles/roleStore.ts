/**
 * The app's one role runner, saved to device storage, and a thin projection of its state for the status card.
 * The runner owns the state; the store only mirrors it for the screen (see `onChange`).
 *
 * Steps are not wired to any tool yet: the default executor reports each step as failed, so a role stops after its
 * retries and says why. Connecting a real step runner means passing another executor to `new RoleRunner(...)`.
 */
import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { RoleRunner, type RoleRunState, type StepExecutor } from './roleRunner';

const STORAGE_KEY = 'atlas.roleRunner.v1';

export const useRoleRunState = create<{ state: RoleRunState | null }>(() => ({ state: null }));

export const noStepRunner: StepExecutor = async () => ({
  outcome: { kind: 'failed', error: 'No step runner is connected to roles yet, so this task cannot run.' },
});

export const roleRunner = new RoleRunner({
  storage: {
    load: () => AsyncStorage.getItem(STORAGE_KEY),
    save: (value) => AsyncStorage.setItem(STORAGE_KEY, value),
  },
  execute: noStepRunner,
  now: () => Date.now(),
  // The runner mutates its state in place, so the projection gets a copy: a new reference is what makes the card re-render.
  onChange: (state) => useRoleRunState.setState({ state: state ? { ...state } : null }),
});
