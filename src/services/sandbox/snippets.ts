/**
 * Saved playground snippets: named code samples kept on this device only, so a person can load, edit and run
 * them again later. Stored with a plain AsyncStorage helper; never restored from a backup and never synced.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SANDBOX_LIMITS } from './sandboxPage';
import { SANDBOX_LANGUAGES } from './languages';
import type { PlaygroundLanguage } from './runtimeStatus';

const STORAGE_KEY = 'atlas-sandbox-snippets-v1';
export const MAX_SNIPPETS = 30;
export const MAX_SNIPPET_NAME = 60;

export type SnippetLanguage = PlaygroundLanguage;

export interface SandboxSnippet {
  id: string;
  name: string;
  language: SnippetLanguage;
  code: string;
  input: string;
  savedAt: number;
}

export interface SnippetInput {
  name: string;
  language: SnippetLanguage;
  code: string;
  input?: string;
  now?: number;
}

export type SaveSnippetResult = { ok: true; snippet: SandboxSnippet } | { ok: false; error: string };

const LANGUAGES: readonly string[] = SANDBOX_LANGUAGES.filter((l) => l.mode === 'run' || l.mode === 'online').map((l) => l.id);

function validSnippet(value: unknown): value is SandboxSnippet {
  if (!value || typeof value !== 'object') return false;
  const row = value as Record<string, unknown>;
  return typeof row.id === 'string' && row.id.length > 0 && row.id.length <= 120 &&
    typeof row.name === 'string' && row.name.length > 0 && row.name.length <= MAX_SNIPPET_NAME &&
    typeof row.language === 'string' && LANGUAGES.includes(row.language) &&
    typeof row.code === 'string' && row.code.length > 0 && row.code.length <= SANDBOX_LIMITS.maxCodeChars &&
    typeof row.input === 'string' && row.input.length <= SANDBOX_LIMITS.maxCodeChars &&
    typeof row.savedAt === 'number' && Number.isFinite(row.savedAt) && row.savedAt > 0;
}

function parseSnippets(raw: string | null): SandboxSnippet[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(validSnippet).sort((a, b) => b.savedAt - a.savedAt).slice(0, MAX_SNIPPETS);
  } catch {
    return [];
  }
}

async function read(): Promise<SandboxSnippet[]> {
  try { return parseSnippets(await AsyncStorage.getItem(STORAGE_KEY)); } catch { return []; }
}

/** Saved snippets on this device, newest first. Damaged entries are dropped. */
export async function listSnippets(): Promise<SandboxSnippet[]> {
  return read();
}

/** Saves one snippet locally. Refuses a blank name, blank code, or more than 30 saved snippets. */
export async function saveSnippet(input: SnippetInput): Promise<SaveSnippetResult> {
  const name = input.name.trim().slice(0, MAX_SNIPPET_NAME);
  if (!name) return { ok: false, error: 'Give the snippet a name.' };
  if (!input.code.trim()) return { ok: false, error: 'Write some code before saving a snippet.' };
  if (input.code.length > SANDBOX_LIMITS.maxCodeChars) return { ok: false, error: 'This code is too long to save as one snippet.' };
  if (!LANGUAGES.includes(input.language)) return { ok: false, error: 'Choose a language this device can run.' };
  const existing = await read();
  if (existing.length >= MAX_SNIPPETS) return { ok: false, error: `There are already ${MAX_SNIPPETS} saved snippets. Delete one first.` };
  const now = input.now ?? Date.now();
  let sequence = 1;
  let id = `snippet-${now}-${sequence}`;
  while (existing.some((snippet) => snippet.id === id)) { sequence += 1; id = `snippet-${now}-${sequence}`; }
  const snippet: SandboxSnippet = {
    id, name, language: input.language, code: input.code,
    input: (input.input ?? '').slice(0, SANDBOX_LIMITS.maxCodeChars), savedAt: now,
  };
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify([snippet, ...existing].slice(0, MAX_SNIPPETS)));
  } catch {
    return { ok: false, error: 'The snippet could not be saved on this device.' };
  }
  return { ok: true, snippet };
}

/** Deletes one saved snippet. Returns true when a snippet was removed. */
export async function deleteSnippet(id: string): Promise<boolean> {
  const existing = await read();
  const next = existing.filter((snippet) => snippet.id !== id);
  if (next.length === existing.length) return false;
  try { await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)); } catch { return false; }
  return true;
}

/** Test helper: forget all saved snippets. */
export async function clearSnippets(): Promise<void> {
  try { await AsyncStorage.removeItem(STORAGE_KEY); } catch { /* already gone */ }
}
