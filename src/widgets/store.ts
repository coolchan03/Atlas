/**
 * What the home-screen widget shows. The app sets it; the widget is redrawn whenever it changes (see sync.ts).
 * Persisted so the widget still shows the last content after a restart.
 */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { EMPTY_WIDGET, normalizeWidget, type WidgetContent } from './contract';

interface WidgetState {
  content: WidgetContent;
  setContent: (input: unknown) => void;
}

export const useWidgetContent = create<WidgetState>()(persist((set) => ({
  content: EMPTY_WIDGET,
  setContent: (input) => set({ content: normalizeWidget(input) }),
}), {
  name: 'atlas-widgets',
  storage: createJSONStorage(() => AsyncStorage),
  partialize: (s) => ({ content: s.content }),
}));
