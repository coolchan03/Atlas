/**
 * File tools for the Windows app: move a file or folder, copy one, and make a new folder on this PC.
 * They use the desktop shell's own file layer (`atlasHost.fsRaw`), which accepts only the Atlas data folder,
 * the work folder and folders the person picked in a Windows dialog. Nothing is overwritten: a name that is
 * already taken is refused and the person or model chooses another. Tool calls still go through the usual
 * yes in chat because none of these names is on the read list in toolPolicy.ts.
 */
import type { ToolDefinition } from '../services/tools/types';

interface FsHost {
  move?: (from: string, to: string) => Promise<unknown>;
  copy?: (from: string, to: string) => Promise<unknown>;
  mkdir?: (path: string) => Promise<unknown>;
  exists?: (path: string) => Promise<boolean>;
  stat?: (path: string) => Promise<{ isFile?: boolean; isDirectory?: boolean }>;
}

/** The desktop shell's file bridge. Undefined on Android, iOS and the plain web build. */
const fileHost = (): FsHost | undefined => (globalThis as { atlasHost?: { fsRaw?: FsHost } }).atlasHost?.fsRaw;

/** True in the Windows app build that carries the file tools. */
export const windowsFileToolsAvailable = (): boolean => {
  const h = fileHost();
  return typeof h?.move === 'function' && typeof h?.copy === 'function' && typeof h?.mkdir === 'function';
};

const MAX_PATH = 1024;

/** True when a string holds a control character (0-31 or 127). Pure. */
function hasControlCharacters(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code < 32 || code === 127) return true;
  }
  return false;
}

/**
 * Checks a path before it goes to the file layer. Drive paths (C:\Folder\file.txt) and virtual paths
 * (/C:/Folder/file.txt, /atlas/files/note.txt) are accepted. Paths with `..`, device paths, UNC paths,
 * alternate data streams and control characters are refused. Pure.
 */
