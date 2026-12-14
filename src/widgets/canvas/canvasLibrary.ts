/**
 * Saved canvas designs. The person keeps several named designs, puts any of them on the home-screen widget, and can share one as
 * text or paste one in. Every design is checked by normalizeCanvas on the way in and on the way out.
 */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { normalizeCanvas, type CanvasDesign } from './canvasDesign';

export const MAX_SAVED = 30;
const MAX_NAME = 40;

export interface SavedCanvas { name: string; design: CanvasDesign; savedAt: number }

/** A tidy name, or null when nothing usable was typed. */
export function cleanName(name: string): string | null {
  const n = name.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME);
  return n || null;
}

/** The list with this design saved under the name, replacing one of the same name (case ignored), newest first. */
export function withSaved(list: SavedCanvas[], entry: { name: string; design: CanvasDesign }, now: number): SavedCanvas[] | string {
  const { name, design } = entry;
  const clean = cleanName(name);
  if (!clean) return 'Give the design a name first.';
  const others = list.filter((s) => s.name.toLowerCase() !== clean.toLowerCase());
  if (others.length >= MAX_SAVED) return `You can keep up to ${MAX_SAVED} designs. Delete one first.`;
  // Each saved design needs its own id, so a placed widget showing one is never redrawn with another.
  const taken = new Set(others.map((s) => s.design.id));
  const id = taken.has(design.id) ? `${design.id.slice(0, 30)}-${now.toString(36)}` : design.id;
  return [{ name: clean, design: normalizeCanvas({ ...design, id }).design, savedAt: now }, ...others];
}

/** The text to share: the design with a marker so a pasted copy is recognised. */
export function exportText(name: string, design: CanvasDesign): string {
  return JSON.stringify({ atlasCanvas: 1, name, design }, null, 2);
}

/** Reads shared text, or a bare design. Returns the design, a suggested name and anything that had to change. */
export function importText(text: string): { name: string; design: CanvasDesign; issues: string[] } | string {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text.trim());
  } catch {
    return 'That text is not a widget design.';
  }
  if (!parsed || typeof parsed !== 'object') return 'That text is not a widget design.';
  const box = parsed as { atlasCanvas?: unknown; name?: unknown; design?: unknown };
  const raw = box.atlasCanvas !== undefined ? box.design : parsed;
  if (!raw || typeof raw !== 'object' || !Array.isArray((raw as { layers?: unknown }).layers)) return 'That text is not a widget design.';
  const { design, issues } = normalizeCanvas(raw);
  const given = typeof box.name === 'string' ? box.name : design.name;
  const name = (typeof given === 'string' && cleanName(given)) || 'Imported design';
  return { name, design, issues };
}

interface LibraryState {
  saved: SavedCanvas[];
  save: (name: string, design: CanvasDesign) => string | null;
  remove: (name: string) => void;
}

export const useCanvasLibrary = create<LibraryState>()(persist((set, get) => ({
  saved: [],
  save: (name, design) => {
    const next = withSaved(get().saved, { name, design }, Date.now());
    if (typeof next === 'string') return next;
    set({ saved: next });
    return null;
  },
  remove: (name) => set((s) => ({ saved: s.saved.filter((x) => x.name !== name) })),
}), {
  name: 'atlas-canvas-library',
  storage: createJSONStorage(() => AsyncStorage),
  partialize: (s) => ({ saved: s.saved }),
  merge: (persisted, current) => {
    const list = (persisted as { saved?: unknown } | undefined)?.saved;
    if (!Array.isArray(list)) return current;
    const saved = list
      .filter((x): x is SavedCanvas => !!x && typeof x === 'object' && typeof (x as SavedCanvas).name === 'string')
      .slice(0, MAX_SAVED)
      .map((x) => ({ name: x.name, design: normalizeCanvas(x.design).design, savedAt: Number(x.savedAt) || 0 }));
    return { ...current, saved };
  },
}));
