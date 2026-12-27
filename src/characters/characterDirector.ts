/**
 * Character Director (S2-04): maps real execution events to one Shelly state. It has an explicit priority order
 * for simultaneous events and debounces fast changes so the picture does not flicker. Reduced motion skips the
 * debounce wait and shows the new state at once; ShellyArt also turns its crossfade off.
 */
import { useEffect, useRef, useState } from 'react';
import type { ShellyStateId } from '../design/shellyStates';
import type { LiveRun } from '../services/progress/liveProgress';
import { useLiveProgress } from '../services/progress/liveProgress';
import { useMotionReduced } from '../design/motion';

export type CharacterEvent = 'tool:read' | 'tool:write' | 'coding' | 'waiting' | 'completed' | 'failed';

/** The Shelly state for each real execution event. */
export const CHARACTER_EVENT_STATE: Record<CharacterEvent, ShellyStateId> = {
  'tool:read': 'reading',
  'tool:write': 'writing',
  coding: 'coding',
  waiting: 'approval',
  completed: 'done',
  failed: 'error',
};

/** Higher number wins when several events arrive together. A failure outranks everything. */
export const CHARACTER_EVENT_PRIORITY: Record<CharacterEvent, number> = {
  failed: 6,
  waiting: 5,
  coding: 4,
  'tool:write': 3,
  'tool:read': 2,
  completed: 1,
};

/** Minimum time one state stays on screen before a lower-priority state replaces it. */
export const CHARACTER_DEBOUNCE_MS = 250;

/** Picks the event that should be shown when several arrive at the same time. Pure. */
export function highestPriorityCharacterEvent(events: readonly CharacterEvent[]): CharacterEvent | null {
  let best: CharacterEvent | null = null;
  for (const event of events) {
    if (!best || CHARACTER_EVENT_PRIORITY[event] > CHARACTER_EVENT_PRIORITY[best]) best = event;
  }
  return best;
}

export interface CharacterDecision {
  event: CharacterEvent | null;
  state: ShellyStateId;
  /** When the shown event started. */
  since: number;
}

/**
 * Pure planning step for one director update. A higher-priority event replaces the current one at once.
 * A lower-priority event waits until the current event has stayed for `holdMs`. With reduced motion the
 * new event applies at once and no hold is used.
 */
export function directCharacter(input: {
  target: CharacterEvent | null;
  current: CharacterEvent | null;
  currentSince: number;
  now: number;
  holdMs?: number;
  reducedMotion?: boolean;
}): CharacterDecision {
  const { target, current, currentSince, now, reducedMotion } = input;
  const holdMs = input.holdMs ?? CHARACTER_DEBOUNCE_MS;
  if (!target) return { event: current, state: current ? CHARACTER_EVENT_STATE[current] : 'idle', since: current ? currentSince : now };
  if (reducedMotion || current === null) return { event: target, state: CHARACTER_EVENT_STATE[target], since: now };
  if (target === current) return { event: current, state: CHARACTER_EVENT_STATE[current], since: currentSince };
  const higher = CHARACTER_EVENT_PRIORITY[target] > CHARACTER_EVENT_PRIORITY[current];
  if (higher || now - currentSince >= holdMs) return { event: target, state: CHARACTER_EVENT_STATE[target], since: now };
  return { event: current, state: CHARACTER_EVENT_STATE[current], since: currentSince };
}

/** Derives the director event from real run progress: failed, waiting, coding, write, read or completed. Pure. */
export function characterEventFromRun(run: LiveRun | undefined | null): CharacterEvent | null {
  if (!run) return null;
  if (run.endedAt) {
    if (run.stopped && /fail|error|stuck/i.test(run.stopped)) return 'failed';
    return run.steps.some((step) => step.outcome === 'failed') ? 'failed' : 'completed';
  }
  const running = [...run.steps].reverse().find((step) => step.outcome === 'running');
  const text = [running?.text, running?.detail, run.phase, run.detail].filter(Boolean).join(' ').toLowerCase();
  if (/approv|waiting for (you|your)|permission|confirm/.test(text)) return 'waiting';
  if (/cod|program|debug|test|refactor|build|lint|shell|command/.test(text)) return 'coding';
  if (/writ|draft|edit|save|create|append|update/.test(text)) return 'tool:write';
  if (/read|fetch|open|document|file|search|research|browse|look up/.test(text)) return 'tool:read';
  return null;
}

export interface CharacterDirectorOptions {
  /** False turns the director off, so callers fall back to the mode-based Shelly picture. */
  enabled?: boolean;
  holdMs?: number;
}

/** Watches real run progress for one chat and returns the Shelly state to show (undefined when idle). */
export function useCharacterDirector(chatId: string | undefined, options: CharacterDirectorOptions = {}): { state?: ShellyStateId; event: CharacterEvent | null } {
  const enabled = options.enabled !== false;
  const holdMs = options.holdMs ?? CHARACTER_DEBOUNCE_MS;
  const run = useLiveProgress((s) => (chatId ? s.runs[chatId] : undefined));
  const reduced = useMotionReduced();
  const target = enabled ? characterEventFromRun(run) : null;
  const [event, setEvent] = useState<CharacterEvent | null>(null);
  const since = useRef(0);
  useEffect(() => {
    if (!target) {
      setEvent(null);
      return undefined;
    }
    const now = Date.now();
    const plan = directCharacter({ target, current: event, currentSince: since.current, now, holdMs, reducedMotion: reduced });
    if (plan.event === event) {
      // The target is a lower-priority event: show it once the current event has stayed for the hold time.
      if (target === event) return undefined;
      const wait = reduced ? 0 : Math.max(0, since.current + holdMs - now);
      const timer = setTimeout(() => { since.current = Date.now(); setEvent(target); }, wait);
      return () => clearTimeout(timer);
    }
    since.current = plan.since;
    setEvent(plan.event);
    return undefined;
  }, [target, event, holdMs, reduced]);
  return { state: event ? CHARACTER_EVENT_STATE[event] : undefined, event };
}
