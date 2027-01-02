/* eslint-disable max-lines -- device tool handlers share one path, calendar, reminder and notification table. */
import { isAppPrivatePath, APP_PRIVATE_PATH_MESSAGE } from './appPrivatePaths';
import { hasControlCharacter } from '../utils/controlCharacters';
import { currentPath, filesDir, type FolderAccess } from './fileHome';
import { Alert, NativeModules, PermissionsAndroid } from 'react-native';
import { askRemotely } from '../messaging/remoteApprovals';
import RNFS from 'react-native-fs';
import { rememberBeforeChange } from '../services/undo/undoLog';
import { markFileCheckpointApplied, saveFileCheckpoint } from '../services/checkpoints/fileCheckpoints';
import { isSessionOnlyChat } from '../services/tools/chatPrivacy';
import { changesText } from '../coding/lineDiff';
import { takeCodingWriteApproval } from '../coding/codingWriteApproval';

/**
 * Atlas assistant tools: files, web pages, calendar, memory.
 * Anything that changes something (writing a file, adding an event) asks you first.
 */
const Native: any = NativeModules.AtlasDevice;
const TEXT_EXT = /\.(txt|md|markdown|html?|css|js|ts|json|csv|xml|ya?ml|ini|log|py|java|kt|c|cpp|h|sh)$/i;
/** How much of one file is read into memory so every page of a long textbook can be reached (each reply still shows only one page). */
const MAX_FILE_TEXT = 6_000_000;

export async function hasAllFiles(): Promise<boolean> {
  try { return !!(await Native?.hasAllFilesAccess()); } catch { return false; }
}
export async function requestAllFiles(): Promise<void> { await Native?.requestAllFilesAccess(); }

export async function folderAccessNow(): Promise<FolderAccess> {
  return { granted: await hasAllFiles(), root: () => Native.storageRoot() };
}

/** Workspace: where the files Atlantis makes are kept, inside the app or in Documents/Atlas (fileHome.ts). */
export async function workspaceDir(): Promise<string> {
  return filesDir(await folderAccessNow());
}

interface HostBridge {
  downloadsDir?: string;
  platform?: string;
  pickFolder?: () => Promise<string | null>;
  grantFolder?: (dir: string) => Promise<{ ok?: boolean } | undefined>;
}
const hostBridge = (): HostBridge | undefined => (globalThis as { atlasHost?: HostBridge }).atlasHost;
const grantedWindowsFolders = new Set<string>();

/**
 * Asks the Windows host to open the Downloads folder (or a folder the person picked earlier) for a drive path.
 * The host allows only Downloads without a dialog, so this never widens access to other folders.
 */
async function grantWindowsDrivePath(path: string): Promise<boolean> {
  const host = hostBridge();
  if (host?.platform !== 'win32' || typeof host.grantFolder !== 'function') return false;
  const low = path.toLowerCase();
  if ([...grantedWindowsFolders].some((dir) => low === dir.toLowerCase() || low.startsWith(`${dir.toLowerCase()}/`))) return true;
  const parts = path.split('/').filter(Boolean);
  // Try the path itself (it may be a folder), then each parent folder, never the drive root.
  for (let i = parts.length; i >= 2; i -= 1) {
    const dir = `/${parts.slice(0, i).join('/')}`;
    try {
      const reply = await host.grantFolder(dir);
      if (reply?.ok) { grantedWindowsFolders.add(dir); return true; }
    } catch { /* only Downloads or a folder picked in a dialog can be granted */ }
  }
  return false;
}

/** "Downloads/note.txt" (also ~\Downloads or %USERPROFILE%\Downloads) in the Windows app means the person's real Downloads folder. */
function windowsDownloadsPath(path: string): string {
  const host = hostBridge();
  const dir = host?.platform === 'win32' ? host.downloadsDir : undefined;
  const match = dir ? /^(?:(?:~|%USERPROFILE%)[\\/])?Downloads(?:[\\/](.*))?$/i.exec(path) : null;
  if (!match) return path;
  return match[1] ? `${dir}\\${match[1]}` : String(dir);
}

