/**
 * Pasted GitHub links: a link to a file, a folder or a repo is read with the token you saved, written to a scratch folder for the
 * length of the chat, and the text is given to the model with the message. Only repos on your allowed list are read. Scratch
 * folders are deleted when their chat is deleted, and the startup sweep removes any left behind.
 */
import RNFS from 'react-native-fs';
import { localUniqueId } from '../../utils/uniqueId';
import { loadGitHubToken } from './githubToken';
import { useGitHubRepos } from './githubRepos';
import { isAllowedRepo } from './githubPolicy';
import { listDirectory, readFile, type Conn, type DirEntry } from './githubApi';
import logger from '../../utils/logger';

export interface GitHubLink { owner: string; repo: string; ref?: string; path: string }

const LINK = /https?:\/\/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)(?:\/(?:tree|blob)\/([^\s/]+)(?:\/([^\s?#]*))?|\/?)(?=[\s?#)]|$)/g;

/** Every github.com link in the text: owner, repo, and for /tree/ or /blob/ links the branch and path. */
export function findGitHubLinks(text: string): GitHubLink[] {
  const out: GitHubLink[] = [];
  for (const m of text.matchAll(LINK)) {
    out.push({ owner: m[1], repo: m[2].replace(/\.git$/, ''), ref: m[3], path: (m[4] ?? '').replace(/\/+$/, '') });
  }
  return out;
}

export const PASTE_LIMITS = { maxFiles: 40, maxFileChars: 40_000, maxPromptChars: 120_000, maxDepth: 4 };
const TEXT_FILE = /\.(ts|tsx|js|jsx|mjs|cjs|json|md|txt|py|kt|java|swift|m|h|c|cc|cpp|hpp|rs|go|rb|php|sh|yml|yaml|toml|xml|html|css|scss|sql|gradle|kts|properties|env\.example)$/i;
const SKIP_DIRS = new Set(['node_modules', '.git', 'vendor', 'build', 'dist', 'Pods', '.gradle']);
const pasteDirFor = (id: string) => `${RNFS.CachesDirectoryPath}/${id}`;

/** A relative path a file can be written at inside its scratch folder: no empty parts, no "..". */
export function safeRelativePath(path: string): string | null {
  const parts = path.split('/').filter(Boolean);
  if (!parts.length || parts.some((p) => p === '..' || p === '.')) return null;
  return parts.join('/');
}

interface Collected { path: string; text: string }
interface Walk { conn: Conn; ref?: string; files: Collected[]; skipped: number }

/** Lists a folder and collects its text files, within the limits. Other files are counted, not read. */
async function collect(walk: Walk, entries: DirEntry[], depth: number): Promise<void> {
  for (const entry of entries) {
    if (walk.files.length >= PASTE_LIMITS.maxFiles) { walk.skipped += 1; continue; }
    if (entry.type === 'dir') {
      if (depth >= PASTE_LIMITS.maxDepth || SKIP_DIRS.has(entry.name)) { walk.skipped += 1; continue; }
      await collect(walk, await listDirectory(walk.conn, entry.path, walk.ref), depth + 1);
    } else if (!TEXT_FILE.test(entry.name)) {
      walk.skipped += 1;
    } else {
      const file = await readFile(walk.conn, entry.path, walk.ref);
      walk.files.push({ path: entry.path, text: file.text.slice(0, PASTE_LIMITS.maxFileChars) });
    }
  }
}

export interface PastedCode { id: string; files: Collected[]; skipped: number; problem?: string }

/** Reads a pasted link into a scratch folder. Returns what was written, or a problem the model is told about. */
export async function fetchPastedLink(link: GitHubLink, options: { persist?: boolean } = {}): Promise<PastedCode> {
  const full = `${link.owner}/${link.repo}`;
  const id = localUniqueId('gh-paste');
  const none = { id, files: [], skipped: 0 };
  if (!isAllowedRepo(useGitHubRepos.getState().repos, full)) return { ...none, problem: `${full} is not on your allowed repo list in GitHub settings, so Atlantis cannot read it.` };
  const token = await loadGitHubToken();
  if (!token) return { ...none, problem: 'No GitHub token is saved in Atlantis settings, so Atlantis cannot read the link.' };
  const conn: Conn = { token, owner: link.owner, repo: link.repo };
  try {
    const walk: Walk = { conn, ref: link.ref, files: [], skipped: 0 };
    if (link.path && TEXT_FILE.test(link.path)) {
      const file = await readFile(conn, link.path, link.ref);
      walk.files.push({ path: link.path, text: file.text.slice(0, PASTE_LIMITS.maxFileChars) });
    } else {
      await collect(walk, await listDirectory(conn, link.path, link.ref), 0);
    }
    const out = walk;
    if (options.persist !== false) {
      const dir = pasteDirFor(id);
      await RNFS.mkdir(dir);
      for (const f of out.files) {
        const rel = safeRelativePath(f.path);
        if (!rel) continue;
        const target = `${dir}/${rel}`;
        await RNFS.mkdir(target.slice(0, target.lastIndexOf('/')));
        await RNFS.writeFile(target, f.text, 'utf8');
      }
    }
    return { id, files: out.files, skipped: out.skipped };
  } catch (error) {
    logger.warn('[GitHubPaste] could not read link:', error instanceof Error ? error.message : String(error));
    return { ...none, problem: error instanceof Error ? error.message : 'GitHub could not be reached.' };
  }
}

/** The text given to the model: each file with its path, within the prompt limit. */
export function codeForPrompt(code: PastedCode, label: string): string {
  if (code.problem) return `\n\n[GitHub link ${label}: ${code.problem}]`;
  let used = 0;
  const parts: string[] = [];
  for (const f of code.files) {
    const block = `--- ${f.path} ---\n${f.text}\n`;
    if (used + block.length > PASTE_LIMITS.maxPromptChars) break;
    used += block.length;
    parts.push(block);
  }
  const note = code.skipped ? ` (${code.skipped} other files were left out)` : '';
  return `\n\n[Code from GitHub, ${label}${note}]\n${parts.join('\n')}`;
}

/** Deletes a scratch folder. Missing folders are fine. */
export async function deletePastedCode(id: string): Promise<void> {
  await RNFS.unlink(pasteDirFor(id)).catch(() => undefined);
}
