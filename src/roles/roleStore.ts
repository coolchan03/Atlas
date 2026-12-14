/**
 * The app's one role runner, saved to device storage, and a thin projection of its state for the status card.
 * The runner owns the state; the store only mirrors it for the screen (see `onChange`). Each step is one turn of the
 * chat tool loop (roleStep.ts).
 */
import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { RoleRunner, type RoleRunState } from './roleRunner';
import { makeStepExecutor } from './roleStep';
import { alertRoleChange } from './roleAlerts';

const STORAGE_KEY = 'atlas.roleRunner.v1';

export const useRoleRunState = create<{ state: RoleRunState | null }>(() => ({ state: null }));

export const roleRunner = new RoleRunner({
  storage: {
    load: () => AsyncStorage.getItem(STORAGE_KEY),
    save: (value) => AsyncStorage.setItem(STORAGE_KEY, value),
  },
  execute: makeStepExecutor(),
  now: () => Date.now(),
  // The runner mutates its state in place, so the projection gets a copy: a new reference is what makes the card re-render.
  // Hand-off notices (a question, a stop, the end of the list) go to the phone once each.
  onChange: (state) => { useRoleRunState.setState({ state: state ? { ...state } : null }); alertRoleChange(state); },
});
