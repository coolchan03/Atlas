import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { gradeCard, type ReviewCard } from './reviewCards';
import { MasteryStore, type Outcome } from './masteryStore';
import { learningKnowledgeDb } from './knowledgeDb';

const mastery = new MasteryStore(learningKnowledgeDb);

export interface StoredCard extends ReviewCard { id: string; grades: Outcome[] }

interface State {
  /** Cards made from each reading, keyed by the document they came from. */
  cards: Record<string, StoredCard[]>;
  /** Adds the cards whose question is not already there. Returns how many were added. */
  addCards: (subjectId: string, made: ReviewCard[]) => number;
  /** Records the grade in MasteryStore, which sets when the card comes back. */
  grade: (subjectId: string, id: string, outcome: Outcome) => void;
}

export const useReviewCards = create<State>()(persist((set, get) => ({
  cards: {},
  addCards: (subjectId, made) => {
    const existing = get().cards[subjectId] ?? [];
    const fresh = made.filter((c) => !existing.some((e) => e.question === c.question));
    const added = fresh.map((c, i) => ({ ...c, id: `${subjectId}-${existing.length + i + 1}`, grades: [] as Outcome[] }));
    set({ cards: { ...get().cards, [subjectId]: [...existing, ...added] } });
    return added.length;
  },
  grade: (subjectId, id, outcome) => {
    const list = get().cards[subjectId] ?? [];
    const card = list.find((c) => c.id === id);
    if (!card) return;
    gradeCard(mastery, { subjectId, card, outcome });
    set({ cards: { ...get().cards, [subjectId]: list.map((c) => (c.id === id ? { ...c, grades: [...c.grades, outcome] } : c)) } });
  },
}), { name: 'atlas-review-cards', storage: createJSONStorage(() => AsyncStorage) }));
