/**
 * Reads the code files of a project folder for the repo map. Skips dependency and build folders, and reads at most a bounded
 * amount of each file, so a large project cannot slow the coding task down.
 */
import RNFS from 'react-native-fs';
import type { RepoFile } from './repoMap';

const SKIP_FOLDERS = new Set(['node_modules', '.git', 'build', 'dist', 'Pods', '.gradle', 'coverage']);
const CODE_FILE = /\.(ts|tsx|js|jsx|py|kt|java|swift|go|rs|rb|cs)$/i;
const MAX_FILES = 200;
const MAX_DEPTH = 6;
const MAX_BYTES_PER_FILE = 40_000;

/** Text files worth searching besides code: pages, styles, settings and notes. */
export const TEXT_FILE = /\.(ts|tsx|js|jsx|mjs|cjs|py|kt|kts|java|swift|go|rs|rb|cs|c|cc|cpp|h|php|html?|css|scss|json|ya?ml|toml|md|txt|sh|ps1|sql|xml|gradle|ini|env\.example)$/i;

export async function readRepoFiles(root: string, pattern: RegExp = CODE_FILE): Promise<RepoFile[]> {
  const found: string[] = [];
  await collect(root, 0, { found, pattern });
  const files: RepoFile[] = [];
  for (const path of found.slice(0, MAX_FILES)) {
    try {
      const text = await RNFS.readFile(path, 'utf8');
      files.push({ path: relative(root, path), text: text.slice(0, MAX_BYTES_PER_FILE) });
    } catch {
      // A file that cannot be read is left out of the map; the rest still count.
    }
  }
  return files;
}

/** What a walk gathers into: the paths found so far, and which file names count. */
interface Walk { found: string[]; pattern: RegExp }

async function collect(dir: string, depth: number, walk: Walk): Promise<void> {
  const { found, pattern } = walk;
  if (depth > MAX_DEPTH || found.length >= MAX_FILES) return;
  const items = await RNFS.readDir(dir).catch(() => []);
  for (const item of items) {
    if (item.isDirectory()) {
      if (!SKIP_FOLDERS.has(item.name)) await collect(item.path, depth + 1, walk);
    } else if (pattern.test(item.name)) {
      found.push(item.path);
    }
  }
}

function relative(root: string, path: string): string {
  return path.startsWith(`${root}/`) ? path.slice(root.length + 1) : path;
}
