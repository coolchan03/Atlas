/**
 * The folder the Windows coding agent works in. The person picks it once; shell commands from a coding chat run there unless the
 * call names another folder. Only the Windows app can pick a folder (the desktop shell shows the folder dialog), so on Android
 * and the web the setting is hidden and nothing here is used.
 */
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';

interface WorkFolderState {
  folder: string;
  /** A command run after every coding edit, such as "npm run lint" or "npx tsc --noEmit". Empty for none. */
  afterEdit: string;
  setFolder: (folder: string) => void;
  setAfterEdit: (command: string) => void;
  clear: () => void;
}

export const useWorkFolder = create<WorkFolderState>()(persist((set) => ({
  folder: '',
  afterEdit: '',
  setFolder: (folder) => set({ folder: folder.trim() }),
  setAfterEdit: (command) => set({ afterEdit: command.replace(/[\r\n]+/g, ' ').trim().slice(0, 300) }),
  clear: () => set({ folder: '' }),
}), { name: 'atlas-work-folder', storage: createJSONStorage(() => AsyncStorage) }));

interface FolderHost { pickFolder?: () => Promise<string | null> }
const host = (): FolderHost | undefined => (globalThis as { atlasHost?: FolderHost }).atlasHost;

/** True in the Windows app, where a folder can be picked. */
export const workFolderAvailable = (): boolean => typeof host()?.pickFolder === 'function';

/** Shows the folder dialog and saves the choice. Returns the folder, or null when the person cancelled. */
export async function chooseWorkFolder(): Promise<string | null> {
  const pick = host()?.pickFolder;
  if (!pick) throw new Error('Choosing a folder only works in the Windows app.');
  const picked = await pick();
  if (picked) useWorkFolder.getState().setFolder(picked);
  return picked;
}

/** The folder a shell command runs in: the one the call names, else the saved work folder, else nothing (the shell uses the home folder). */
export const folderForCommand = (named?: string): string | undefined => named?.trim() || useWorkFolder.getState().folder || undefined;

/** The folder as a virtual path the file layer accepts: C:\code\shop becomes /C:/code/shop. */
export const virtualFolder = (folder: string): string => `/${folder.replace(/\\/g, '/').replace(/^\/+/, '').replace(/\/+$/, '')}`;

/** True for a path that already says where it is (absolute, a drive letter, or a UNC path), so it is left alone. */
const isAnchored = (p: string): boolean => /^([\\/]|[A-Za-z]:)/.test(p.trim());

