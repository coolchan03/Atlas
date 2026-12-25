/**
 * Crash journal for release builds. It runs in every build, unlike the dev-only debug log file.
 *
 * Each launch starts a new journal. The journals of the last five launches are kept, newest first, so a crash is still there
 * after the app has been opened and closed a few more times. Each new journal begins with how the launch before it ended
 * (a JavaScript error, sent to the background and stopped, or stopped while running with nothing recorded). Lines are written in small
 * batches (about once a second) and a heartbeat line shows the app was still running. A crash in native code cannot
 * be caught in JS, so the last second before it may be missing. The journal records the state-machine logs
 * (generation, model load, compaction, sync, and fatal JS errors).
 *
 * Writes never throw. The file is capped; when it grows past the cap the older half is dropped.
 */
import RNFS from 'react-native-fs';
import { AppState } from 'react-native';
import { logIgnored } from './logIgnored';
import { redactForSharing } from './explainError';

const DIR = RNFS.DocumentDirectoryPath;
export const JOURNAL_PATH = `${DIR}/atlas-crash-journal.log`;
export const PREVIOUS_JOURNAL_PATH = `${DIR}/atlas-crash-journal.previous.log`;
/** How many earlier launches are kept. */
const KEEP_LAUNCHES = 5;
const previousPath = (n: number): string => (n === 1 ? PREVIOUS_JOURNAL_PATH : `${DIR}/atlas-crash-journal.previous.${n}.log`);
const MAX_BYTES = 2 * 1024 * 1024;
const FLUSH_MS = 1000;
const HEARTBEAT_MS = 15000;
/** Only lines from these state machines and error paths are kept. The rest would drown out the crash. */
const KEEP = /\[(LONG-MSG|GEN|MODEL|LLM|ContextCompaction|ChatGen|TTS|DL|IMG|MEM|FAIL|ROUTE|SYNC|NEARBY|PAIR)[^\]]*\]|ERROR|FATAL|UNHANDLED|Error/i;

let pending: string[] = [];
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let chain: Promise<void> = Promise.resolve();
let started = false;
/** Says how much memory is free, added to each heartbeat so the last one before a crash shows whether the phone ran short. Set once at startup. */
let memoryProbe: (() => Promise<string>) | null = null;
export const setJournalMemoryProbe = (probe: () => Promise<string>): void => { memoryProbe = probe; };

const stamp = (): string => new Date().toISOString();
const sanitizeJournalText = (text: string): string => text.split('\n').map((line) => redactForSharing(line)).join('\n');

async function appendNow(chunk: string): Promise<void> {
  await RNFS.appendFile(JOURNAL_PATH, chunk, 'utf8').catch(logIgnored('crashJournal append'));
  const stat = await RNFS.stat(JOURNAL_PATH).catch(() => null);
  if (stat && Number(stat.size) > MAX_BYTES) {
    const text = await RNFS.readFile(JOURNAL_PATH, 'utf8').catch(() => '');
    await RNFS.writeFile(JOURNAL_PATH, text.slice(-Math.floor(MAX_BYTES / 2)), 'utf8').catch(logIgnored('crashJournal trim'));
  }
}

function flush(): void {
  flushTimer = null;
  if (!pending.length) return;
  const chunk = pending.join('');
  pending = [];
  chain = chain.then(() => appendNow(chunk)).catch(logIgnored('crashJournal chain'));
}

/** Adds one line to the journal. Kept lines are flushed within about a second. */
export function journal(level: 'log' | 'warn' | 'error', message: string): void {
  if (!started) return;
  try {
    if (level === 'log' && !KEEP.test(message)) return;
    pending.push(`${stamp()} ${level.toUpperCase()} ${redactForSharing(message).slice(0, 2000)}\n`);
    if (!flushTimer) {
      flushTimer = setTimeout(flush, FLUSH_MS);
      (flushTimer as { unref?: () => void }).unref?.();
    }
  } catch { /* logging must never break the app */ }
}

/** How the launch that wrote `tail` (the end of its journal) came to a stop, in plain words. */
export function describeEnd(tail: string): string {
  const lines = tail.split('\n').filter((l) => l.trim() && !/heartbeat: app running/.test(l));
  const last = lines[lines.length - 1] ?? '';
  if (/FATAL/.test(tail.slice(-3000))) return 'a JavaScript error (see the FATAL line above)';
  if (/app moved to the background/.test(last)) return 'sent to the background, then closed or stopped by Android';
  if (/clean exit/.test(last)) return 'closed normally';
  return 'stopped while running with no error recorded (a native crash, or the phone ran out of memory)';
}

