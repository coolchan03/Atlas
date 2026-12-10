/**
 * The reading queue on the device. Every PDF or text document added to a project's knowledge base is queued to be read.
 * The queue rules are in readingQueue.ts; this module stores the items and marks them read.
 */
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { enqueueReading, type ReadingItem } from './readingQueue';

interface ReadingQueueState {
  items: ReadingItem[];
  /** Queues a document that was just added to a project. The document id keeps a re-add from queuing twice. */
  queueImported: (projectId: string, docId: number, fileName: string) => void;
  markRead: (id: string) => void;
}

export const useReadingQueue = create<ReadingQueueState>()(persist((set, get) => ({
  items: [],
  queueImported: (projectId, docId, fileName) => {
    const kind = fileName.toLowerCase().endsWith('.pdf') ? 'pdf' : 'text';
    set({ items: enqueueReading(get().items, { id: `doc-${docId}`, projectId, title: fileName, kind, status: 'queued' }) });
  },
  markRead: (id) => set({ items: get().items.map((i) => (i.id === id ? { ...i, status: 'read' as const } : i)) }),
}), {
  name: 'atlas.readingQueue.v1',
  storage: createJSONStorage(() => AsyncStorage),
  partialize: (s) => ({ items: s.items }),
}));
