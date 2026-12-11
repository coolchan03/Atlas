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

export async function readRepoFiles(root: string): Promise<RepoFile[]> {
  const found: string[] = [];
  await collect(root, 0, found);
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

async function collect(dir: string, depth: number, found: string[]): Promise<void> {
  if (depth > MAX_DEPTH || found.length >= MAX_FILES) return;
  const items = await RNFS.readDir(dir).catch(() => []);
  for (const item of items) {
    if (item.isDirectory()) {
      if (!SKIP_FOLDERS.has(item.name)) await collect(item.path, depth + 1, found);
    } else if (CODE_FILE.test(item.name)) {
      found.push(item.path);
    }
  }
}

function relative(root: string, path: string): string {
  return path.startsWith(`${root}/`) ? path.slice(root.length + 1) : path;
}
