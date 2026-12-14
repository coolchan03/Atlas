/** The ontology, kept on the device and in backups. Changes go through graph.ts so the rules live in one place. */
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { emptyGraph, validGraph, type Graph } from './graph';

interface OntologyState extends Graph {
  apply: (change: (g: Graph) => Graph) => void;
  clear: () => void;
}

export const useOntology = create<OntologyState>()(persist((set, get) => ({
  ...emptyGraph(),
  apply: (change) => {
    const next = change({ things: get().things, links: get().links });
    set({ things: next.things, links: next.links });
  },
  clear: () => set(emptyGraph()),
}), {
  name: 'atlas-ontology',
  version: 1,
  storage: createJSONStorage(() => AsyncStorage),
  partialize: (s) => ({ things: s.things, links: s.links }),
  merge: (saved, current) => ({ ...current, ...validGraph(saved) }),
}));
