import { redactForSharing } from './explainError';
/**
 * The app-wide log: every `logger.*` line is kept (newest 3000 in memory, and a rolling file of about a megabyte on the phone) in EVERY
 * build, not only in development, so "Share all logs" in About can hand over what actually happened instead of a description of it.
 * The file survives a crash or a restart: the next session reads the tail of it as "previous session". Logging must never throw,
 * and never slow the app: lines are cut short, and the file is written in batches. Nothing here leaves the phone unless the person shares it.
 */
function noteIgnored(what: string, error: unknown): void {
  try { if (__DEV__) console.warn(`[IGNORED] ${what} failed and was skipped:`, error instanceof Error ? error.message : String(error)); } catch { /* logging must never throw */ }
}

export interface AppLogLine { at: number; level: 'log' | 'warn' | 'error'; message: string }

const MAX_LINES = 3000;
const MAX_LINE_CHARS = 700;
const FILE_CAP_BYTES = 1_000_000;
const FLUSH_MS = 4000;
/** The log keeps the last half hour across app closures and restarts: older lines are dropped on load and on trim. */
export const RETAIN_MS = 30 * 60_000;
const STAMP = /^(?:===== session start )?(\d{4}-\d{2}-\d{2}T[\d:.]+Z)/;

/**
 * Keeps the lines of a log text written within the last RETAIN_MS. A line without a timestamp (the rest of a multi-line message)
 * follows the line before it. Exported so the rule is tested on its own.
 */
export function keepRecent(text: string, now: number = Date.now()): string {
  const cutoff = now - RETAIN_MS;
  let keep = false;
  const out: string[] = [];
  for (const line of text.split('\n')) {
    const m = STAMP.exec(line);
    if (m) keep = Date.parse(m[1]) >= cutoff;
    if (keep) out.push(line);
  }
  return out.join('\n');
}

const ring: AppLogLine[] = [];
let pending: string[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;
let previousSession = '';

const underJest = typeof process !== 'undefined' && !!process.env?.JEST_WORKER_ID; // tests keep the memory copy only

/** One argument as text, with a ceiling on the work: a big object (messages, a store) is cut after a few hundred values, not walked whole. */
const show = (a: unknown): string => {
  if (typeof a === 'string') return a;
  if (a instanceof Error) return `${a.name}: ${a.message}`;
  let visited = 0;
  try { return JSON.stringify(a, (_k, v) => (++visited > 300 ? undefined : typeof v === 'string' && v.length > 200 ? `${v.slice(0, 200)}…` : v)) ?? String(a); } catch { return String(a); }
};

/** What a person said or dictated is not kept in the log: the line keeps its label and the words are left out. */
const PRIVATE = /transcri(?:pt|ption)/i;
const withoutWords = (message: string): string => (PRIVATE.test(message) && message.includes(':') ? `${message.slice(0, message.indexOf(':') + 1)} [words left out]` : message);

/** Redact sensitive diagnostics before they enter memory or persistent storage, not only when exported. */
export function sanitizeAppLogText(message: string): string {
  return redactForSharing(withoutWords(message));
}

/** Upgrade the persisted log tail as it is loaded, so older unredacted lines are not re-shared. */
export function sanitizeAppLogHistory(text: string): string {
  return text.split('\n').map(sanitizeAppLogText).join('\n');
}

function filePath(): string | null {
  try { return `${require('react-native-fs').DocumentDirectoryPath}/atlas-app.log`; } catch { return null; }
}

let ready: Promise<void> = Promise.resolve();
let writing: Promise<void> = Promise.resolve();

/** Writes what is waiting. One write at a time (a second one would read the file while the first rewrites it), and not before the last session has been read. */
export function flushAppLog(): Promise<void> {
  writing = writing.then(() => ready).then(writeNow, writeNow);
  return writing;
}

async function writeNow(): Promise<void> {
  timer = null;
  const path = filePath();
  if (!path || !pending.length) { pending = []; return; }
  const chunk = pending.join('');
  pending = [];
  try {
    const RNFS = require('react-native-fs');
    await RNFS.appendFile(path, chunk, 'utf8');
    const stat = await RNFS.stat(path).catch(() => null);
    if (stat && Number(stat.size) > FILE_CAP_BYTES) {
      const text = await RNFS.readFile(path, 'utf8').catch(() => '');
      await RNFS.writeFile(path, keepRecent(text), 'utf8').catch(() => undefined);
    }
  } catch (skippedError) { /* the file is a convenience: the memory copy still works */ noteIgnored('app log file write', skippedError); }
}

/** Keeps one log line. Called by the logger for every line. */
export function noteAppLog(level: AppLogLine['level'], args: unknown[]): void {
  try {
    const message = sanitizeAppLogText(args.map(show).join(' ')).slice(0, MAX_LINE_CHARS);
    const at = Date.now();
    ring.push({ at, level, message });
    if (ring.length > MAX_LINES) ring.splice(0, ring.length - MAX_LINES);
    if (underJest) return;
    pending.push(`${new Date(at).toISOString()} [${level}] ${message}\n`);
    if (!timer) timer = setTimeout(() => { void flushAppLog(); }, FLUSH_MS);
    (timer as { unref?: () => void }).unref?.();
  } catch (skippedError) { /* never throw from logging */ noteIgnored('app log line', skippedError); }
}

export const appLogLines = (): AppLogLine[] => [...ring];

/** Reads the end of the file the last session left, once at start, so a crash can be explained by what came just before it. */
export function loadPreviousSession(): Promise<void> {
  const path = filePath();
  if (!path || underJest) return Promise.resolve();
  // The marker goes before anything this session has already queued, and nothing is written until the old file has been read.
  pending.unshift(`\n===== session start ${new Date().toISOString()} =====\n`);
  ready = readPrevious(path);
  return ready;
}

async function readPrevious(path: string): Promise<void> {
  try {
    const RNFS = require('react-native-fs');
    if (!(await RNFS.exists(path))) return;
    const text: string = await RNFS.readFile(path, 'utf8');
    const recent = keepRecent(text);
    const sanitized = sanitizeAppLogHistory(recent);
    // Drop the closed-out lines from the file too, so it only ever holds the last half hour.
    if (sanitized !== text) await RNFS.writeFile(path, sanitized, 'utf8').catch(() => undefined);
    previousSession = sanitized.slice(-FILE_CAP_BYTES);
  } catch { previousSession = ''; }
}
export const previousSessionLog = (): string => previousSession;

/** Tests: forget everything. */
export function clearAppLog(): void { ring.length = 0; pending = []; previousSession = ''; }