async function endOfLastLaunch(): Promise<string | null> {
  if (!(await RNFS.exists(JOURNAL_PATH).catch(() => false))) return null;
  const text = await RNFS.readFile(JOURNAL_PATH, 'utf8').catch(() => '');
  return text ? describeEnd(text.slice(-4000)) : null;
}

/** Moves the journals of earlier launches along by one, dropping the oldest. */
async function rotateJournals(): Promise<void> {
  for (let n = KEEP_LAUNCHES; n >= 2; n--) {
    if (!(await RNFS.exists(previousPath(n - 1)).catch(() => false))) continue;
    await RNFS.unlink(previousPath(n)).catch(() => undefined);
    await RNFS.moveFile(previousPath(n - 1), previousPath(n)).catch(logIgnored('crashJournal rotate older'));
  }
  if (await RNFS.exists(JOURNAL_PATH).catch(() => false)) {
    await RNFS.unlink(PREVIOUS_JOURNAL_PATH).catch(() => undefined);
    await RNFS.moveFile(JOURNAL_PATH, PREVIOUS_JOURNAL_PATH).catch(logIgnored('crashJournal rotate'));
  }
}

/** Adds a line that is always kept (the filter in journal() is for the busy state-machine logs), and writes it within a second. */
export function journalEvent(message: string): void {
  if (!started) return;
  try {
    pending.push(`${stamp()} EVENT ${redactForSharing(message).slice(0, 2000)}\n`);
    if (!flushTimer) {
      flushTimer = setTimeout(flush, FLUSH_MS);
      (flushTimer as { unref?: () => void }).unref?.();
    }
  } catch { /* logging must never break the app */ }
}

/** Starts a new journal for this launch and keeps the last five launches' journals for sharing. Call once at startup. */
export async function startCrashJournal(appVersion: string): Promise<void> {
  if (started) return;
  started = true;
  let ended: string | null = null;
  try {
    ended = await endOfLastLaunch();
    await rotateJournals();
  } catch (e) { logIgnored('crashJournal start')(e); }
  pending.push(`===== session start ${stamp()} app=${appVersion} =====\n`);
  if (ended) pending.push(`${stamp()} EVENT the launch before this one ended: ${ended}\n`);
  flush();
  const heartbeat = setInterval(() => {
    if (!memoryProbe) { journalEvent('heartbeat: app running'); return; }
    memoryProbe().then((m) => journalEvent(`heartbeat: app running, ${m}`)).catch(() => journalEvent('heartbeat: app running'));
  }, HEARTBEAT_MS);
  (heartbeat as { unref?: () => void }).unref?.();
  AppState.addEventListener('change', (state) => {
    if (state === 'active') journalEvent('app came to the foreground');
    else { journalEvent(`app moved to the background (${state})`); if (flushTimer) clearTimeout(flushTimer); flush(); }
  });
}

/** Writes a fatal JS error line before the app goes down, and flushes now rather than in a second. */
export function journalFatal(error: unknown): void {
  const text = error instanceof Error ? `${error.name}: ${error.message}\n${error.stack ?? ''}` : String(error);
  journal('error', `FATAL ${text}`);
  if (flushTimer) clearTimeout(flushTimer);
  flush();
}

/** The journals of the earlier launches, newest first, each under its own heading; or null when there are none. Read-only. */
export async function readPreviousJournal(maxBytes = 200 * 1024): Promise<string | null> {
  const parts: string[] = [];
  for (let n = 1; n <= KEEP_LAUNCHES; n++) {
    if (!(await RNFS.exists(previousPath(n)).catch(() => false))) continue;
    const text = await RNFS.readFile(previousPath(n), 'utf8').catch(() => '');
    if (text) {
      const sanitized = sanitizeJournalText(text);
      if (sanitized !== text) await RNFS.writeFile(previousPath(n), sanitized, 'utf8').catch(logIgnored('crashJournal sanitize'));
      parts.push(`######## ${n === 1 ? 'The launch before this one' : String(n).concat(' launches ago')} ########\n${sanitized.slice(-Math.floor(maxBytes / 2))}`);
    }
  }
  return parts.length ? parts.join('\n\n').slice(-maxBytes) : null;
}
