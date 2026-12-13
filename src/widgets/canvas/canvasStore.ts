/**
 * The canvas widget the person (or the model, with their yes) designs, and what it may read. Persisted so the home-screen widget
 * keeps its look after a restart. Every change goes through normalizeCanvas, so a bad value never reaches the phone.
 */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { DEFAULT_CANVAS, MAX_LAYERS, newLayer, normalizeCanvas, type CanvasDesign, type Layer, type LayerKind } from './canvasDesign';
import type { CanvasPermission } from './canvasSources';

interface CanvasState {
  design: CanvasDesign;
  granted: CanvasPermission[];
  /** Replaces the whole design. Returns what had to be changed or dropped. */
  setDesign: (input: unknown) => string[];
  updateLayer: (index: number, patch: Record<string, unknown>) => void;
  addLayer: (kind: LayerKind) => void;
  removeLayer: (index: number) => void;
  moveLayer: (index: number, direction: -1 | 1) => void;
  setGranted: (permission: CanvasPermission, on: boolean) => void;
  reset: () => void;
}

const withLayers = (design: CanvasDesign, layers: Layer[]): CanvasDesign => normalizeCanvas({ ...design, layers }).design;

export const useCanvasWidget = create<CanvasState>()(persist((set, get) => ({
  design: DEFAULT_CANVAS,
  granted: ['schedule'],
  setDesign: (input) => {
    const { design, issues } = normalizeCanvas(input);
    set({ design });
    return issues;
  },
  updateLayer: (index, patch) => set((s) => ({ design: withLayers(s.design, s.design.layers.map((l, i) => (i === index ? ({ ...l, ...patch } as Layer) : l))) })),
  addLayer: (kind) => {
    const { design } = get();
    if (design.layers.length >= MAX_LAYERS) return;
    set({ design: withLayers(design, [...design.layers, newLayer(kind, design, design.layers.length)]) });
  },
  removeLayer: (index) => set((s) => ({ design: withLayers(s.design, s.design.layers.filter((_, i) => i !== index)) })),
  moveLayer: (index, direction) => set((s) => {
    const to = index + direction;
    if (to < 0 || to >= s.design.layers.length) return s;
    const layers = [...s.design.layers];
    [layers[index], layers[to]] = [layers[to], layers[index]];
    return { design: withLayers(s.design, layers) };
  }),
  setGranted: (permission, on) => set((s) => ({ granted: on ? Array.from(new Set([...s.granted, permission])) : s.granted.filter((p) => p !== permission) })),
  reset: () => set({ design: DEFAULT_CANVAS, granted: ['schedule'] }),
}), {
  name: 'atlas-canvas-widget',
  storage: createJSONStorage(() => AsyncStorage),
  partialize: (s) => ({ design: s.design, granted: s.granted }),
  merge: (persisted, current) => {
    const p = (persisted ?? {}) as Partial<CanvasState>;
    return { ...current, design: normalizeCanvas(p.design ?? DEFAULT_CANVAS).design, granted: Array.isArray(p.granted) ? p.granted : current.granted };
  },
}));
