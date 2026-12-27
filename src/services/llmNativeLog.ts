/**
 * llama.cpp native-log passthrough with strict bounds.
 *
 * rnllama collapses load and inference failures to short generic messages. The real reason is written
 * by llama.cpp to its own log. This enables that log once, streams it through the same redaction as a
 * support report, and keeps a small, time-limited ring buffer so a failed load or reply can attach
 * the actual tail. Bounded lines and characters keep memory and diagnostics small; secrets are
 * redacted before a line is stored.
 */
import { toggleNativeLog, addNativeLogListener } from 'llama.rn';
import logger from '../utils/logger';

export const NATIVE_LOG_MAX_LINES = 80;
export const NATIVE_LOG_MAX_LINE_CHARS = 240;
export const NATIVE_LOG_MAX_TOTAL_CHARS = 8000;
export const NATIVE_LOG_MAX_AGE_MS = 30 * 60_000;

interface NativeLogEntry {
  at: number;
  text: string;
}

const recent: NativeLogEntry[] = [];
let started = false;

/** Remove credentials and control characters from one native log line. */
export function sanitizeNativeLogLine(text: string, maxChars = NATIVE_LOG_MAX_LINE_CHARS): string {
  const clean = String(text ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi, 'Bearer [redacted]')
    .replace(/\b(?:sk|hf|ghp|gho|ghs|AIza)[-_A-Za-z0-9]{12,}\b/g, '[redacted]')
    .replace(/((?:api[_-]?key|access[_-]?token|token|password|secret)\s*[:=]\s*)[^\s,;]+/gi, '$1[redacted]');
  const visible = Array.from(clean)
    .map((ch) => (ch < ' ' || ch === '\u007f' ? ' ' : ch))
    .join('').replace(/ +/g, ' ').trim();
  return visible.length > maxChars ? `${visible.slice(0, Math.max(0, maxChars - 1))}…` : visible;
}

function prune(now: number): void {
  while (recent.length && now - recent[0].at > NATIVE_LOG_MAX_AGE_MS) recent.shift();
  while (recent.length > NATIVE_LOG_MAX_LINES) recent.shift();
  let total = recent.reduce((sum, entry) => sum + entry.text.length, 0);
  while (recent.length > 1 && total > NATIVE_LOG_MAX_TOTAL_CHARS) {
    const dropped = recent.shift();
    total -= dropped?.text.length ?? 0;
  }
}

/** Add one line to the bounded ring buffer. Exposed for direct unit tests and native listeners. */
export function captureNativeLogLine(level: string, text: string, now = Date.now()): void {
  if (!String(text ?? '').trim()) return;
  const line = sanitizeNativeLogLine(`${(level || 'info').trim()}: ${String(text ?? '').trim()}`);
  if (!line) return;
  recent.push({ at: now, text: line });
  prune(now);
}

/** Enable llama.cpp native logging once and capture it. Safe to call repeatedly. */
export function ensureNativeLogCapture(): void {
  if (started) return;
  started = true;
  try {
    // A build without the on-device engine (32-bit ARM, x86) rejects this; that is not a failure of the app.
    Promise.resolve(toggleNativeLog(true)).catch((e) => logger.warn('[LLM-NATIVE] native log passthrough is not available in this build', e));
    addNativeLogListener((level: string, text: string) => {
      captureNativeLogLine(level, text);
      const last = recent[recent.length - 1];
      if (last) logger.log(`[LLM-NATIVE] ${last.text}`);
    });
  } catch (e) {
    logger.warn('[LLM-NATIVE] could not enable native log passthrough', e);
  }
}

/** The most recent native-log lines, for attaching the real reason to an error. */
export function recentNativeLog(n = 12): string {
  prune(Date.now());
  return recent.slice(-Math.max(0, n)).map((entry) => entry.text).join('\n');
}

/** The most recent native-log lines as an array, already bounded and redacted. */
export function nativeLogLines(n = 24): string[] {
  prune(Date.now());
  return recent.slice(-Math.max(0, n)).map((entry) => entry.text);
}

/** Clear the ring buffer (e.g. right before a fresh generation or load attempt). */
export function resetNativeLogCapture(): void {
  recent.length = 0;
}

/** Test-only helper: how many lines the ring currently holds. */
export function nativeLogCount(): number {
  return recent.length;
}
