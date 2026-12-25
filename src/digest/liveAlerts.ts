/**
 * Live pull-request alerts while Atlas is open: every five minutes (and when the app comes to the front) the watched repos are checked,
 * and a new pull request or failed check raises a notification on the phone. Off unless turned on in GitHub settings. The check is the
 * same one the scheduled GitHub watch uses, so the two agree on what is new.
 */
import { AppState, NativeModules, Platform } from 'react-native';
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { githubBlockers } from './gather';
import { useGitHubRepos } from '../services/github/githubRepos';
import { readSnapshot, snapshotText, newGitHubItems, githubWatchText, keepUnreachable, type GitHubSnapshot } from './githubWatch';
import logger from '../utils/logger';
import { logIgnored } from '../utils/logIgnored';

export const LIVE_CHECK_MS = 5 * 60 * 1000;

interface LiveState { enabled: boolean; snapshot: string | undefined; setEnabled: (on: boolean) => void; setSnapshot: (s: GitHubSnapshot) => void }

export const useLiveAlerts = create<LiveState>()(persist((set) => ({
  enabled: false,
  snapshot: undefined,
  setEnabled: (enabled) => set({ enabled }),
  setSnapshot: (s) => set({ snapshot: snapshotText(s) }),
}), {
  name: 'atlas-live-alerts',
  storage: createJSONStorage(() => AsyncStorage),
  partialize: (s) => ({ enabled: s.enabled, snapshot: s.snapshot }),
}));

/** One check: finds what is new since the last one, raises a notification for it, and remembers the current state. */
export async function checkLiveAlertsOnce(): Promise<string | null> {
  const repos = useGitHubRepos.getState().repos;
  if (!repos.length) return null;
  const skipped: string[] = [];
  const now = await githubBlockers(repos, skipped);
  // No token: nothing was looked at, so keep the old snapshot (connecting later must not announce everything as new).
  if (skipped.some((s) => /has no token saved/.test(s))) return null;
  const before = readSnapshot(useLiveAlerts.getState().snapshot);
  const snapshot = keepUnreachable(before, { pullRequests: now.pullRequests, failedRuns: now.failedRuns }, skipped);
  useLiveAlerts.getState().setSnapshot(snapshot);
  const text = githubWatchText(newGitHubItems(before, snapshot));
  if (text) await notify('Atlantis: GitHub', text);
  return text;
}

async function notify(title: string, body: string): Promise<void> {
  if (Platform.OS !== 'android') return;
  const module = NativeModules.AtlasTaskAlarms as { postAlert?: (id: string, title: string, body: string) => Promise<boolean> } | undefined;
  try { await module?.postAlert?.(`live-${Date.now()}`, title, body); } catch (error) {
    logger.warn('[LiveAlerts] could not show the alert:', error instanceof Error ? error.message : String(error));
  }
}

let timer: ReturnType<typeof setInterval> | undefined;
/** Starts the foreground checks. Each one does nothing while the setting is off. Safe to call more than once. */
export function startLiveAlerts(): void {
  if (timer) return;
  const check = () => { if (useLiveAlerts.getState().enabled) void checkLiveAlertsOnce().catch(logIgnored('liveAlerts check')); };
  timer = setInterval(check, LIVE_CHECK_MS);
  (timer as { unref?: () => void }).unref?.();
  AppState.addEventListener('change', (s) => { if (s === 'active') check(); });
}
