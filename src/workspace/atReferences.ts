/**
 * @ references in a message: typing @notes.txt or @src/app.ts pulls that workspace file into the
 * chat's context, so the model can read it without a separate tool call. Parsing ignores fenced
 * code blocks, inline code, email addresses and web links. Reading is capped per file and in total.
 */
import RNFS from 'react-native-fs';
import { hasControlCharacter } from '../utils/controlCharacters';

export interface AtReference {
  /** The text exactly as written, including the @ sign. */
  raw: string;
  /** The path after the @ sign, with quotes removed. */
  path: string;
  /** Where the reference starts in the message. */
  index: number;
}

export type RefStatus = 'loaded' | 'missing' | 'skipped' | 'too-large' | 'unreadable';

export interface ReferencedFile {
  path: string;
  status: RefStatus;
  chars: number;
  note?: string;
}

export interface AtReferencesResult {
  /** Text to add to the chat context, or an empty string when the message has no @ references. */
  text: string;
  refs: ReferencedFile[];
  chars: number;
}

export interface ExpandOptions {
  conversationId?: string;
  /** Turns a path from the message into a safe absolute path. Defaults to the chat workspace rules. */
  resolve?: (path: string, conversationId?: string) => Promise<string>;
  exists?: (path: string) => Promise<boolean>;
  size?: (path: string) => Promise<number>;
  read?: (path: string) => Promise<string>;
  maxFiles?: number;
  maxCharsPerFile?: number;
  maxTotalChars?: number;
}

/** Most files pulled in by @ in one message. */
export const MAX_AT_FILES = 10;
export const MAX_AT_CHARS_PER_FILE = 8000;
export const MAX_AT_TOTAL_CHARS = 20000;
const MAX_AT_READ_BYTES = 400_000;

const BINARY_EXT = new Set([
  'png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'ico', 'heic', 'mp3', 'wav', 'm4a', 'ogg', 'flac', 'mp4', 'mov', 'mkv', 'webm', 'avi',
  'pdf', 'zip', 'gz', 'tar', 'rar', '7z', 'docx', 'xlsx', 'pptx', 'odt', 'ods', 'odp', 'apk', 'exe', 'bin', 'gguf', 'safetensors', 'so', 'dll', 'db', 'sqlite',
]);