// eslint-disable-next-line complexity -- one containment path handles workspace, relative, absolute, URI and app-private checks.
export async function resolvePath(p?: string): Promise<string> {
  const ws = await workspaceDir();
  if (!p || p === '.' || p === '/') return ws;
  let path = p.trim().replace(/^file:\/\//, '');
  // Encoded or alternative separators and dot segments are refused before any check, so they cannot slip past the containment test.
  try { if (/%/.test(path)) path = decodeURIComponent(path); } catch { throw new Error('Invalid path.'); }
  const windowsApp = hostBridge()?.platform === 'win32';
  path = windowsDownloadsPath(path);
  const rawDrive = /^([A-Za-z]):[\\/](.*)$/.exec(path);
  if (rawDrive) {
    // Windows agent mode: a plain drive path such as C:\\Users\\You\\Downloads\\note.txt becomes the virtual form the file layer takes.
    if (!windowsApp) throw new Error('Invalid characters in path.');
    path = `/${rawDrive[1].toUpperCase()}:/${rawDrive[2].replace(/\\/g, '/')}`;
  } else if (/^[A-Za-z]:/.test(path)) {
    throw new Error('Give a full path, such as C:\\Users\\You\\Downloads\\note.txt.');
  } else if (/^\/[A-Za-z]:[\\/]/.test(path)) {
    if (path.includes('\\')) {
      if (!windowsApp) throw new Error('Invalid characters in path.');
      path = path.replace(/\\/g, '/');
    }
    path = `/${path[1].toUpperCase()}${path.slice(2)}`;
  }
  if ((hasControlCharacter(path) || /[\\\u2215\u2216\uff0f\uff3c]/.test(path))) throw new Error('Invalid characters in path.');
  if (path.split('/').some((seg) => seg === '..')) throw new Error('Paths with .. are not allowed.');
  if (!path.startsWith('/')) path = `${ws}/${path}`;
  path = path.replace(/\/+/g, '/');
  if (path.includes('/../') || path.endsWith('/..')) throw new Error('Paths with .. are not allowed.');
  const access = await folderAccessNow();
  if (access.granted) path = await currentPath(path, access);
  const root = (await hasAllFiles()) ? await Native.storageRoot() : RNFS.ExternalDirectoryPath;
  const inside = (r: string) => path === r || path.startsWith(`${r}/`);
  const drivePath = /^\/[A-Za-z]:\//.test(path);
  // The Windows coding work folder (a drive path in the /C:/ form). Required here, so the file layer stays out of the import cycle.
  if (drivePath && (require('../coding/workFolder') as typeof import('../coding/workFolder')).isWorkFolderPath(path)) return path;
  // Other Windows drive paths work only when the desktop host opens them (your Downloads folder, or a folder picked in a dialog).
  if (drivePath) {
    if (await grantWindowsDrivePath(path)) return path;
    throw new Error('Outside allowed storage. In the Windows app, the agent can reach your Downloads folder, the work folder, the Atlas folder and folders you picked in a dialog.');
  }
  // The app's own records (other chats' attachments, protected and project documents, recordings, logs) are never file-tool targets.
  if (isAppPrivatePath(path, RNFS.DocumentDirectoryPath)) throw new Error(APP_PRIVATE_PATH_MESSAGE);
  if (!inside(root) && !inside(RNFS.ExternalDirectoryPath) && !inside(RNFS.DocumentDirectoryPath)) {
    throw new Error(`Outside allowed storage. ${(await hasAllFiles()) ? '' : 'Turn on "All files access" in Settings > Shelly settings to reach your other folders.'}`);
  }
  return path;
}

/** How long a question to the user waits. An unseen prompt (app in the background, another sheet on top) held the whole reply forever. @public */
export const CONFIRM_TIMEOUT_MS = 2 * 60 * 1000;

/** With a paired phone asked too, there is longer to answer: the person may be away from the computer. */
export const CONFIRM_REMOTE_TIMEOUT_MS = 10 * 60 * 1000;

/** Closes an open dialog on Windows once the phone has answered it. Phones have no such dialog to close. */
function closeDialogTitled(title: string): void {
  if (typeof document === 'undefined') return;
  const open = Array.from(document.querySelectorAll('[role="alertdialog"]'));
  const mine = open.reverse().find((d) => (d.textContent ?? '').startsWith(title));
  mine?.remove();
}

export function confirm(title: string, message: string, ok = 'Allow'): Promise<boolean> {
  const remote = askRemotely(title, message, ok);
  return new Promise((resolve) => {
    let done = false;
    const finish = (v: boolean, how: 'here' | 'remote' | 'timeout') => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (how === 'remote') closeDialogTitled(title);
      else remote?.settle(how === 'timeout' ? 'timeout' : v ? 'here-yes' : 'here-no');
      resolve(v);
    };
    const timer = setTimeout(() => finish(false, 'timeout'), remote ? CONFIRM_REMOTE_TIMEOUT_MS : CONFIRM_TIMEOUT_MS); // no answer counts as Deny
    remote?.answer.then((v) => { if (v !== null) finish(v, 'remote'); });
    Alert.alert(title, message, [
      { text: 'Deny', style: 'cancel', onPress: () => finish(false, 'here') },
      { text: ok, onPress: () => finish(true, 'here') },
    ], { cancelable: true, onDismiss: () => finish(false, 'here') });
  });
}

