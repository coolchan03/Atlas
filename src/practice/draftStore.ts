/** A half-filled business form is kept, so leaving the screen does not lose it. Also which Today boxes are hidden. */
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { RecordDraft } from './register';
import type { Layout } from '../letters/letterSvg';

export interface WorkTimer { clientId: string; projectId?: string; startedAt: number }

interface State {
  drafts: Record<string, RecordDraft>;
  /** Hidden Today boxes, kept apart for phones and for wider windows. */
  hidden: Record<string, string[]>;
  /** The lead stage last looked at, per project. */
  leadStage: Record<string, string>;
  /** What has been typed into each fill-in template. */
  boxes: Record<string, Record<string, string>>;
  /** The letter being written: words, paper and where the words sit. */
  letter?: { text: string; paper: string; layout: Layout; picture?: string; stickers?: string[] };
  /** The work timer that is running, if any: one at a time, kept when the app closes. */
  timer?: WorkTimer;
  startTimer: (timer: WorkTimer) => void;
  stopTimer: () => void;
  /** Templates the person starred. */
  starred: string[];
  toggleStar: (template: string) => void;
  setValues: (template: string, values: Record<string, string>) => void;
  setLetter: (letter: NonNullable<State['letter']>) => void;
  setBox: (template: string, box: string, value: string) => void;
  clearBoxes: (template: string) => void;
  setLeadStage: (key: string, stage: string) => void;
  setDraft: (key: string, draft: RecordDraft | null) => void;
  toggleBox: (size: string, id: string) => void;
}

export const useBusinessDrafts = create<State>()(persist((set) => ({
  drafts: {},
  hidden: {},
  leadStage: {},
  boxes: {},
  starred: [],
  startTimer: (timer) => set({ timer }),
  stopTimer: () => set({ timer: undefined }),
  toggleStar: (template) => set((s) => ({ starred: s.starred.includes(template) ? s.starred.filter((x) => x !== template) : [...s.starred, template] })),
  setValues: (template, values) => set((s) => ({ boxes: { ...s.boxes, [template]: { ...s.boxes[template], ...values } } })),
  setLetter: (letter) => set({ letter }),
  setBox: (template, box, value) => set((s) => ({ boxes: { ...s.boxes, [template]: { ...s.boxes[template], [box]: value } } })),
  clearBoxes: (template) => set((s) => ({ boxes: { ...s.boxes, [template]: {} } })),
  setLeadStage: (key, stage) => set((s) => ({ leadStage: { ...s.leadStage, [key]: stage } })),
  setDraft: (key, draft) => set((s) => {
    const drafts = { ...s.drafts };
    if (draft) drafts[key] = draft; else delete drafts[key];
    return { drafts };
  }),
  toggleBox: (size, id) => set((s) => {
    const now = s.hidden[size] ?? [];
    return { hidden: { ...s.hidden, [size]: now.includes(id) ? now.filter((x) => x !== id) : [...now, id] } };
  }),
}), { name: 'atlas-business-drafts', storage: createJSONStorage(() => AsyncStorage), partialize: (s) => ({ drafts: s.drafts, hidden: s.hidden, leadStage: s.leadStage, boxes: s.boxes, starred: s.starred, letter: s.letter, timer: s.timer }) }));
