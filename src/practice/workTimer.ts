/** Stopping the work timer: the time goes onto the client as they are now. */
import { useEffect, useState } from 'react';
import { useProjectStore } from '../stores/projectStore';
import { duration, logTime } from './clients';
import { useBusinessDrafts, type WorkTimer } from './draftStore';
import { usePractice } from './practiceStore';

export const timerMinutes = (timer: WorkTimer, now = Date.now()): number => Math.max(1, Math.round((now - timer.startedAt) / 60_000));

/**
 * Whether the timer can still be stopped onto a client. A timer whose business or client was removed does not block a new
 * one; a locked business keeps its timer, because its clients cannot be read until it is unlocked.
 */
export function timerIsLive(timer: WorkTimer | undefined): boolean {
  if (!timer) return false;
  const owner = timer.projectId ? useProjectStore.getState().getProject(timer.projectId) : undefined;
  if (timer.projectId && !owner) return false;
  if (owner?.pinVerifier) return true;
  return usePractice.getState().getWorkspace(timer.projectId).clients.some((c) => c.id === timer.clientId);
}

/** Redraws twice a minute while a timer is shown, so its minutes move on screen. */
export function useTick(active: boolean): void {
  const [, set] = useState(0);
  useEffect(() => {
    if (!active) return undefined;
    const id = setInterval(() => set((n) => n + 1), 30_000);
    return () => clearInterval(id);
  }, [active]);
}

/** Stops the timer and logs its time. Returns what to tell the person. */
export function stopWorkTimer(note = '', now = Date.now()): string {
  const timer = useBusinessDrafts.getState().timer;
  if (!timer) return 'No timer is running.';
  const client = usePractice.getState().getWorkspace(timer.projectId).clients.find((c) => c.id === timer.clientId);
  useBusinessDrafts.getState().stopTimer();
  if (!client) return 'That client is no longer listed, so no time was logged.';
  const ran = timerMinutes(timer, now);
  const minutes = Math.min(ran, 24 * 60);
  usePractice.getState().put(logTime(client, { minutes, note, day: timer.startedAt }), timer.projectId);
  return `Logged ${duration(minutes)} for ${client.name}.${ran > minutes ? ' The timer ran over a day, so it was cut to 24 hours. Check the entry.' : ''}`;
}
