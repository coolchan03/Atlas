import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { localUniqueId } from '../utils/uniqueId';
import { setCallTap } from '../pc/client';
import { checkStep, cleanSteps, MAX_STEPS, type Macro, type MacroStep } from './macros';

interface State {
  macros: Macro[];
  /** Steps noted so far while recording (not saved until stopped). */
  recording: MacroStep[] | null;
  startRecording: () => void;
  /** Ends recording and saves the steps as a macro (nothing is saved when no step was recorded). */
  stopRecording: (name: string) => Macro | null;
  cancelRecording: () => void;
  add: (name: string, steps: MacroStep[]) => Macro | { error: string };
  update: (id: string, patch: { name?: string; steps?: MacroStep[] }) => void;
  remove: (id: string) => void;
}

/** Saved macros (part of backups). While recording, each PC action that Atlas does and that may be in a macro is noted. */
export const useMacros = create<State>()(persist((set, get) => ({
  macros: [], recording: null,
  startRecording: () => {
    set({ recording: [] });
    setCallTap((action, args) => {
      const step = { action, args };
      if (get().recording && !checkStep(step) && get().recording!.length < MAX_STEPS) set((s) => ({ recording: [...(s.recording ?? []), step] }));
    });
  },
  stopRecording: (name) => {
    setCallTap(null);
    const steps = get().recording ?? [];
    set({ recording: null });
    if (!steps.length) return null;
    const r = get().add(name, steps);
    return 'error' in r ? null : r;
  },
  cancelRecording: () => { setCallTap(null); set({ recording: null }); },
  add: (name, steps) => {
    const cleaned = cleanSteps(steps);
    if (!cleaned.steps.length) return { error: 'A macro needs at least one step.' };
    if (get().macros.length >= 50) return { error: 'You can keep up to 50 macros.' };
    const macro: Macro = { id: localUniqueId('macro'), name: name.trim().slice(0, 60) || 'Macro', steps: cleaned.steps, createdAt: Date.now() };
    set((s) => ({ macros: [macro, ...s.macros] }));
    return macro;
  },
  update: (id, patch) => set((s) => ({ macros: s.macros.map((m) => (m.id === id ? { ...m, ...(patch.name !== undefined ? { name: patch.name.trim().slice(0, 60) || m.name } : {}), ...(patch.steps ? { steps: cleanSteps(patch.steps).steps } : {}) } : m)) })),
  remove: (id) => set((s) => ({ macros: s.macros.filter((m) => m.id !== id) })),
}), { name: 'atlas-macros', storage: createJSONStorage(() => AsyncStorage), partialize: (s) => ({ macros: s.macros }) }));
