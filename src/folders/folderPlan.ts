/**
 * Tidy-up plans for a folder. Pure: given the files at the top of a folder, it proposes moves into folders by kind
 * (Documents, Pictures and so on) and puts likely duplicates (same name stem and size) into "Possible duplicates".
 * Nothing is ever deleted. An AI plan can group documents by topic from their names only, so any model can do it.
 */
export interface FolderEntry { name: string; size: number; isDir: boolean }
export interface Move { from: string; to: string; reason: string }

export const KINDS: Array<{ folder: string; ext: RegExp }> = [
  { folder: 'Documents', ext: /\.(pdf|docx?|odt|rtf|txt|md|pages|epub)$/i },
  { folder: 'Spreadsheets', ext: /\.(xlsx?|ods|csv|tsv|numbers)$/i },
  { folder: 'Presentations', ext: /\.(pptx?|odp|key)$/i },
  { folder: 'Pictures', ext: /\.(jpe?g|png|gif|webp|heic|bmp|tiff?|svg|raw|cr2|nef)$/i },
  { folder: 'Videos', ext: /\.(mp4|mov|mkv|avi|webm|m4v|wmv)$/i },
  { folder: 'Audio', ext: /\.(mp3|m4a|wav|flac|ogg|aac|opus)$/i },
  { folder: 'Archives', ext: /\.(zip|rar|7z|tar|gz|tgz|bz2|xz)$/i },
  { folder: 'Installers', ext: /\.(exe|msi|apk|dmg|pkg|appimage|deb|rpm)$/i },
  { folder: 'Code', ext: /\.(js|ts|tsx|jsx|py|java|kt|c|cpp|h|cs|go|rs|rb|php|html|css|json|ya?ml|sh|ps1|sql|ipynb)$/i },
];
export const DUPLICATES = 'Possible duplicates';

export const kindOf = (name: string): string | null => KINDS.find((k) => k.ext.test(name))?.folder ?? null;

/** "Report (1).pdf", "Report copy.pdf" and "Report - Copy.pdf" share the stem "report.pdf". */
export function stem(name: string): string {
  const dot = name.lastIndexOf('.');
  const base = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot).toLowerCase() : '';
  return `${base.replace(/\s*(\(\d+\)|-?\s*copy(\s*\d+)?|_\d)$/i, '').trim().toLowerCase()}${ext}`;
}

/** What is in the folder, in one line per kind, biggest kinds first. */
export function folderSummary(entries: FolderEntry[]): string[] {
  const files = entries.filter((e) => !e.isDir);
  const counts = new Map<string, { n: number; bytes: number }>();
  for (const f of files) {
    const k = kindOf(f.name) ?? 'Other files';
    const c = counts.get(k) ?? { n: 0, bytes: 0 };
    counts.set(k, { n: c.n + 1, bytes: c.bytes + f.size });
  }
  const mb = (b: number) => (b >= 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1e3))} KB`);
  const lines = [...counts.entries()].sort((a, b) => b[1].bytes - a[1].bytes).map(([k, c]) => `${k}: ${c.n} (${mb(c.bytes)})`);
  const dirs = entries.filter((e) => e.isDir).length;
  return [`${files.length} files and ${dirs} folders at the top level.`, ...lines];
}

/** Moves files at the top of the folder into folders by kind; repeats of the same file go to Possible duplicates. */
export function planTidy(entries: FolderEntry[]): Move[] {
  const files = entries.filter((e) => !e.isDir).sort((a, b) => a.name.length - b.name.length || a.name.localeCompare(b.name));
  const seen = new Map<string, string>();
  const moves: Move[] = [];
  for (const f of files) {
    const key = `${stem(f.name)}|${f.size}`;
    const first = seen.get(key);
    if (first) { moves.push({ from: f.name, to: `${DUPLICATES}/${f.name}`, reason: `same size and name as ${first}` }); continue; }
    seen.set(key, f.name);
    const kind = kindOf(f.name);
    if (kind) moves.push({ from: f.name, to: `${kind}/${f.name}`, reason: kind.toLowerCase() });
  }
  return moves;
}

export function topicPrompt(names: string[]): string {
  return [
    'Group these file names into 3 to 8 folders by topic (for example a client, a year, a project or a subject).',
    'Use short folder names of one to three words. Put every name in exactly one folder. Use only the names given.',
    'Reply with only JSON: {"folders":{"Folder name":["file name", "..."]}}',
    '',
    ...names.slice(0, 200),
  ].join('\n');
}

/** Reads the model's grouping into moves. Unknown names, unsafe folder names and empty groups are dropped. */
export function parseTopicPlan(reply: string, names: string[]): Move[] {
  const start = reply.indexOf('{');
  const end = reply.lastIndexOf('}');
  if (start < 0 || end <= start) return [];
  let parsed: { folders?: Record<string, unknown> };
  try { parsed = JSON.parse(reply.slice(start, end + 1)); } catch { return []; }
  const known = new Set(names);
  const used = new Set<string>();
  const moves: Move[] = [];
  for (const [folder, list] of Object.entries(parsed.folders ?? {})) {
    const safe = folder.replace(/[\\/:*?"<>|]/g, ' ').replace(/^[\s.]+/, '').replace(/\s+/g, ' ').trim().slice(0, 40);
    if (!safe || !Array.isArray(list)) continue;
    for (const n of list) {
      if (typeof n !== 'string' || !known.has(n) || used.has(n)) continue;
      used.add(n);
      moves.push({ from: n, to: `${safe}/${n}`, reason: `topic: ${safe}` });
    }
  }
  return moves;
}
