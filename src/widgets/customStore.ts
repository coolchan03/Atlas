/**
 * The widget the person designs: one design and the permissions they have allowed. Persisted, so the home-screen widget keeps
 * its look after a restart. Every change goes through normalizeDesign, so a bad value can never reach the phone.
 */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { DEFAULT_DESIGN, MAX_ELEMENTS, normalizeDesign, type Element, type Permission, type WidgetDesign } from './design';

interface CustomWidgetState {
  design: WidgetDesign;
  granted: Permission[];
  setDesign: (patch: Partial<WidgetDesign>) => void;
  addElement: (element: Element) => void;
  updateElement: (index: number, patch: Partial<Element>) => void;
  removeElement: (index: number) => void;
  moveElement: (index: number, direction: -1 | 1) => void;
  setGranted: (permission: Permission, on: boolean) => void;
  reset: () => void;
}

const clean = (design: WidgetDesign): WidgetDesign => normalizeDesign(design).design;

export const useCustomWidget = create<CustomWidgetState>()(persist((set) => ({
  design: DEFAULT_DESIGN,
  granted: ['schedule'],
  setDesign: (patch) => set((s) => ({ design: clean({ ...s.design, ...patch }) })),
  addElement: (element) => set((s) => (s.design.elements.length >= MAX_ELEMENTS ? s : { design: clean({ ...s.design, elements: [...s.design.elements, element] }) })),
  updateElement: (index, patch) => set((s) => ({ design: clean({ ...s.design, elements: s.design.elements.map((e, i) => (i === index ? ({ ...e, ...patch } as Element) : e)) }) })),
  removeElement: (index) => set((s) => ({ design: clean({ ...s.design, elements: s.design.elements.filter((_, i) => i !== index) }) })),
  moveElement: (index, direction) => set((s) => {
    const to = index + direction;
    if (to < 0 || to >= s.design.elements.length) return s;
    const elements = [...s.design.elements];
    [elements[index], elements[to]] = [elements[to], elements[index]];
    return { design: clean({ ...s.design, elements }) };
  }),
  setGranted: (permission, on) => set((s) => ({ granted: on ? Array.from(new Set([...s.granted, permission])) : s.granted.filter((p) => p !== permission) })),
  reset: () => set({ design: DEFAULT_DESIGN, granted: ['schedule'] }),
}), {
  name: 'atlas-custom-widget',
  storage: createJSONStorage(() => AsyncStorage),
  partialize: (s) => ({ design: s.design, granted: s.granted }),
}));
