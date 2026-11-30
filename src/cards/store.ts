import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { dueCards, graded, newMemory, type Card, type CardKind, type NewCard } from './cards';

const MAX_CARDS = 1500;

interface CardsState {
  cards: Card[];
  /** Adds cards to a deck (a card already in the deck, with the same front, is not added twice). Returns how many were new. */
  add: (deck: string, kind: CardKind, cards: NewCard[]) => number;
  grade: (id: string, right: boolean) => void;
  removeDeck: (deck: string) => void;
}

/** Review cards, saved on the phone and included in backups. */
export const useCards = create<CardsState>()(persist((set, get) => ({
  cards: [],
  add: (deck, kind, incoming) => {
    const have = new Set(get().cards.filter((c) => c.deck === deck).map((c) => c.front.toLowerCase()));
    const now = Date.now();
    const fresh = incoming.filter((c) => c.front.trim() && c.back.trim() && !have.has(c.front.toLowerCase())).map((c, i): Card => ({ id: `card-${now.toString(36)}-${i}-${Math.random().toString(36).slice(2, 6)}`, front: c.front.trim().slice(0, 300), back: c.back.trim().slice(0, 500), deck, kind, memory: newMemory(now) }));
    if (fresh.length) set((s) => ({ cards: [...s.cards, ...fresh].slice(-MAX_CARDS) }));
    return fresh.length;
  },
  grade: (id, right) => set((s) => ({ cards: s.cards.map((c) => (c.id === id ? graded(c, right, Date.now()) : c)) })),
  removeDeck: (deck) => set((s) => ({ cards: s.cards.filter((c) => c.deck !== deck) })),
}), { name: 'atlas-cards', storage: createJSONStorage(() => AsyncStorage), partialize: (s) => ({ cards: s.cards }) }));

export const dueNow = (cards: Card[] = useCards.getState().cards): Card[] => dueCards(cards, Date.now(), 1000);