/** Replaces code spans with spaces of the same length, so positions stay the same and code is skipped. */
function maskCode(text: string): string {
  const blank = (match: string) => ' '.repeat(match.length);
  return text.replace(/```[\s\S]*?```/g, blank).replace(/`[^`\n]*`/g, blank);
}

const TRAILING = /[.,;:!?)\]}]+$/;

/** True when the text before the @ sign allows a reference there (start, space, or an opening mark). */
const opensReference = (before: string): boolean => before === '' || /[\s([{,:;]/.test(before);

/** True when a token looks like a file path rather than a name or a word. */
function looksLikePath(token: string): boolean {
  if (!token || token.startsWith('@') || token.includes('://')) return false;
  if (/^[a-z][a-z0-9+.-]*:$/i.test(token)) return false;
  if (token.includes('/') || token.includes('\\')) return true;
  return /^[^@\s]+\.[A-Za-z0-9]{1,12}$/.test(token);
}

/**
 * Finds @ references in a message, in order, without repeats. A quoted path such as @"my notes.txt"
 * can contain spaces. A plain reference stops at the next space and drops trailing punctuation.
 */
export function parseAtReferences(text: string): AtReference[] {
  if (!text || !text.includes('@')) return [];
  const masked = maskCode(text);
  const found: AtReference[] = [];
  const seen = new Set<string>();
  const pattern = /@(?:"([^"\n]+)"|'([^'\n]+)'|([^\s"'<>]+))/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(masked)) !== null) {
    if (!opensReference(match.index > 0 ? masked[match.index - 1] : '')) continue;
    const quoted = match[1] ?? match[2];
    const plain = match[3] ?? '';
    if (!quoted && /@/.test(match[0].slice(1))) continue;
    const path = quoted ?? plain.replace(TRAILING, '');
    const quotedOk = quoted !== undefined && !path.startsWith('@') && !path.includes('://');
    if (!quotedOk && !looksLikePath(path)) continue;
    const key = path.replace(/\\/g, '/').replace(/^\.\//, '');
    if (seen.has(key)) continue;
    seen.add(key);
    found.push({ raw: match[0], path, index: match.index });
  }
  return found;
}

/** The referenced paths in a message, in order, without repeats. */
export function referencedPaths(text: string): string[] {
  return parseAtReferences(text).map((ref) => ref.path);
}

function hasTraversal(path: string): boolean {
  return path.replace(/\\/g, '/').split('/').includes('..');
}

function isBinaryPath(path: string): boolean {
  const base = path.replace(/\\/g, '/').split('/').pop() ?? '';
  const dot = base.lastIndexOf('.');
  return dot > 0 && BINARY_EXT.has(base.slice(dot + 1).toLowerCase());
}

async function defaultResolve(path: string, conversationId?: string): Promise<string> {
  const { pathForChat } = require('../coding/workFolder') as typeof import('../coding/workFolder');
  const mapped = await pathForChat(path, conversationId);
  const { resolvePath } = require('../atlasTools/deviceTools') as typeof import('../atlasTools/deviceTools');
  return resolvePath(mapped);
}

const defaultFs = {
  exists: (path: string) => RNFS.exists(path),
  size: async (path: string) => Number((await RNFS.stat(path)).size),
  read: (path: string) => RNFS.readFile(path, 'utf8'),
};

function failureNote(ref: AtReference, note: string): string {
  return `- ${ref.path}: ${note}`;
}

interface RefEnv {
  resolve: (path: string, conversationId?: string) => Promise<string>;
  exists: (path: string) => Promise<boolean>;
  size: (path: string) => Promise<number>;
  read: (path: string) => Promise<string>;
  conversationId?: string;
}

interface ReadResult { status: RefStatus | null; note: string; content: string }

/** Refuses a reference before any file is touched: too many, an unsafe path, or a binary file. */
function refuse(ref: AtReference, index: number, maxFiles: number): ReadResult | null {
  if (index >= maxFiles) return { status: 'skipped', note: `Only ${maxFiles} files can be referenced in one message.`, content: '' };
  if (hasTraversal(ref.path) || hasControlCharacter(ref.path)) return { status: 'skipped', note: 'That path is not allowed.', content: '' };
  if (isBinaryPath(ref.path)) return { status: 'skipped', note: 'This type of file cannot be read as text.', content: '' };
  return null;
}

async function readRef(ref: AtReference, env: RefEnv): Promise<ReadResult> {
  try {
    const resolved = await env.resolve(ref.path, env.conversationId);
    if (!(await env.exists(resolved))) return { status: 'missing', note: 'File not found.', content: '' };
    if (await env.size(resolved) > MAX_AT_READ_BYTES) return { status: 'too-large', note: 'The file is larger than 400 KB.', content: '' };
    return { status: null, note: '', content: await env.read(resolved) };
  } catch (error) {
    return { status: 'unreadable', note: error instanceof Error ? error.message : 'The file could not be read.', content: '' };
  }
}

/**
 * Reads each referenced file and builds the context block. Files that are missing, binary, too
 * large or outside the workspace are listed in `refs` with the reason, and never throw.
 */
export async function expandAtReferences(text: string, opts: ExpandOptions = {}): Promise<AtReferencesResult> {
  const parsed = parseAtReferences(text);
  if (!parsed.length) return { text: '', refs: [], chars: 0 };
  const env: RefEnv = {
    resolve: opts.resolve ?? defaultResolve, exists: opts.exists ?? defaultFs.exists,
    size: opts.size ?? defaultFs.size, read: opts.read ?? defaultFs.read, conversationId: opts.conversationId,
  };
  const maxFiles = opts.maxFiles ?? MAX_AT_FILES;
  const perFile = opts.maxCharsPerFile ?? MAX_AT_CHARS_PER_FILE;
  const maxTotal = opts.maxTotalChars ?? MAX_AT_TOTAL_CHARS;
  const refs: ReferencedFile[] = [];
  const blocks: string[] = [];
  const failures: string[] = [];
  let total = 0;

  for (const [index, ref] of parsed.entries()) {
    const got = refuse(ref, index, maxFiles) ?? await readRef(ref, env);
    let status = got.status;
    let note = got.note;
    const room = maxTotal - total;
    if (!status && room <= 0) { status = 'skipped'; note = `The total @ reference text reached ${maxTotal} characters.`; }
    if (status) {
      refs.push({ path: ref.path, status, chars: 0, note });
      failures.push(failureNote(ref, note));
      continue;
    }
    const take = Math.min(perFile, room);
    const cut = got.content.length > take;
    const shown = cut ? got.content.slice(0, take) : got.content;
    total += shown.length;
    refs.push({ path: ref.path, status: 'loaded', chars: shown.length, ...(cut ? { note: `Cut to the first ${take} characters.` } : {}) });
    const label = cut ? ` (first ${take} characters)` : '';
    blocks.push(`### ${ref.path}${label}\n${shown}`);
  }

  const parts: string[] = [];
  if (blocks.length) parts.push(`Files the person referenced with @ (read them before answering):\n${blocks.join('\n\n')}`);
  if (failures.length) parts.push(`Files referenced with @ that could not be loaded:\n${failures.join('\n')}`);
  return { text: parts.join('\n\n'), refs, chars: total };
}
