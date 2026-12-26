/** Sources the person saved for a topic. Kept on this device only, with the citation shown when it was saved. */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { ExamSourceSuggestion } from './suggestions';

export interface SavedExamSource {
  /** Stable id for this topic and source, so saving the same source twice updates one row. */
  key: string;
  topic: string;
  savedAt: number;
  suggestion: ExamSourceSuggestion;
}

/** One plain key for a topic, so extra spaces and letter case do not split saved sources. */
export function normalizeTopic(topic: string): string {
  return topic.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function savedSourceKey(topic: string, suggestionId: string): string {
  return `${normalizeTopic(topic)}::${suggestionId}`;
}

interface SavedSourcesState {
  saved: SavedExamSource[];
  save: (topic: string, suggestion: ExamSourceSuggestion) => void;
  remove: (key: string) => void;
  clearTopic: (topic: string) => void;
}

export const useSavedExamSources = create<SavedSourcesState>()(persist((set, get) => ({
  saved: [],
  save: (topic, suggestion) => {
    const cleanTopic = topic.trim().slice(0, 200);
    if (!cleanTopic) return;
    const key = savedSourceKey(cleanTopic, suggestion.id);
    const entry: SavedExamSource = { key, topic: cleanTopic, savedAt: Date.now(), suggestion };
    const rest = get().saved.filter((row) => row.key !== key);
    set({ saved: [entry, ...rest].slice(0, 100) });
  },
  remove: (key) => set({ saved: get().saved.filter((row) => row.key !== key) }),
  clearTopic: (topic) => {
    const clean = topic.trim().toLowerCase();
    set({ saved: get().saved.filter((row) => row.topic.toLowerCase() !== clean) });
  },
}), { name: 'atlas-exam-materials-saved-v1', storage: createJSONStorage(() => AsyncStorage) }));
