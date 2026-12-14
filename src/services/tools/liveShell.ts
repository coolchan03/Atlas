/**
 * The command that is running now on the Windows computer, for the live command view: what runs, where, the end of its output
 * as it arrives, and a way to stop it. Not saved: a command does not outlive the app.
 */
import { create } from 'zustand';

export const LIVE_TAIL_CHARS = 6000;

export interface LiveCommand { id: string; command: string; folder: string; output: string; running: boolean; startedAt: number; code?: number; stopped?: boolean }

interface LiveShellState {
  current: LiveCommand | null;
  begin: (c: { id: string; command: string; folder: string }) => void;
  append: (id: string, chunk: string) => void;
  finish: (id: string, end: { code: number; stopped?: boolean }) => void;
  dismiss: () => void;
}

export const useLiveShell = create<LiveShellState>()((set, get) => ({
  current: null,
  begin: ({ id, command, folder }) => set({ current: { id, command, folder, output: '', running: true, startedAt: Date.now() } }),
  append: (id, chunk) => {
    const c = get().current;
    if (!c || c.id !== id) return;
    const output = (c.output + chunk).slice(-LIVE_TAIL_CHARS);
    set({ current: { ...c, output } });
  },
  finish: (id, end) => {
    const c = get().current;
    if (c && c.id === id) set({ current: { ...c, running: false, code: end.code, stopped: end.stopped } });
  },
  dismiss: () => { if (!get().current?.running) set({ current: null }); },
}));
