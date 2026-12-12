/**
 * Crash journal for release builds. It runs in every build, unlike the dev-only debug log file.
 *
 * Each launch starts a new journal. The previous launch's journal is kept as the "previous" file, so after a crash
 * the person can open Settings and share what the app was doing just before it died. Lines are written in small
 * batches (about once a second) and a heartbeat line shows the app was still running. A crash in native code cannot
 * be caught in JS, so the last second before it may be missing. The journal records the state-machine logs
 * (generation, model load, compaction, sync, and fatal JS errors).
 *
 * Writes never throw. The file is capped; when it grows past the cap the older half is dropped.
 */
import RNFS from 'react-native-fs';
import { logIgnored } from './logIgnored';

const DIR = RNFS.DocumentDirectoryPath;
export const JOURNAL_PATH = `${DIR}/atlas-crash-journal.log`;
export const PREVIOUS_JOURNAL_PATH = `${DIR}/atlas-crash-journal.previous.log`;
const MAX_BYTES = 2 * 1024 * 1024;
const FLUSH_MS = 1000;
const HEARTBEAT_MS = 15000;
/** Only lines from these state machines and error paths are kept. The rest would drown out the crash. */
const KEEP = /\[(GEN|MODEL|LLM|ContextCompaction|ChatGen|TTS|DL|IMG|MEM|FAIL|ROUTE|SYNC|NEARBY|PAIR)[^\]]*\]|ERROR|FATAL|UNHANDLED|Error/i;

let pending: string[] = [];
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let chain: Promise<void> = Promise.resolve();
let started = false;

const stamp = (): string => new Date().toISOString();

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
    pending.push(`${stamp()} ${level.toUpperCase()} ${message.slice(0, 2000)}\n`);
    if (!flushTimer) flushTimer = setTimeout(flush, FLUSH_MS);
  } catch { /* logging must never break the app */ }
}

/** Starts a new journal for this launch and keeps the last launch's journal for sharing. Call once at startup. */
export async function startCrashJournal(appVersion: string): Promise<void> {
  if (started) return;
  started = true;
  try {
    if (await RNFS.exists(JOURNAL_PATH)) {
      await RNFS.unlink(PREVIOUS_JOURNAL_PATH).catch(() => undefined);
      await RNFS.moveFile(JOURNAL_PATH, PREVIOUS_JOURNAL_PATH).catch(logIgnored('crashJournal rotate'));
    }
  } catch (e) { logIgnored('crashJournal start')(e); }
  pending.push(`===== session start ${stamp()} app=${appVersion} =====\n`);
  flush();
  setInterval(() => journal('log', 'heartbeat: app running'), HEARTBEAT_MS);
}

/** Writes a fatal JS error line before the app goes down, and flushes now rather than in a second. */
export function journalFatal(error: unknown): void {
  const text = error instanceof Error ? `${error.name}: ${error.message}\n${error.stack ?? ''}` : String(error);
  journal('error', `FATAL ${text}`);
  if (flushTimer) clearTimeout(flushTimer);
  flush();
}

/** The text of the previous launch's journal, or null when there is none. Read-only. */
export async function readPreviousJournal(maxBytes = 200 * 1024): Promise<string | null> {
  if (!(await RNFS.exists(PREVIOUS_JOURNAL_PATH).catch(() => false))) return null;
  const text = await RNFS.readFile(PREVIOUS_JOURNAL_PATH, 'utf8').catch(() => '');
  return text.slice(-maxBytes);
}
