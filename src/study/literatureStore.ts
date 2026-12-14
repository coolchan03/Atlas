/**
 * Literature reviews kept on the device: each review is a named list of papers the person typed in or pasted from the paper
 * itself. Nothing here is generated, so no reference is ever invented (see literature.ts).
 */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Paper } from './literature';

export const MAX_REVIEWS = 30;
export const MAX_PAPERS = 200;
const FIELDS = ['title', 'author', 'year', 'publisher', 'url', 'question', 'method', 'sample', 'findings', 'limitations', 'quote'] as const;
export type PaperField = typeof FIELDS[number];

export interface LiteratureReview { id: string; name: string; papers: Paper[]; updatedAt: number }

/** A paper from what was typed: trimmed fields, a title required, page numbers left out. Returns an error sentence otherwise. */
export function cleanPaper(input: Partial<Record<PaperField, string>>, id: string): Paper | string {
  const out: Record<string, string> = {};
  for (const f of FIELDS) {
    const v = (input[f] ?? '').replace(/\s+/g, ' ').trim().slice(0, f === 'findings' || f === 'quote' ? 1500 : 400);
    if (v) out[f] = v;
  }
  if (!out.title) return 'A paper needs its title.';
  if (out.year && !/^(\d{4}[a-z]?|n\.d\.|in press)$/i.test(out.year)) return 'Give the year as four digits, like 2021.';
  return { id, quote: '', ...out } as Paper;
}

interface LiteratureState {
  reviews: LiteratureReview[];
  addReview: (name: string) => string | null;
  removeReview: (id: string) => void;
  savePaper: (reviewId: string, paper: Paper) => string | null;
  removePaper: (reviewId: string, paperId: string) => void;
}

const touch = (r: LiteratureReview, papers: Paper[]): LiteratureReview => ({ ...r, papers, updatedAt: Date.now() });

export const useLiteratureReviews = create<LiteratureState>()(persist((set, get) => ({
  reviews: [],
  addReview: (name) => {
    const clean = name.replace(/\s+/g, ' ').trim().slice(0, 80);
    if (!clean) return 'Give the review a name.';
    if (get().reviews.length >= MAX_REVIEWS) return `You can keep up to ${MAX_REVIEWS} reviews.`;
    set((s) => ({ reviews: [{ id: `rev-${Date.now()}`, name: clean, papers: [], updatedAt: Date.now() }, ...s.reviews] }));
    return null;
  },
  removeReview: (id) => set((s) => ({ reviews: s.reviews.filter((r) => r.id !== id) })),
  savePaper: (reviewId, paper) => {
    const review = get().reviews.find((r) => r.id === reviewId);
    if (!review) return 'That review is gone.';
    const exists = review.papers.some((p) => p.id === paper.id);
    if (!exists && review.papers.length >= MAX_PAPERS) return `A review holds up to ${MAX_PAPERS} papers.`;
    const papers = exists ? review.papers.map((p) => (p.id === paper.id ? paper : p)) : [...review.papers, paper];
    set((s) => ({ reviews: s.reviews.map((r) => (r.id === reviewId ? touch(r, papers) : r)) }));
    return null;
  },
  removePaper: (reviewId, paperId) => set((s) => ({
    reviews: s.reviews.map((r) => (r.id === reviewId ? touch(r, r.papers.filter((p) => p.id !== paperId)) : r)),
  })),
}), {
  name: 'atlas-literature-reviews',
  storage: createJSONStorage(() => AsyncStorage),
  partialize: (s) => ({ reviews: s.reviews }),
  merge: (persisted, current) => {
    const list = (persisted as { reviews?: unknown } | undefined)?.reviews;
    return Array.isArray(list) ? { ...current, reviews: list.filter((r) => r && typeof r === 'object' && Array.isArray((r as LiteratureReview).papers)) as LiteratureReview[] } : current;
  },
}));