/** A relative path from a coding chat, placed under the work folder. Anything else is returned as it was. */
export function inWorkFolder(path: string, folder: string): string {
  if (!folder || !path.trim() || isAnchored(path)) return path;
  const rel = path.trim().replace(/\\/g, '/').replace(/^\.\//, '');
  return rel.split('/').includes('..') ? path : `${virtualFolder(folder)}/${rel}`;
}

function effectiveAgentId(conv: { agentId?: string | null; projectId?: string | null } | null | undefined): string | null {
  try {
    const refs = require('../stores/storeRefs');
    const state = refs.agentStoreRef().getState();
    const project = conv?.projectId ? refs.projectStoreRef().getState().getProject(conv.projectId) ?? null : null;
    const { effectiveAgentIdForChat } = require('../agents/effectiveAgent') as typeof import('../agents/effectiveAgent');
    return effectiveAgentIdForChat(conv ?? null, {
      agents: state.agents, activeAgentId: state.activeAgentId, archivedAgents: state.archivedAgents ?? {}, project,
    });
  } catch { return conv?.agentId ?? null; }
}

let granted = '';
/** Opens the saved folder to the file layer once per run, so a folder chosen last time works after a restart. */
async function grant(folder: string): Promise<boolean> {
  if (granted === folder) return true;
  const reply = await (host() as { grantFolder?: (d: string) => Promise<{ ok: boolean }> } | undefined)?.grantFolder?.(folder);
  if (reply?.ok) granted = folder;
  return !!reply?.ok;
}

/**
 * The path a file tool should use in this chat. In a coding chat on Windows with a work folder chosen, a relative path means "in
 * the work folder"; in every other chat the path is left alone. The chat store is loaded here, when needed, so this module stays
 * out of the import cycle.
 */
export async function pathForChat(path: string, conversationId: string | undefined): Promise<string> {
  const folder = useWorkFolder.getState().folder;
  if (!folder || !workFolderAvailable() || !conversationId) return path;
  const anchored = isAnchored(path);
  const refs = require('../stores/storeRefs');
  const { isCodingConversation } = require('./codingChat') as typeof import('./codingChat');
  const conv = refs.chatStoreRef().getState().conversations.find((c: { id: string }) => c.id === conversationId);
  if (!isCodingConversation(conv, null, effectiveAgentId(conv))) return path;
  // A folder that cannot be opened (a flash drive that is out, or got another drive letter) must not send the files to the app's
  // own storage while commands still run in the folder, so the chat is told plainly instead.
  if (!(await grant(folder))) throw new Error(`The work folder ${folder} could not be opened. If it is on a flash drive, plug it in, or choose the folder again in Coding rules.`);
  if (climbs(path)) throw new Error(`A coding chat works inside ${folder}. Paths with .. could leave it, so give the path from the work folder without ..`);
  if (!anchored) return inWorkFolder(path, folder);
  if (!isInside(path, folder)) throw new Error(`A coding chat works inside ${folder}. That path is outside it. Use a path inside the work folder, or choose another folder in Coding rules.`);
  // The file layer takes the virtual form (/C:/code/shop/a.js); a backslash path would be refused there as an invalid path.
  return virtualFolder(path.replace(/^\/+(?=[A-Za-z]:)/, ''));
}

/**
 * The folder a coding chat's files live in, in the virtual form the file layer takes: the work folder in a coding chat on Windows,
 * else null (the chat uses the app's workspace). The folder is opened to the file layer first.
 */
export async function workRootForChat(conversationId: string | undefined): Promise<string | null> {
  const folder = useWorkFolder.getState().folder;
  if (!folder || !workFolderAvailable() || !conversationId) return null;
  const refs = require('../stores/storeRefs');
  const { isCodingConversation } = require('./codingChat') as typeof import('./codingChat');
  const conv = refs.chatStoreRef().getState().conversations.find((c: { id: string }) => c.id === conversationId);
  if (!isCodingConversation(conv, null, effectiveAgentId(conv))) return null;
  return (await grant(folder)) ? virtualFolder(folder) : null;
}

/**
 * The saved work folder for a team or project reading code in a project, in the virtual form the file layer takes.
 * Returns null when no work folder is chosen or this is not the Windows app.
 */
export async function workRootForProject(projectId: string | undefined): Promise<string | null> {
  const folder = useWorkFolder.getState().folder;
  if (!folder || !workFolderAvailable() || !projectId) return null;
  return (await grant(folder)) ? virtualFolder(folder) : null;
}

/**
 * True for a path in the virtual form (/C:/code/shop/a.js) inside the saved work folder, on Windows only. The file layer accepts
 * these besides its own storage; the desktop side checks again that the folder was opened to it.
 */
export function isWorkFolderPath(path: string): boolean {
  const folder = useWorkFolder.getState().folder;
  return !!folder && workFolderAvailable() && /^\/[A-Za-z]:\//.test(path) && isInside(path, folder);
}

/** True when a path has a .. step, which could climb out of any folder. */
const climbs = (p: string): boolean => p.replace(/\\/g, '/').split('/').includes('..');

/** Whether a path that names its own place (a drive path, or the virtual /C:/ form) is the work folder or something under it. */
export function isInside(path: string, folder: string): boolean {
  if (climbs(path)) return false;
  const norm = (p: string) => p.replace(/\\/g, '/').replace(/^\/+(?=[A-Za-z]:)/, '').replace(/\/+$/, '').toLowerCase();
  const p = norm(path); const f = norm(folder);
  return p === f || p.startsWith(`${f}/`);
}
