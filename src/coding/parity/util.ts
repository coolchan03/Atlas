import { redactForSharing } from '../../utils/explainError';

/** Bounds text and reports whether it was cut. Keeps large tool output and diffs out of UI state. */
export function boundText(value: string, maxChars: number): { text: string; truncated: boolean } {
  if (value.length <= maxChars) return { text: value, truncated: false };
  return { text: `${value.slice(0, maxChars)}\n… [truncated]`, truncated: true };
}

/** Safe one-line message: secrets are removed and length is bounded. */
export function safeMessage(error: unknown, fallback = 'That did not work.', maxChars = 400): string {
  const raw = error instanceof Error ? error.message : String(error ?? '');
  const redacted = redactForSharing(raw || fallback).replace(/\s+/g, ' ').trim();
  return boundText(redacted || fallback, maxChars).text;
}

/** Display preview for an argv command. It is never passed to a shell. */
export function formatArgv(command: string, args: readonly string[]): string {
  const quote = (value: string) => (/^[A-Za-z0-9_./:@%+=,-]+$/.test(value) ? value : `"${value.replace(/(["\\])/g, '\\$1')}"`);
  return [command, ...args].map(quote).join(' ');
}

export function clampInt(value: unknown, fallback: number, range: [number, number]): number {
  const parsed = typeof value === 'number' && Number.isFinite(value) ? Math.floor(value) : fallback;
  return Math.min(range[1], Math.max(range[0], parsed));
}
