/**
 * The canvas widget design being edited (the one new home-screen widgets show), what widgets may read, and the edit history for
 * undo and redo. Persisted so the home-screen widget keeps its look after a restart. Every change goes through normalizeCanvas,
 * so a bad value never reaches the phone. Layers inside groups are reached by a path: [2, 0] is the first layer of layer 2.
 */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { DEFAULT_CANVAS, MAX_LAYERS, newLayer, normalizeCanvas, type CanvasDesign, type Layer, type LayerKind } from './canvasDesign';
import type { CanvasPermission } from './canvasSources';

export type LayerPath = number | number[];
const MAX_HISTORY = 50;

interface CanvasState {
  design: CanvasDesign;
  granted: CanvasPermission[];
  past: CanvasDesign[];
  future: CanvasDesign[];
  /** Replaces the whole design. Returns what had to be changed or dropped. */
  setDesign: (input: unknown) => string[];
  updateLayer: (at: LayerPath, patch: Record<string, unknown>) => void;
  addLayer: (kind: LayerKind, into?: number[]) => void;
  removeLayer: (at: LayerPath) => void;
  moveLayer: (at: LayerPath, direction: -1 | 1) => void;
  duplicateLayer: (at: LayerPath) => void;
  /** Puts layers side by side into a new group, keeping where they are drawn. */
  groupLayers: (indexes: number[]) => void;
  setGranted: (permission: CanvasPermission, on: boolean) => void;
  undo: () => void;
  redo: () => void;
  reset: () => void;
}

const asPath = (at: LayerPath): number[] => (typeof at === 'number' ? [at] : at);

/** The layers with a change made to the list that holds the layer at `path` (the top list when the path has one step). */
export function editList(layers: Layer[], parent: number[], change: (list: Layer[]) => Layer[]): Layer[] {
  if (!parent.length) return change(layers);
  const [head, ...rest] = parent;
  return layers.map((l, i) => {
    if (i !== head) return l;
    if (l.kind === 'group') return { ...l, children: editList(l.children, rest, change) };
    if (l.kind === 'series' && rest.length === 0) return { ...l, item: change([l.item])[0] ?? l.item };
    if (l.kind === 'series') return { ...l, item: editList([l.item], rest.slice(1), change)[0] ?? l.item };
    return l;
  });
}

/** The layer at a path, or undefined. */
export function layerAt(layers: Layer[], at: LayerPath): Layer | undefined {
  const path = asPath(at);
  let list = layers;
  let found: Layer | undefined;
  for (const step of path) {
    found = list[step];
    if (!found) return undefined;
    list = found.kind === 'group' ? found.children : found.kind === 'series' ? [found.item] : [];
  }
  return found;
}

const copyName = (name: string): string => `${name.replace(/ copy( \d+)?$/, '')} copy`.slice(0, 40);

export const useCanvasWidget = create<CanvasState>()(persist((set, get) => {
  /** Saves a new design and keeps the one before it for undo. */
  const commit = (next: CanvasDesign): void => { set((s: CanvasState) => ({ design: next, past: [...s.past, s.design].slice(-MAX_HISTORY), future: [] })); };
  const withLayers = (layers: Layer[]): void => commit(normalizeCanvas({ ...get().design, layers }).design);
  const edit = (at: LayerPath, change: (list: Layer[], index: number) => Layer[]): void => {
    const path = asPath(at);
    const index = path[path.length - 1];
    withLayers(editList(get().design.layers, path.slice(0, -1), (list) => change(list, index)));
  };
  return {
    design: DEFAULT_CANVAS,
    granted: ['schedule'],
    past: [],
    future: [],
    setDesign: (input) => {
      const { design, issues } = normalizeCanvas(input);
      commit(design);
      return issues;
    },
    updateLayer: (at, patch) => edit(at, (list, i) => list.map((l, j) => (j === i ? ({ ...l, ...patch } as Layer) : l))),
    addLayer: (kind, into) => {
      const { design } = get();
      if (!into && design.layers.length >= MAX_LAYERS) return;
      const parent = into ? layerAt(design.layers, into) : undefined;
      const box = parent ? { width: parent.w, height: parent.h } : design;
      withLayers(editList(design.layers, into ?? [], (list) => [...list, newLayer(kind, box, list.length)]));
    },
    removeLayer: (at) => edit(at, (list, i) => list.filter((_, j) => j !== i)),
    moveLayer: (at, direction) => edit(at, (list, i) => {
      const to = i + direction;
      if (to < 0 || to >= list.length) return list;
      const out = [...list];
      [out[i], out[to]] = [out[to], out[i]];
      return out;
    }),
    duplicateLayer: (at) => edit(at, (list, i) => {
      const l = list[i];
      if (!l || list.length >= MAX_LAYERS) return list;
      return [...list.slice(0, i + 1), { ...l, name: copyName(l.name), x: l.x + 8, y: l.y + 8 } as Layer, ...list.slice(i + 1)];
    }),
    groupLayers: (indexes) => {
      const { design } = get();
      const picked = indexes.filter((i) => design.layers[i]).sort((a, b) => a - b);
      if (picked.length < 2) return;
      const members = picked.map((i) => design.layers[i]);
      const x = Math.min(...members.map((l) => l.x));
      const y = Math.min(...members.map((l) => l.y));
      const w = Math.max(...members.map((l) => l.x + l.w)) - x;
      const h = Math.max(...members.map((l) => l.y + l.h)) - y;
      const group = { kind: 'group', name: 'Group', x, y, w, h, children: members.map((l) => ({ ...l, x: l.x - x, y: l.y - y })) } as unknown as Layer;
      const rest = design.layers.filter((_, i) => !picked.includes(i));
      rest.splice(picked[0], 0, group);
      withLayers(rest);
    },
    setGranted: (permission, on) => set((s) => ({ granted: on ? Array.from(new Set([...s.granted, permission])) : s.granted.filter((p) => p !== permission) })),
    undo: () => set((s) => (s.past.length ? { design: s.past[s.past.length - 1], past: s.past.slice(0, -1), future: [s.design, ...s.future].slice(0, MAX_HISTORY) } : s)),
    redo: () => set((s) => (s.future.length ? { design: s.future[0], future: s.future.slice(1), past: [...s.past, s.design].slice(-MAX_HISTORY) } : s)),
    reset: () => commit(normalizeCanvas({ ...DEFAULT_CANVAS, id: get().design.id }).design),
  };
}, {
  name: 'atlas-canvas-widget',
  storage: createJSONStorage(() => AsyncStorage),
  partialize: (s) => ({ design: s.design, granted: s.granted }),
  merge: (persisted, current) => {
    const p = (persisted ?? {}) as Partial<CanvasState>;
    return { ...current, design: normalizeCanvas(p.design ?? DEFAULT_CANVAS).design, granted: Array.isArray(p.granted) ? p.granted : current.granted };
  },
}));
