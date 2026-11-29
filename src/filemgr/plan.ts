/**
 * Tidying a folder in two steps: first a PLAN (what would move where, and which files look like copies of each other), then, only after the
 * person says yes, the moves. Planning is pure and touches nothing (a file already sitting where a move would land is left alone when the plan is applied). Files are only moved inside the one folder, never overwritten, never
 * deleted, and every move is written down so the whole tidy can be undone.
 */
export interface Entry { name: string; size: number; mtime: number; isDirectory: boolean }
export interface Move { from: string; to: string }
export interface Plan { folder: string; mode: 'type' | 'month'; moves: Move[]; duplicates: string[][]; skipped: string[] }

const CATEGORIES: Array<[string, RegExp]> = [
  ['Documents', /\.(pdf|docx?|txt|md|rtf|odt|epub)$/i], ['Spreadsheets', /\.(xlsx?|csv|ods|tsv)$/i], ['Presentations', /\.(pptx?|key|odp)$/i],
  ['Images', /\.(jpe?g|png|gif|webp|heic|bmp|svg|tiff?)$/i], ['Audio', /\.(mp3|wav|m4a|ogg|flac|aac|opus)$/i], ['Video', /\.(mp4|mov|mkv|webm|avi|m4v)$/i],
  ['Archives', /\.(zip|rar|7z|tar|gz|bz2)$/i], ['Code and data', /\.(json|xml|ya?ml|js|ts|py|java|kt|swift|html|css|sql|log)$/i],
];
export const categoryOf = (name: string): string => CATEGORIES.find(([, re]) => re.test(name))?.[0] ?? 'Other';

const month = (t: number): string => new Date(t).toISOString().slice(0, 7);

/** A name that is not taken yet: "report.pdf" becomes "report (2).pdf" when needed. */
function freeName(name: string, taken: Set<string>): string {
  if (!taken.has(name.toLowerCase())) return name;
  const dot = name.lastIndexOf('.');
  const [stem, ext] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ''];
  for (let i = 2; i < 1000; i++) { const c = `${stem} (${i})${ext}`; if (!taken.has(c.toLowerCase())) return c; }
  return `${stem} (${Date.now()})${ext}`;
}

/** Plans moves for the files directly in a folder (sub-folders and hidden files are left alone). */
export function planOrganize(folder: string, entries: Entry[], mode: 'type' | 'month'): Plan {
  const taken = new Map<string, Set<string>>();
  const claim = (dir: string, name: string): string => {
    const set = taken.get(dir) ?? new Set<string>();
    taken.set(dir, set);
    const free = freeName(name, set);
    set.add(free.toLowerCase());
    return free;
  };
  const moves: Move[] = [];
  const skipped: string[] = [];
  for (const e of entries.filter((x) => !x.isDirectory)) {
    if (e.name.startsWith('.')) { skipped.push(e.name); continue; }
    const dir = mode === 'month' ? month(e.mtime) : categoryOf(e.name);
    moves.push({ from: e.name, to: `${dir}/${claim(dir, e.name)}` });
  }
  return { folder, mode, moves, duplicates: [], skipped };
}

/** Groups of files that are probably the same: equal size and the same name apart from "(2)", "copy" or a number at the end. */
export function likelyCopies(entries: Entry[]): string[][] {
  const stem = (n: string): string => n.toLowerCase().replace(/\.[a-z0-9]+$/, '').replace(/\s*\(\d+\)$|[ _-]copy( \d+)?$|[ _-]\d+$/g, '').trim();
  const groups = new Map<string, string[]>();
  for (const e of entries.filter((x) => !x.isDirectory && x.size > 0)) {
    const key = `${e.size}|${stem(e.name)}|${(e.name.split('.').pop() ?? '').toLowerCase()}`;
    groups.set(key, [...(groups.get(key) ?? []), e.name]);
  }
  return [...groups.values()].filter((g) => g.length > 1).map((g) => g.sort((a, b) => a.localeCompare(b)));
}

/** The moves that put everything back. */
export const undoMoves = (moves: Move[]): Move[] => moves.map((m) => ({ from: m.to, to: m.from })).reverse();