export function cleanWindowsPath(value: unknown, label: string): string {
  if (typeof value !== 'string') throw new Error(`Give the ${label} as a path, for example C:\\Users\\You\\Documents\\file.txt.`);
  const raw = value.trim().replace(/^file:\/\//i, '');
  if (!raw) throw new Error(`Give the ${label} path, for example C:\\Users\\You\\Documents\\file.txt.`);
  if (raw.length > MAX_PATH) throw new Error(`That ${label} path is too long.`);
  if (hasControlCharacters(raw)) throw new Error(`That ${label} path has characters Atlantis does not accept.`);
  if (/^\\\\/.test(raw)) throw new Error('UNC and device paths are not allowed. Use a drive path such as C:\\Folder or a folder inside Atlantis.');
  const slashed = raw.replace(/\\/g, '/');
  if (slashed.split('/').some((seg) => seg === '..')) throw new Error('Paths with .. are not allowed.');
  // A colon is allowed only once, as the drive letter: "C:" or "/C:". Anything else is an alternate data stream.
  const drive = /^\/?[A-Za-z]:/.exec(slashed);
  const withoutDrive = drive ? slashed.slice(drive[0].length) : slashed;
  if (withoutDrive.includes(':')) throw new Error('A path may not contain a colon except the drive letter, such as C:.');
  if (drive && !withoutDrive.startsWith('/')) throw new Error(`Give a full ${label} path starting with the drive and a slash, such as C:\\Folder\\file.txt.`);
  if (!drive && !slashed.startsWith('/')) throw new Error(`Give a full ${label} path, such as C:\\Users\\You\\Documents\\file.txt or /atlas/files/note.txt.`);
  if (/^\/+$/.test(withoutDrive)) throw new Error(`Give a ${label} path with a name, not a drive root.`);
  return raw;
}

const comparable = (value: string): string => value.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();

/** True when two paths name the same place (case and slash style do not matter on Windows). Pure. */
export const sameWindowsPath = (a: string, b: string): boolean => comparable(a) === comparable(b);

/** Folders above a path, nearest first, that could be a folder the person picked in an earlier session. */
function parentFolders(target: string): string[] {
  const full = target.trim().replace(/^\/+([A-Za-z]:)/, '$1').replace(/\//g, '\\').replace(/\\+$/, '');
  const out: string[] = [];
  let at = full.lastIndexOf('\\');
  while (at > 0) {
    const dir = full.slice(0, at);
    if (!dir || /^[A-Za-z]:$/.test(dir)) break;
    out.push(dir);
    at = dir.lastIndexOf('\\');
  }
  return out;
}

/**
 * Asks the desktop host to reopen a folder the person picked in an earlier session. The host only grants folders
 * already in its trusted list (`dev:grantFolder`), so this never widens access; it only restores it after a restart.
 */
async function ensureFolderAccess(target: string): Promise<void> {
  if (/^\/?atlas(\/|$)/i.test(target)) return;
  const grant = (globalThis as { atlasHost?: { grantFolder?: (dir: string) => Promise<{ ok?: boolean } | undefined> } }).atlasHost?.grantFolder;
  if (typeof grant !== 'function') return;
  for (const dir of parentFolders(target)) {
    try {
      const reply = await grant(dir);
      if (reply?.ok === true) return;
    } catch { /* try the next parent; only a trusted folder can be granted */ }
  }
}

async function exists(fs: FsHost, path: string): Promise<boolean | null> {
  if (typeof fs.exists !== 'function') return null;
  try { return (await fs.exists(path)) === true; } catch { return null; }
}

function moveOrCopyText(change: { verb: 'move' | 'copy'; from: string; to: string; confirmed: boolean }): string {
  const { verb, from, to, confirmed } = change;
  if (confirmed) return verb === 'move' ? `Moved ${from} to ${to}.` : `Copied ${from} to ${to}.`;
  return `Asked Windows to ${verb} ${from} to ${to}, but the result could not be confirmed. Check with list_files before telling the person it is done.`;
}

/**
 * Runs one Windows file tool and returns a plain sentence for the model. Refuses a missing source, a taken
 * destination (never overwrites) and a move onto itself. Throws when the desktop host or the tool is unknown.
 */
export async function runWindowsFileTool(name: string, args: Record<string, unknown>): Promise<string> {
  const fs = fileHost();
  if (!fs || typeof fs.move !== 'function' || typeof fs.copy !== 'function' || typeof fs.mkdir !== 'function') {
    throw new Error('These file tools work only in the Windows app.');
  }
  if (name === 'create_folder') {
    const folder = cleanWindowsPath(args.path, 'folder');
    if (typeof fs.mkdir !== 'function') throw new Error('These file tools work only in the Windows app.');
    await ensureFolderAccess(folder);
    const before = await exists(fs, folder);
    if (before === true) throw new Error(`Something already exists at ${folder}. Choose a new name.`);
    await fs.mkdir(folder);
    const after = await exists(fs, folder);
    return after === false
      ? `Asked Windows to create the folder ${folder}, but it could not be confirmed. Check with list_files.`
      : `Created the folder ${folder}.`;
  }
  if (name !== 'move_file' && name !== 'copy_file') throw new Error(`Unknown Windows file tool: ${name}`);
  const from = cleanWindowsPath(args.from, 'source');
  const to = cleanWindowsPath(args.to, 'destination');
  if (sameWindowsPath(from, to)) throw new Error('The source and destination are the same path.');
  await ensureFolderAccess(from);
  await ensureFolderAccess(to);
  const sourceBefore = await exists(fs, from);
  if (sourceBefore === false) throw new Error(`The source was not found: ${from}. Check the path with list_files.`);
  if (await exists(fs, to) === true) throw new Error(`The destination already exists: ${to}. Choose a new name; this tool never overwrites.`);
  if (name === 'move_file') await fs.move(from, to);
  else await fs.copy(from, to);
  const destAfter = await exists(fs, to);
  const sourceGone = name === 'move_file' ? await exists(fs, from) === false : true;
  const confirmed = destAfter !== false && (name === 'copy_file' || sourceGone || sourceBefore === null);
  return moveOrCopyText({ verb: name === 'move_file' ? 'move' : 'copy', from, to, confirmed });
}

/** The Windows file tools. The parent registers these in the tool registry and Agent mode list. */
export const WINDOWS_FILE_TOOL_SPECS: ToolDefinition[] = [
  {
    id: 'move_file', name: 'move_file', displayName: 'Move a file or folder', icon: 'move', windowsOnly: true,
    description: 'Move a file or folder on this Windows PC to another folder or name, such as tidying Downloads into Documents. Give full source and destination paths. The destination must be new: this never overwrites an existing file or folder. Only the Atlas folder, the work folder and folders you picked in a dialog can be reached. Ask the person first; the call asks for their yes in chat.',
    parameters: {
      from: { type: 'string', description: 'Path of the file or folder to move, for example C:\\Users\\You\\Downloads\\report.pdf', required: true },
      to: { type: 'string', description: 'New path for the file or folder, for example C:\\Users\\You\\Documents\\report.pdf', required: true },
    },
  },
  {
    id: 'copy_file', name: 'copy_file', displayName: 'Copy a file or folder', icon: 'copy', windowsOnly: true,
    description: 'Copy a file or folder on this Windows PC, leaving the original in place. The destination must be new: this never overwrites an existing file or folder. Only the Atlas folder, the work folder and folders you picked in a dialog can be reached. Ask the person first; the call asks for their yes in chat.',
    parameters: {
      from: { type: 'string', description: 'Path of the file or folder to copy', required: true },
      to: { type: 'string', description: 'Path for the copy; it must not exist yet', required: true },
    },
  },
  {
    id: 'create_folder', name: 'create_folder', displayName: 'Make a folder', icon: 'folder-plus', windowsOnly: true,
    description: 'Make a new folder (and any missing parent folders) on this Windows PC, for example C:\\Users\\You\\Documents\\Invoices 2027. Fails when something already exists at that path. Only the Atlas folder, the work folder and folders you picked in a dialog can be reached. Ask the person first; the call asks for their yes in chat.',
    parameters: {
      path: { type: 'string', description: 'Path of the new folder', required: true },
    },
  },
];

export const WINDOWS_FILE_TOOL_IDS = new Set(WINDOWS_FILE_TOOL_SPECS.map((s) => s.id));
