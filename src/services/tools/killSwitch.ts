/**
 * Kill switch for tool use. Engaging it aborts every running tool call, cancels every active background task, clears
 * the per-chat tool approvals, and makes the gate refuse all tool calls until the person releases it. The state is persisted, so it holds across a restart.
 */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useTasks, isActive } from '../../tasks/taskRegistry';
import { useToolApprovals } from './toolApprovals';
import { revokeAllRunAuthorizations } from './runAuthorization';
import { backgroundQueue } from '../llmJobQueue';

interface KillSwitchState {
  engaged: boolean;
  engage: () => void;
  release: () => void;
}

/** Abort handles for tool calls that are running right now. */
const inFlight = new Set<AbortController>();

/** Called by the tool loop when a call starts. The returned function removes the handle once the call ends. */
export function trackToolAbort(controller: AbortController): () => void {
  inFlight.add(controller);
  return () => { inFlight.delete(controller); };
}

/**
 * Stops the model too: the current reply, and the background AI queue (study, learning paths, quizzes). Queued jobs wait
 * until the switch is released, so nothing starts again behind the person's back.
 */
function stopModelWork(): void {
  backgroundQueue.pause();
  try { require('../llm').llmService.stopGeneration?.().catch(() => undefined); } catch { /* no model loaded */ }
}

/** Aborts running calls and background tasks, and takes back every per-chat yes so nothing waits on an approval. */
function stopRunningWork(): void {
  stopModelWork();
  inFlight.forEach((controller) => controller.abort());
  inFlight.clear();
  useTasks.getState().tasks.filter(isActive).forEach((task) => useTasks.getState().cancel(task.id));
  useToolApprovals.getState().clearAll();
  revokeAllRunAuthorizations();
}

export const useToolKillSwitch = create<KillSwitchState>()(persist((set) => ({
  engaged: false,
  engage: () => {
    set({ engaged: true });
    stopRunningWork();
  },
  release: () => { set({ engaged: false }); backgroundQueue.resume(); },
}), {
  name: 'atlas-tool-kill-switch',
  storage: createJSONStorage(() => AsyncStorage),
  partialize: (s) => ({ engaged: s.engaged }),
  // Still engaged after a restart: the background queue must start paused too.
  onRehydrateStorage: () => (state) => { if (state?.engaged) backgroundQueue.pause(); },
}));

export const isToolKillSwitchEngaged = (): boolean => useToolKillSwitch.getState().engaged;
