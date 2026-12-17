/**
 * Shell choices that belong to the workspace layout (not the theme and not the chat look), kept per device: whether the
 * desktop sidebar is collapsed to icons and whether the inspector pane is open. Saved, so the next start restores them.
 */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';

interface ShellPrefs {
  sidebarCollapsed: boolean;
  inspectorOpen: boolean;
  setSidebarCollapsed: (on: boolean) => void;
  setInspectorOpen: (on: boolean) => void;
  toggleSidebar: () => void;
  toggleInspector: () => void;
}

export const useShellPrefs = create<ShellPrefs>()(persist((set) => ({
  sidebarCollapsed: false,
  inspectorOpen: false,
  setSidebarCollapsed: (on) => set({ sidebarCollapsed: on }),
  setInspectorOpen: (on) => set({ inspectorOpen: on }),
  toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
  toggleInspector: () => set((s) => ({ inspectorOpen: !s.inspectorOpen })),
}), { name: 'atlantis-shell-prefs', version: 1, storage: createJSONStorage(() => AsyncStorage) }));
