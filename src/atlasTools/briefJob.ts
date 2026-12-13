/**
 * The briefing being made right now. The job lives here, not in the screen, so leaving the Daily briefing page and coming back shows the
 * same running job (step, finished steps, time) instead of an idle page. Only one briefing is made at a time.
 */
import { create } from 'zustand';
import { keepScreenOn } from '../atlasVoice/tts';
import type { StudyResult } from '../study/engine';

interface BriefJobState {
  step: string | null;
  done: string[];
  error: string | null;
  startedAt: number;
  run: (voices: number) => Promise<StudyResult | null>;
}

export const useBriefJob = create<BriefJobState>((set, get) => ({
  step: null,
  done: [],
  error: null,
  startedAt: 0,
  run: async (voices) => {
    if (get().step) return null;
    set({ step: 'Starting…', done: [], error: null, startedAt: Date.now() });
    keepScreenOn(true, 'brief');
    try {
      const { makeBriefing } = require('./dailyBrief');
      return await makeBriefing((m: string) => set((s) => {
        // Keep the finished steps visible under the current one.
        const finished = s.step && s.step !== 'Starting…' && s.step !== m ? [...s.done, s.step].slice(-6) : s.done;
        return { step: m, done: finished };
      }), voices) as StudyResult;
    } catch (e) {
      set({ error: String((e as Error)?.message || e) });
      return null;
    } finally {
      set({ step: null });
      keepScreenOn(false, 'brief');
    }
  },
}));