const kb = (n: number) => (n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`);

export async function listFiles(path?: string): Promise<string> {
  const dir = await resolvePath(path);
  if (!(await RNFS.exists(dir))) return `Folder not found: ${dir}`;
  const items = (await RNFS.readDir(dir)).sort((a: any, b: any) => Number(b.isDirectory()) - Number(a.isDirectory()) || a.name.localeCompare(b.name));
  if (!items.length) return `${dir} is empty.`;
  return `${dir}\n${items.slice(0, 200).map((it: any) => (it.isDirectory() ? '[folder] '.concat(String(it.name), '/') : String(it.name).concat(' (', String(kb(Number(it.size))), ')'))).join('\n')}`;
}

/** Last time the assistant read one of your files (used to double-check web requests after it). */
export let lastFileRead = 0;

/** How much file text fits in one tool result for the loaded model (about a third of its memory). */
export function readBudget(): number {
  try {
    const { llmService } = require('../services/llm');
    const ctx = Number(llmService.getPerformanceSettings?.()?.contextLength) || 4096;
    return Math.max(3000, Math.min(40000, Math.floor(ctx * 4 * 0.35)));
  } catch { return 6000; }
}

async function fullText(p: string, ext: string): Promise<string> {
  const { OFFICE_EXTENSIONS, extractOffice } = require('../services/officeExtract');
  if (OFFICE_EXTENSIONS.includes(ext)) return extractOffice(p, ext, MAX_FILE_TEXT);
  if (ext === '.pdf') {
    const { pdfExtractor } = require('../services/pdfExtractor');
    const t: string = await pdfExtractor.extractText(p, MAX_FILE_TEXT);
    if (!t) throw new Error('No text found in this PDF (it may be scanned pictures).');
    return t;
  }
  if (!TEXT_EXT.test(p)) throw new Error('This tool reads text, CSV, JSON, code, PDF, Word, PowerPoint, Excel, OpenDocument, EPUB and RTF files.');
  return (await RNFS.readFile(p, 'utf8')).slice(0, MAX_FILE_TEXT);
}

/** Raw text of a CSV spreadsheet in the Atlas folder. Throws when the file is missing or not CSV. */
export async function readSpreadsheetText(path: string): Promise<string> {
  const p = await resolvePath(path);
  if (!/\.csv$/i.test(p)) throw new Error('Only CSV spreadsheets can be read for now. Export the sheet as CSV first.');
  if (!(await RNFS.exists(p))) throw new Error(`File not found: ${p}`);
  return (await RNFS.readFile(p, 'utf8')).slice(0, MAX_FILE_TEXT);
}

export async function readFile(path: string, offset = 0): Promise<string> {
  const p = await resolvePath(path);
  if (!(await RNFS.exists(p))) return `File not found: ${p}`;
  const ext = `.${p.split('.').pop()?.toLowerCase()}`;
  let t: string;
  try { t = await fullText(p, ext); } catch (e: any) { return `Could not read this file: ${e?.message || e}`; }
  lastFileRead = Date.now();
  const start = Math.max(0, Math.floor(offset) || 0);
  const end = Math.min(t.length, start + readBudget());
  const part = t.slice(start, end);
  return end < t.length || start > 0
    ? `${part}\n\n(Showing characters ${start}-${end} of ${t.length}. To read more, call read_file again with offset=${end}.)`
    : part;
}

/**
 * The whole text of a file, for a tool that changes it. read_file pages a long file and adds a note at the end; a tool that
 * edits the text and writes it back must never see that page, or the rest of the file would be lost. Null when the file
 * does not exist.
 */
export async function readWholeText(path: string): Promise<string | null> {
  const p = await resolvePath(path);
  if (!(await RNFS.exists(p))) return null;
  return RNFS.readFile(p, 'utf8');
}

async function previewFileWrite({ path, exists, append, content }: { path: string; exists: boolean; append: boolean; content: string }): Promise<{ before: string | null; text: string }> {
  let before: string | null = null;
  if (exists) {
    const bytes = Number((await RNFS.stat(path)).size);
    if (Number.isFinite(bytes) && bytes > MAX_FILE_TEXT) throw new Error('This file is too large to preview safely.');
    before = await RNFS.readFile(path, 'utf8');
    if (before.length > MAX_FILE_TEXT) throw new Error('This file is too large to preview safely.');
  }
  const after = append && before !== null ? before + content : content;
  if (after.length > MAX_FILE_TEXT) throw new Error('The proposed file is too large to preview safely.');
  return { before, text: changesText([{ path, before, after }], 12) || `${path}: no text lines would change` };
}

async function sameAsPreview(path: string, existed: boolean, before: string | null): Promise<boolean> {
  if (await RNFS.exists(path) !== existed) return false;
  if (!existed) return true;
  try { return await RNFS.readFile(path, 'utf8') === before; }
  catch { return false; }
}

type ReadBackState = 'matched' | 'mismatch' | 'unavailable';

/** Reads the file after a write so the result says what is really on disk, not only that a write was requested. */
async function readBackWritten(path: string, written: string, appended: boolean): Promise<ReadBackState> {
  try {
    if (typeof RNFS.readFile !== 'function') return 'unavailable';
    const now = await RNFS.readFile(path, 'utf8');
    if (typeof now !== 'string') return 'unavailable';
    return (appended ? now.endsWith(written) : now === written) ? 'matched' : 'mismatch';
  } catch { return 'unavailable'; }
}

function recordAppliedCheckpoint(checkpoint: { id: string } | null, writtenText: string): void {
  if (checkpoint) markFileCheckpointApplied(checkpoint.id, writtenText);
}

function readBackNote(state: ReadBackState): string {
  if (state === 'matched') return ' Read back from disk: the saved text matches what was written.';
  if (state === 'mismatch') return ' Warning: the disk readback did not match what was written. Check the file before relying on it.';
  return ' The file could not be read back, so the save is not independently confirmed.';
}

// eslint-disable-next-line complexity -- file write owns preview, approval, checkpoint, readback and undo note.
export async function writeFile(path: string, content: string, options: boolean | { append?: boolean; conversationId?: string } = false): Promise<string> {
  const append = typeof options === 'boolean' ? options : !!options.append;
  const conversationId = typeof options === 'boolean' ? undefined : options.conversationId;
  const p = await resolvePath(path);
  const exists = await RNFS.exists(p);
  let preview: { before: string | null; text: string };
  try { preview = await previewFileWrite({ path: p, exists, append, content }); }
  catch (error) { return `Nothing was written because Atlantis could not prepare a safe preview: ${(error as Error).message}`; }
  const ok = await confirm(
    append ? 'Add to file?' : exists ? 'Replace file?' : 'Create file?',
    `${p}\n\nChanges to review (+ added, - removed):\n${preview.text}`,
    append ? 'Add' : exists ? 'Replace' : 'Create',
  );
  if (!ok) return 'The user declined, or did not answer in time. Nothing was written.';
  if (!(await sameAsPreview(p, exists, preview.before))) return 'The file changed after the preview. Nothing was written; ask again to review the current file.';
  const change = await rememberBeforeChange(p, append ? 'Added to' : exists ? 'Replaced' : 'Created', conversationId);
  // Keep a version copy before this write, beside the one-step undo, so older versions can be restored later.
  const checkpoint = await saveFileCheckpoint(p, { note: append ? 'Before adding to' : exists ? 'Before replace' : 'Before create', ...(conversationId ? { conversationId } : {}) });
  await RNFS.mkdir(p.substring(0, p.lastIndexOf('/')));
  const appended = append && exists;
  if (appended) await RNFS.appendFile(p, content, 'utf8');
  else await RNFS.writeFile(p, content, 'utf8');
  recordAppliedCheckpoint(checkpoint, appended ? `${preview.before ?? ''}${content}` : content);
  const readBack = await readBackWritten(p, content, appended);
  const undoNote = change ? 'The person can undo this in Agent activity.' : conversationId && isSessionOnlyChat(conversationId)
    ? 'This private or protected chat change was not added to persistent undo history.' : 'This change is too big to undo.';
  return `Saved ${p} (${content.length} characters).${readBackNote(readBack)} ${undoNote}`;
}

/**
 * Writes a file the person has already approved, as part of a held coding change they pressed Approve on. Their press covered the
 * whole change and its files, so it is not asked again file by file. The old text is still kept, so it can be undone.
 */
export async function writeApprovedFile(path: string, content: string, options: { append?: boolean; conversationId?: string } = {}): Promise<string> {
  const p = await resolvePath(path);
  const exists = await RNFS.exists(p);
  const append = !!options.append && exists;
  const change = await rememberBeforeChange(p, append ? 'Added to' : exists ? 'Replaced' : 'Created', options.conversationId);
  const checkpoint = await saveFileCheckpoint(p, { note: append ? 'Before adding to' : exists ? 'Before replace' : 'Before create', ...(options.conversationId ? { conversationId: options.conversationId } : {}) });
  await RNFS.mkdir(p.substring(0, p.lastIndexOf('/')));
  if (append) await RNFS.appendFile(p, content, 'utf8');
  else await RNFS.writeFile(p, content, 'utf8');
  if (!append) recordAppliedCheckpoint(checkpoint, content);
  const readBack = await readBackWritten(p, content, append);
  return `Saved ${p} (${content.length} characters).${readBackNote(readBack)} ${change ? 'The person can undo this in Agent activity.' : 'This change is too big to undo.'}`;
}

/** Escapes text put into the small generated page title. */
const escapeTitle = (text: string): string => text.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] ?? ch));

/**
 * Saves a one-file website in the chat's approved workspace and opens its real rendered result in the in-app preview.
 * In a Windows coding chat with a work folder, the site goes under Sites/<name> in that folder. The preview blocks all
 * network access, checks the page in the local sandbox, and reports runtime or structure errors to the caller and the person.
 */
export async function createWebPage(name: string, html: string, conversationId?: string): Promise<string> {
  // Consume the gate approval before any early return, so it cannot apply to a later task.
  const approved = takeCodingWriteApproval();
  if (!html.trim()) return 'Nothing was saved: the page has no HTML.';
  const slug = (name || 'site').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'site';
  const ws = await workspaceDir();
  let target = `${ws}/Sites/${slug}/index.html`;
  try {
    const { pathForChat } = require('../coding/workFolder') as typeof import('../coding/workFolder');
    if (conversationId) target = await pathForChat(`Sites/${slug}/index.html`, conversationId);
  } catch (error) {
    return `Nothing was saved: ${error instanceof Error ? error.message : String(error)}`;
  }
  const page = /<html[\s>]/i.test(html)
    ? html
    : `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeTitle(name || 'Site')}</title></head><body>${html}</body></html>`;
  // A coding run's approval covers its own files. A direct page tool call still asks once before writing.
  const res = approved
    ? await writeApprovedFile(target, page, conversationId ? { conversationId } : {})
    : await writeFile(target, page, conversationId ? { conversationId } : false);
  // Only a page that really reached disk is previewed: a declined, too-large, unsafe or changed file says so.
  if (!res.startsWith('Saved ')) return res;
  let savedPath = target;
  try { savedPath = await resolvePath(target); } catch { /* the write above already confirmed the path */ }
  const { verifyWebsiteFiles, openSitePreview, previewOpenLine } = require('../coding/websitePreview') as typeof import('../coding/websitePreview');
  const files = [{ path: 'index.html', content: page }];
  const check = await verifyWebsiteFiles(files);
  const opened = openSitePreview(files, { title: name || slug, path: savedPath });
  return [res, previewOpenLine(opened), check.message, `Path: ${savedPath}`].join('\n');
}

export async function openFile(path: string): Promise<string> {
  const p = await resolvePath(path);
  if (!(await RNFS.exists(p))) return `File not found: ${p}`;
  // On Windows, open the real file in its own app (Word, Excel, Notepad, Explorer), not in a browser tab.
  const host = (globalThis as { atlasHost?: { ext?: (name: string, req?: Record<string, unknown>) => Promise<any> } }).atlasHost;
  if (typeof host?.ext === 'function') {
    try {
      await host.ext('file:open', { path: p });
      return `Opened ${p} in its Windows app.`;
    } catch (e) {
      return `Could not open ${p} in its app: ${e instanceof Error ? e.message : String(e)}`;
    }
  }
  await Native.openFile(p);
  return `Opened ${p}.`;
}

async function calendarPermission(): Promise<boolean> {
  const r = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.READ_CALENDAR);
  return r === PermissionsAndroid.RESULTS.GRANTED;
}

export async function calendarEvents(daysAhead = 7, daysBack = 0): Promise<string> {
  if (!(await calendarPermission())) return 'Calendar permission was not granted.';
  const start = Date.now() - daysBack * 86400000;
  const end = Date.now() + Math.max(1, daysAhead) * 86400000;
  const ev: any[] = await Native.calendarEvents(start, end);
  if (!ev.length) return 'No events in that period.';
  const f = (ms: number, allDay: boolean) => new Date(ms).toLocaleString(undefined, allDay ? { weekday: 'short', month: 'short', day: 'numeric' } : { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  return ev.map((e) => `- ${f(e.begin, e.allDay)}${e.allDay ? ' (all day)' : ' to '.concat(String(new Date(e.end).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })))}: ${e.title}${e.location ? ' @ '.concat(String(e.location)) : ''}${e.id ? ` [ref: ${e.id}]` : ''}`).join('\n');
}

/** A real local date and time (YYYY-MM-DDTHH:MM, optional seconds); impossible days and times return undefined. */
export function calendarDateTime(value: string | undefined): number | undefined {
  const m = String(value ?? '').trim().match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (!m) return undefined;
  const [year, month, day, hour, minute, second] = [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6] ?? 0)];
  if (hour > 23 || minute > 59 || second > 59) return undefined;
  const date = new Date(year, month - 1, day, hour, minute, second);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day ? date.getTime() : undefined;
}

/** A real calendar day (YYYY-MM-DD); impossible days return false. */
export function isRealCalendarDay(value: string | undefined): boolean {
  const m = String(value ?? '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return false;
  const date = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return date.getFullYear() === Number(m[1]) && date.getMonth() === Number(m[2]) - 1 && date.getDate() === Number(m[3]);
}

export async function addCalendarEvent(title: string, start: string, more: { end?: string; location?: string; description?: string } = {}): Promise<string> {
  const { end, location = '', description = '' } = more;
  const s = calendarDateTime(start);
  if (s === undefined) return 'Could not understand the start time. Use a format like 2026-10-05T14:00.';
  const endMs = calendarDateTime(end);
  const e = endMs !== undefined ? endMs : s + 3600000;
  await Native.addCalendarEvent(title, s, e, location, description);
  return 'Opened the calendar with the event filled in. The user confirms and saves it there.';
}

export interface CalendarEdit { ref?: string; match?: string; title?: string; start?: string; end?: string; location?: string; description?: string }

function calendarTime(value: string | undefined, label: string): number | undefined {
  const text = String(value ?? '').trim();
  if (!text) return undefined;
  const ms = calendarDateTime(text);
  if (ms === undefined) throw new Error(`Could not understand the ${label} time. Use a format like 2026-10-05T14:00.`);
  return ms;
}

interface CalendarRefResult { ref?: string; error?: string }

/** Finds the one nearby event whose title contains the wanted words, and returns its ref or a plain reason. */
async function calendarRefForTitle(wanted: string): Promise<CalendarRefResult> {
  if (!(await calendarPermission())) return { error: 'Calendar permission was not granted.' };
  const now = Date.now();
  const events: any[] = await Native.calendarEvents(now - 7 * 86400000, now + 365 * 86400000) || [];
  const needle = wanted.toLowerCase();
  const hits = events.filter((e) => String(e.title ?? '').toLowerCase().includes(needle));
  if (!hits.length) return { error: `No event titled "${wanted}" was found in the next year. Call calendar_events to find its ref.` };
  if (hits.length > 1) return { error: `More than one event matches "${wanted}". Call calendar_events and give the ref of the one to change.` };
  const ref = String(hits[0].id ?? '').trim();
  return ref ? { ref } : { error: 'That event has no reference. Call calendar_events and try again.' };
}

/** Opens the calendar app to edit one event, passing only the fields that change. */
export async function editCalendarEvent(edit: CalendarEdit): Promise<string> {
  if (!Native?.editCalendarEvent) return 'This build can read and add calendar events, but it cannot open an existing event for editing. Use the calendar app on your phone to change it.';
  const title = String(edit.title ?? '').trim();
  const location = String(edit.location ?? '').trim();
  const description = String(edit.description ?? '').trim();
  const start = calendarTime(edit.start, 'start');
  const end = calendarTime(edit.end, 'end');
  if (!title && start === undefined && end === undefined && !location && !description) return 'Give at least one new value to change: title, start, end, location or description.';
  let ref = String(edit.ref ?? '').trim();
  if (!ref) {
    const wanted = String(edit.match ?? '').trim();
    if (!wanted) return 'Call calendar_events first and give the event ref, or give the title of the event to change.';
    const found = await calendarRefForTitle(wanted);
    if (found.error || !found.ref) return found.error ?? 'That event has no reference. Call calendar_events and try again.';
    ref = found.ref;
  }
  await Native.editCalendarEvent(ref, title, start ?? 0, end ?? 0, location, description);
  return 'Opened the calendar event for editing with the new values filled in. The user confirms and saves it there.';
}

/** Pure: the repeat rule for a daily event, ending on a day (YYYY-MM-DD) when one is given. */
export const dailyRule = (until?: string): string => `FREQ=DAILY${isRealCalendarDay(until) ? ';UNTIL='.concat(String(String(until).trim().replace(/-/g, '')), 'T235959Z') : ''}`;

/**
 * Opens the calendar app with a daily study reminder filled in (19:00 by default, repeating until the exam day when there is one).
 * The person saves it there, and the calendar's own notification does the reminding, so Atlas needs no background alarm.
 */
export async function addDailyReminder(title: string, more: { hour?: number; until?: string; description?: string } = {}): Promise<string> {
  const { hour = 19, until, description = '' } = more;
  const start = new Date(); start.setHours(hour, 0, 0, 0);
  if (start.getTime() < Date.now()) start.setDate(start.getDate() + 1);
  if (!Native?.addRepeatingCalendarEvent) return 'This build cannot open the calendar for a repeating event.';
  await Native.addRepeatingCalendarEvent(title, start.getTime(), start.getTime() + 30 * 60000, dailyRule(until), description);
  return 'Opened the calendar with a daily reminder filled in. Save it there.';
}

/** The link that opens the phone's Messages or Email app with a draft filled in (nothing is sent from here). */
export function messageUrl(kind: 'text' | 'email' | 'call', body: string, who: { to?: string; subject?: string } = {}): string {
  const { to = '', subject = '' } = who;
  if (kind === 'call') return `tel:${to.replace(/[^\d+*#]/g, '')}`;
  if (kind === 'text') return `sms:${to.replace(/[^\d+,;]/g, '')}?body=${encodeURIComponent(body)}`;
  const recipient = to.replace(/[^\w@+.,;-]/g, '');
  return `mailto:${recipient}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

/** Opens Messages or Email with the draft ready; the user reads it and presses send themselves. */
export async function draftMessage(kind: string, body: string, who: { to?: string; subject?: string } = {}): Promise<string> {
  const { to = '', subject = '' } = who;
  const which = kind === 'email' ? 'email' : kind === 'call' ? 'call' : 'text';
  if (which === 'call' && !to.replace(/\D/g, '')) return 'There is no phone number to call. Ask the user for it.';
  if (which !== 'call' && !body.trim()) return 'The draft has no text. Write the message first.';
  const { Linking } = require('react-native');
  try {
    await Linking.openURL(messageUrl(which, body, { to, subject }));
  } catch {
    return `This phone could not open ${which === 'email' ? 'an email app' : which === 'call' ? 'the phone app' : 'a messaging app'}.`;
  }
  if (which === 'call') return 'Opened the phone app with the number filled in. The call starts only when the user presses call.';
  return `Opened ${which === 'email' ? 'the email app' : 'Messages'} with the draft filled in. Nothing is sent until the user presses send there.`;
}

/** Agent memory: facts the user wants the active agent to remember (stored on the phone). */
export async function rememberFact(fact: string, projectId?: string): Promise<string> {
  const clean = fact.trim().slice(0, 600);
  if (!clean) return 'Not saved: the remembered fact is empty.';
  const scope = require('../services/memoryWriteScope').resolveMemoryWriteScope(projectId);
  if (!scope.allowed) return 'Not saved: this is a private chat, protected project, or unavailable conversation context. Use an ordinary saved chat to remember a fact.';
  const { useAgentStore } = require('../stores/agentStore');
  const st = useAgentStore.getState();
  const agent = st.agents.find((a: any) => a.id === (scope.agentId || st.activeAgentId));
  // No agent is the default for new chats: keep the fact with the user's "About you" notes so every chat has it.
  if (!agent) {
    const { useAboutMe } = require('../stores/aboutMeStore');
    return useAboutMe.getState().addMemory(clean) === 'exists' ? 'Already remembered.' : `Remembered: ${clean}`;
  }
  const memories: string[] = agent.memories || [];
  if (memories.some((m) => m.toLowerCase() === clean.toLowerCase())) return 'Already remembered.';
  st.updateAgent(agent.id, { memories: [...memories, clean].slice(-100) });
  return `Remembered: ${clean}`;
}
