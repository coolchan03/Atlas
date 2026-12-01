/**
 * What a run is doing right now, for the screen: a live line, the last lines of what happened, and a peek at the AI's latest output. Held in
 * memory only (it is gone when the app closes, and a resumed run starts a fresh log). Written by service.ts; the screens only read it.
 */
import { create } from 'zustand';

export interface ActivityLine { at: number; text: string }
export interface RunActivity { now: string; unitId?: string; since: number; log: ActivityLine[]; lastReply?: string; /** Set when the person asked it to stop or change course and it is finishing the current step. */ stopping?: string }

const MAX_LOG = 40;
const EMPTY: RunActivity = { now: '', since: 0, log: [] };

interface ActivityState { byJob: Record<string, RunActivity>; say: (id: string, text: string, unitId?: string) => void; reply: (id: string, text: string) => void; stopping: (id: string, why: string | undefined) => void; clear: (id: string) => void }

export const useLongActivity = create<ActivityState>((set) => {
  const patch = (id: string, f: (a: RunActivity) => RunActivity) => set((s) => ({ byJob: { ...s.byJob, [id]: f(s.byJob[id] ?? EMPTY) } }));
  return {
    byJob: {},
    say: (id, text, unitId) => patch(id, (a) => ({ ...a, now: text, since: Date.now(), ...(unitId ? { unitId } : {}), log: [...a.log, { at: Date.now(), text }].slice(-MAX_LOG) })),
    reply: (id, text) => patch(id, (a) => ({ ...a, lastReply: text.replace(/\s+/g, ' ').trim().slice(0, 400) })),
    stopping: (id, why) => patch(id, (a) => ({ ...a, stopping: why })),
    clear: (id) => set((s) => { const { [id]: _gone, ...rest } = s.byJob; return { byJob: rest }; }),
  };
});

/** Rough time left, in words, from how long the finished documents took. Pure. */
export function timeLeft(msPerDocument: number[], remaining: number): string {
  if (!remaining) return '';
  if (!msPerDocument.length) return 'Working out how long it takes...';
  const avg = msPerDocument.reduce((a, b) => a + b, 0) / msPerDocument.length;
  const minutes = Math.round((avg * remaining) / 60000);
  if (minutes < 1) return 'Less than a minute left';
  if (minutes < 90) return `About ${minutes} minute${minutes === 1 ? '' : 's'} left`;
  return `About ${Math.round(minutes / 6) / 10} hours left`;
}
