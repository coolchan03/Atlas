/**
 * Per-project explicit writable roots (audit AG-021). When roots are set for a project, file-writing tools may
 * only change paths inside those roots. With no roots set, the existing workspace and work-folder rules apply,
 * so existing chats keep working. Pure checks plus a small persisted store.
 */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { ToolCall } from './types';

interface WritableRootsState {
  rootsByScope: Record<string, string[]>;
  setRoots: (scopeId: string, roots: string[]) => void;
  addRoot: (scopeId: string, root: string) => void;
  removeRoot: (scopeId: string, root: string) => void;
  clearRoots: (scopeId: string) => void;
}

export const DEFAULT_WRITABLE_SCOPE = 'default';

/** The store key for a project, or the default scope outside projects. */
export const scopeForProject = (projectId?: string | null): string => (projectId ? `project:${projectId}` : DEFAULT_WRITABLE_SCOPE);

/** Cleans one typed root: trimmed, forward slashes, no trailing slash. */
export function cleanRoot(root: string): string {
  return String(root ?? '').trim().replace(/\\/g, '/').replace(/\/+$/, '');
}

/** Cleans a typed list: one root per line or comma, no repeats. */
export function cleanRoots(roots: string[]): string[] {
  return [...new Set(roots.map((root) => cleanRoot(root)).filter(Boolean))];
}

export const useWritableRoots = create<WritableRootsState>()(persist((set) => ({
  rootsByScope: {},
  setRoots: (scopeId, roots) => set((state) => {
    const rootsByScope = { ...state.rootsByScope };
    const cleaned = cleanRoots(roots);
    if (cleaned.length) rootsByScope[scopeId] = cleaned;
    else delete rootsByScope[scopeId];
    return { rootsByScope };
  }),
  addRoot: (scopeId, root) => set((state) => {
    const cleaned = cleanRoot(root);
    if (!cleaned) return state;
    const current = state.rootsByScope[scopeId] ?? [];
    if (current.some((entry) => samePath(entry, cleaned))) return state;
    return { rootsByScope: { ...state.rootsByScope, [scopeId]: [...current, cleaned] } };
  }),
  removeRoot: (scopeId, root) => set((state) => {
    const current = state.rootsByScope[scopeId] ?? [];
    const next = current.filter((entry) => !samePath(entry, root));
    const rootsByScope = { ...state.rootsByScope };
    if (next.length) rootsByScope[scopeId] = next;
    else delete rootsByScope[scopeId];
    return { rootsByScope };
  }),
  clearRoots: (scopeId) => set((state) => {
    const rootsByScope = { ...state.rootsByScope };
    delete rootsByScope[scopeId];
    return { rootsByScope };
  }),
}), { name: 'atlas-writable-roots', storage: createJSONStorage(() => AsyncStorage) }));

/** Roots explicitly allowed for a project (or the default scope). */
export function writableRootsFor(projectId?: string | null): string[] {
  return useWritableRoots.getState().rootsByScope[scopeForProject(projectId)] ?? [];
}

const isWindowsLike = (path: string): boolean => /^[a-z]:\//i.test(path) || path.startsWith('//');

/** Normalizes separators and removes a trailing slash; does not resolve symlinks. Pure. */
export function normalizeWritablePath(input: string): string {
  let path = String(input ?? '').trim().replace(/\\/g, '/');
  path = path.replace(/^\/+(?=[A-Za-z]:\/)/, '');
  path = path.replace(/\/+$/, '');
  return path || '/';
}

function samePath(a: string, b: string): boolean {
  const left = normalizeWritablePath(a);
  const right = normalizeWritablePath(b);
  if (isWindowsLike(left) || isWindowsLike(right)) return left.toLowerCase() === right.toLowerCase();
  return left === right;
}

/** True when a path has a parent step or null byte. Pure. */
export function hasUnsafePathParts(input: string): boolean {
  const path = String(input ?? '');
  if (path.includes('\0')) return true;
  return path.replace(/\\/g, '/').split('/').some((part) => part === '..');
}

/** True when `target` is the root or sits inside it. Pure. */
export function isInsideWritableRoot(target: string, root: string): boolean {
  if (!target || !root || hasUnsafePathParts(target)) return false;
  const t = normalizeWritablePath(target);
  const r = normalizeWritablePath(root);
  const windows = isWindowsLike(t) || isWindowsLike(r);
  const left = windows ? t.toLowerCase() : t;
  const right = windows ? r.toLowerCase() : r;
  return left === right || left.startsWith(`${right}/`);
}

const WRITE_ACTIONS = new Set(['save', 'edit', 'create']);
const WRITE_TOOLS = new Set([
  'write_file', 'manage_document', 'edit_document', 'edit_spreadsheet', 'edit_presentation', 'edit_pdf',
  'create_document', 'create_spreadsheet', 'create_presentation', 'write_pdf', 'update_project_document',
  'pdf_form_fill', 'move_file', 'copy_file', 'create_folder',
]);
const PATH_KEYS = ['path', 'file', 'filePath', 'filename', 'target', 'destination', 'folder'];
/** File tools on Windows use from/to for move and copy, and path for a new folder. */
const TOOL_PATH_KEYS: Record<string, string[]> = {
  move_file: ['from', 'to'],
  copy_file: ['from', 'to'],
  create_folder: ['path'],
  pdf_form_fill: ['path', 'output'],
};

function isWriteCall(call: ToolCall): boolean {
  if (call.name === 'manage_document') return WRITE_ACTIONS.has(String(call.arguments?.action ?? '').toLowerCase());
  return WRITE_TOOLS.has(call.name);
}

function targetPaths(call: ToolCall): string[] {
  const args = call.arguments ?? {};
  const keys = call.name === 'run_shell' ? ['folder', 'cwd', 'workdir'] : (TOOL_PATH_KEYS[call.name] ?? PATH_KEYS);
  const found: string[] = [];
  for (const key of keys) {
    const value = args[key];
    if (typeof value === 'string' && value.trim()) found.push(value.trim());
  }
  return found;
}

/** Refusal reason when a write would leave the project's explicit writable roots, or undefined when allowed. Pure. */
export function writablePathRefusal(call: ToolCall, roots: string[] = writableRootsFor(call.context?.projectId)): string | undefined {
  if (!roots.length) return undefined;
  const shell = call.name === 'run_shell';
  if (!shell && !isWriteCall(call)) return undefined;
  const paths = targetPaths(call);
  if (!paths.length) {
    return `The "${call.name}" tool was not run because this project has explicit writable roots and no target path was given. Give a full path inside one of: ${roots.join(', ')}.`;
  }
  for (const path of paths) {
    const absolute = /^(?:[A-Za-z]:[\\/]|[\\/])/.test(path);
    if (!absolute) {
      return `The "${call.name}" tool was not run because "${path}" is not a full path inside this project's writable roots: ${roots.join(', ')}.`;
    }
    if (hasUnsafePathParts(path) || !roots.some((root) => isInsideWritableRoot(path, root))) {
      return `The "${call.name}" tool was not run because "${path}" is outside this project's writable roots: ${roots.join(', ')}. Only paths inside those roots can be changed.`;
    }
  }
  return undefined;
}
