import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { reviewWindow, type ReviewWindow } from './knowledgeFreshness';

interface State {
  days: ReviewWindow;
  setDays: (days: ReviewWindow) => void;
}

/** This preference affects the view and future retrieval, not the saved evidence or its audit history. */
export const useKnowledgeReviewPrefs = create<State>()(persist(set => ({
  days: 0,
  setDays: days => set({ days: reviewWindow(days) }),
}), {
  name: 'atlas-knowledge-review-policy',
  storage: createJSONStorage(() => AsyncStorage),
  partialize: s => ({ days: s.days }),
  merge: (saved, current) => ({ ...current, days: reviewWindow((saved as Partial<State> | undefined)?.days) }),
}));
