/**
 * Optional short delay before a prepared send is dispatched. During the delay the composer is
 * cleared, but Undo can take the send back and restore the draft and attachments. A second send
 * or a composer unmount flushes the waiting send first, so a message is never lost.
 */
export const SEND_UNDO_WINDOW_MS = 4000;
export const MAX_SEND_UNDO_WINDOW_MS = 5000;

export function normalizeSendUndoWindow(ms: number): number {
  if (!Number.isFinite(ms) || ms <= 0) return 0;
  return Math.min(Math.round(ms), MAX_SEND_UNDO_WINDOW_MS);
}

export interface SendUndoController<T> {
  schedule: (payload: T, delayMs?: number) => void;
  undo: () => T | null;
  flush: () => void;
  hasPending: () => boolean;
}

/** Owns one timer and one waiting payload. `dispatch` runs once per accepted send. */
export function createSendUndoController<T>(dispatch: (payload: T) => void): SendUndoController<T> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pending: T | null = null;

  const clearTimer = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  };

  const flush = () => {
    clearTimer();
    if (pending === null) return;
    const value = pending;
    pending = null;
    dispatch(value);
  };

  const schedule = (payload: T, delayMs: number = SEND_UNDO_WINDOW_MS) => {
    flush();
    const delay = normalizeSendUndoWindow(delayMs);
    if (delay === 0) {
      dispatch(payload);
      return;
    }
    pending = payload;
    timer = setTimeout(() => {
      timer = null;
      if (pending === null) return;
      const value = pending;
      pending = null;
      dispatch(value);
    }, delay);
  };

  const undo = () => {
    clearTimer();
    const value = pending;
    pending = null;
    return value;
  };

  return { schedule, undo, flush, hasPending: () => pending !== null };
}
