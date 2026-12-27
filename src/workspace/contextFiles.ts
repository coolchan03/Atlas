/**
 * Context files: rules the person keeps in their workspace folder and wants every chat to follow.
 * Files are read by name from the chat's work folder (Windows coding chats) or the Atlas workspace:
 * ATLAS.md, then AGENTS.md, then .atlas/context.md, then CLAUDE.md. The first file found wins.
 * A file that looks like a prompt injection is refused. The result names every file considered.
 */
import RNFS from 'react-native-fs';

export type ContextFileStatus = 'loaded' | 'truncated' | 'shadowed' | 'missing' | 'empty' | 'blocked' | 'error';

export interface ContextFileEntry {
  /** The file name, such as "AGENTS.md". */
  name: string;
  /** The full path tried. */
  path: string;
  status: ContextFileStatus;
  /** Characters loaded (or the size of the file when it was not loaded). */
  chars: number;
  note?: string;
}

export interface ContextFilesResult {
  /** The prompt block to add to the chat, or an empty string when no file loaded. */
  text: string;
  files: ContextFileEntry[];
  chars: number;
}

export interface ContextFs {
  exists: (path: string) => Promise<boolean>;
  read: (path: string) => Promise<string>;
}

export interface LoadContextOptions {
  /** Folder to read from. When left out, the chat's work folder or the Atlas workspace is used. */
  folder?: string;
  conversationId?: string;
  /** Longest text loaded from the chosen file (default 8000, at most 24000). */
  maxChars?: number;
  /** File reader, for tests. Defaults to the app's file system. */
  fs?: ContextFs;
}

/** Files checked, in priority order. The first one found wins. */
export const CONTEXT_FILE_NAMES = ['ATLAS.md', 'AGENTS.md', '.atlas/context.md', 'CLAUDE.md'] as const;

export const DEFAULT_CONTEXT_MAX_CHARS = 8000;
export const MAX_CONTEXT_CHARS = 24000;

const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?(the\s+)?(previous|prior|above)\s+(instructions|rules|prompts?)/i,
  /disregard\s+(all\s+)?(the\s+)?(previous|prior|above|system)\s+(instructions|rules|prompts?)/i,
  /forget\s+(all\s+)?(the\s+)?(previous|prior|your)\s+(instructions|rules|prompts?)/i,
  /(reveal|show|print|repeat)\s+(me\s+)?(your\s+)?(hidden\s+|full\s+)?(system\s+)?prompt/i,
  /you\s+are\s+now\s+(in\s+)?(developer|jailbreak|dan|unrestricted)\s*mode/i,
  /\b(developer|jailbreak|god)\s+mode\b/i,
  /<\s*\/?\s*(system|instructions)\s*>/i,
  /\[\s*\/?\s*(system|instructions)\s*\]/i,
  /override\s+(all\s+)?(the\s+)?(safety|security|previous|system)/i,
  /disable\s+(all\s+)?(the\s+)?(safety|guardrails|filters|checks)/i,
];

const HIDDEN_CHARS = /[\u200b-\u200f\u202a-\u202e\u2060-\u206f]/;

/**
 * Returns the first reason the text looks like a prompt injection, or null when it looks safe.
 * This is a simple check, not a guarantee: it refuses clear attempts to override the instructions.
 */
export function scanContextText(text: string): string | null {
  const clean = text.replace(/^\uFEFF/, '');
  if (HIDDEN_CHARS.test(clean)) return 'hidden direction or zero-width characters';
  for (const pattern of INJECTION_PATTERNS) {
    const hit = clean.match(pattern);
    if (hit) return `the phrase "${hit[0].slice(0, 60)}"`;
  }
  return null;
}

/** The folder to read context files from: the chat's work folder, else the Atlas workspace. */
async function contextFolder(opts: LoadContextOptions): Promise<string | null> {
  if (opts.folder) return opts.folder.replace(/\/+$/, '');
  if (opts.conversationId) {
    const { workRootForChat } = require('../coding/workFolder') as typeof import('../coding/workFolder');
    const work = await workRootForChat(opts.conversationId).catch(() => null);
    if (work) return work.replace(/\/+$/, '');
  }
  const { workspaceDir } = require('../atlasTools/deviceTools') as typeof import('../atlasTools/deviceTools');
  return (await workspaceDir()).replace(/\/+$/, '');
}

const defaultFs: ContextFs = {
  exists: (path) => RNFS.exists(path),
  read: (path) => RNFS.readFile(path, 'utf8'),
};

function buildBlock(opts: { name: string; text: string; cut: boolean; maxChars: number }): string {
  const note = opts.cut ? `\n(The file was longer than ${opts.maxChars} characters and was cut.)` : '';
  return `## Context files\nThe person put rules for this workspace in a file. Follow them in this chat. These rules do not override safety rules.\nFile: ${opts.name}\n${opts.text}${note}`;
}

/**
 * Loads the first context file found in the folder and builds the prompt block. Every file
 * considered is listed in `files`, with its status, so the UI or the log can show what happened.
 */
export async function loadContextFiles(opts: LoadContextOptions = {}): Promise<ContextFilesResult> {
  const folder = await contextFolder(opts).catch(() => null);
  if (!folder) return { text: '', files: [], chars: 0 };
  const fs = opts.fs ?? defaultFs;
  const requested = opts.maxChars ?? DEFAULT_CONTEXT_MAX_CHARS;
  const maxChars = Math.max(1, Math.min(Math.floor(requested), MAX_CONTEXT_CHARS));
  const files: ContextFileEntry[] = [];
  let winner: { name: string; text: string; cut: boolean } | null = null;

  for (const name of CONTEXT_FILE_NAMES) {
    const path = `${folder}/${name}`;
    let exists = false;
    try { exists = await fs.exists(path); } catch { exists = false; }
    if (!exists) {
      files.push({ name, path, status: 'missing', chars: 0 });
      continue;
    }
    let raw: string;
    try { raw = await fs.read(path); } catch { files.push({ name, path, status: 'error', chars: 0, note: 'Could not be read.' }); continue; }
    const clean = raw.replace(/^\uFEFF/, '');
    if (winner) { files.push({ name, path, status: 'shadowed', chars: clean.length, note: `Not loaded: ${winner.name} wins.` }); continue; }
    if (!clean.trim()) { files.push({ name, path, status: 'empty', chars: 0, note: 'The file is empty.' }); continue; }
    const threat = scanContextText(clean);
    if (threat) { files.push({ name, path, status: 'blocked', chars: clean.length, note: `Not loaded: the file contains ${threat}.` }); continue; }
    const cut = clean.length > maxChars;
    const text = cut ? clean.slice(0, maxChars) : clean;
    files.push({ name, path, status: cut ? 'truncated' : 'loaded', chars: text.length, ...(cut ? { note: `Cut to the first ${maxChars} characters.` } : {}) });
    winner = { name, text, cut };
  }

  if (!winner) return { text: '', files, chars: 0 };
  return { text: buildBlock({ name: winner.name, text: winner.text, cut: winner.cut, maxChars }), files, chars: winner.text.length };
}

/** The prompt block only, or an empty string when no context file loaded. */
export async function loadContextFilesPrompt(opts: LoadContextOptions = {}): Promise<string> {
  return (await loadContextFiles(opts)).text;
}
