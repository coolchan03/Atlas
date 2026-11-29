'use strict';
// A file organizer for the PC. It works in two steps so the person agrees to exactly what will happen: PLAN (reads a folder, decides where each
// file would go, changes nothing, keeps the plan inside this process) and APPLY (moves the files of a plan the person has just been shown).
// Nothing is ever deleted or overwritten: a name that is taken gets "(2)". Every apply is written to a journal so it can be undone.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const CATEGORIES = {
  Images: 'jpg jpeg png gif bmp webp heic heif tif tiff svg raw cr2 nef',
  Videos: 'mp4 mkv mov avi wmv webm m4v flv',
  Audio: 'mp3 wav flac m4a aac ogg wma opus',
  Documents: 'pdf doc docx txt rtf odt md epub pages',
  Spreadsheets: 'xls xlsx csv ods numbers',
  Presentations: 'ppt pptx odp key',
  Archives: 'zip rar 7z tar gz bz2 xz iso',
  Installers: 'exe msi msix dmg apk appx',
  Code: 'js ts tsx jsx py java c cpp h cs go rs rb php html css json xml yml yaml sh ps1 bat sql ipynb',
};
const BY_EXT = new Map(Object.entries(CATEGORIES).flatMap(([name, list]) => list.split(' ').map((e) => [e, name])));
const IGNORE_FILE = /^(desktop\.ini|thumbs\.db|\.ds_store)$|^[.~]/i;
const FORBIDDEN = /(^|[\\/])(windows|program files|program files \(x86\)|programdata|system32|\$recycle\.bin|system volume information|appdata|node_modules|\.git)([\\/]|$)/i;
const RECENT_MS = 2 * 60 * 1000; // a file changed in the last two minutes may still be in use
const MAX_FILES = 20000;
const MAX_MOVES = 5000;

const categoryOf = (name) => BY_EXT.get(path.extname(name).slice(1).toLowerCase()) ?? 'Other';

/** Why this folder may not be organized, or null. Drive roots, Windows and program folders are never touched. */
function refuseRoot(root) {
  const r = path.resolve(root);
  const parts = r.split(/[\\/]+/).filter(Boolean);
  if (parts.length < 2 || path.parse(r).root === r) return 'Choose a folder, not a whole drive.';
  if (FORBIDDEN.test(r)) return 'Windows, program and system folders are not organized.';
  return null;
}

/** The files in a folder (and below it when `deep`), skipping system folders and junk. */
function listFiles(root, { deep = false, maxFiles = MAX_FILES } = {}) {
  const out = [];
  let truncated = false;
  const walk = (dir, depth) => {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      if (out.length >= maxFiles) { truncated = true; return; }
      const full = path.join(dir, e.name);
      if (e.isDirectory()) { if (deep && depth < 6 && !FORBIDDEN.test(full) && !e.name.startsWith('.')) walk(full, depth + 1); continue; }
      if (!e.isFile() || IGNORE_FILE.test(e.name)) continue;
      try { const st = fs.statSync(full); out.push({ path: full, name: e.name, size: st.size, mtimeMs: st.mtimeMs }); } catch { /* in use or gone */ }
    }
  };
  walk(path.resolve(root), 0);
  return { files: out, truncated };
}

const mb = (n) => `${(n / 1048576).toFixed(n >= 1e8 ? 0 : 1)} MB`;

/** A summary of a folder: counts and sizes by kind, the biggest files, the oldest, and how much sits in each subfolder. */
function scan(root, { deep = true } = {}) {
  const { files, truncated } = listFiles(root, { deep });
  const kinds = {};
  for (const f of files) { const k = categoryOf(f.name); kinds[k] = kinds[k] ?? { count: 0, bytes: 0 }; kinds[k].count++; kinds[k].bytes += f.size; }
  const base = path.resolve(root);
  const folders = {};
  for (const f of files) { const rel = path.relative(base, path.dirname(f.path)).split(path.sep)[0] || '(top level)'; folders[rel] = (folders[rel] ?? 0) + f.size; }
  return {
    root: base, files: files.length, totalSize: mb(files.reduce((s, f) => s + f.size, 0)), truncated,
    byKind: Object.entries(kinds).sort((a, b) => b[1].bytes - a[1].bytes).map(([kind, v]) => ({ kind, count: v.count, size: mb(v.bytes) })),
    largest: [...files].sort((a, b) => b.size - a.size).slice(0, 10).map((f) => ({ path: f.path, size: mb(f.size) })),
    oldest: [...files].sort((a, b) => a.mtimeMs - b.mtimeMs).slice(0, 5).map((f) => ({ path: f.path, modified: new Date(f.mtimeMs).toISOString().slice(0, 10) })),
    biggestFolders: Object.entries(folders).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([name, bytes]) => ({ folder: name, size: mb(bytes) })),
  };
}

/** Files matching a name part, extensions, a size range or an age. */
function find(root, q = {}) {
  const { files, truncated } = listFiles(root, { deep: true });
  const now = Date.now();
  const exts = (q.extensions ?? []).map((e) => String(e).replace(/^\./, '').toLowerCase());
  const hits = files.filter((f) => (!q.name || f.name.toLowerCase().includes(String(q.name).toLowerCase())) && (!exts.length || exts.includes(path.extname(f.name).slice(1).toLowerCase()))
    && (q.minMB === undefined || f.size >= q.minMB * 1048576) && (q.olderThanDays === undefined || now - f.mtimeMs >= q.olderThanDays * 864e5) && (q.newerThanDays === undefined || now - f.mtimeMs <= q.newerThanDays * 864e5));
  return { found: hits.length, truncated, files: hits.slice(0, 100).map((f) => ({ path: f.path, size: mb(f.size), modified: new Date(f.mtimeMs).toISOString().slice(0, 10) })) };
}

const sha256 = (file) => { const h = crypto.createHash('sha256'); const fd = fs.openSync(file, 'r'); const buf = Buffer.alloc(1 << 20); try { for (let n = fs.readSync(fd, buf, 0, buf.length, null); n > 0; n = fs.readSync(fd, buf, 0, buf.length, null)) h.update(buf.subarray(0, n)); } finally { fs.closeSync(fd); } return h.digest('hex'); };

/** Groups of files with identical content (same size first, then the same SHA-256). */
function duplicates(root) {
  const { files, truncated } = listFiles(root, { deep: true });
  const bySize = new Map();
  for (const f of files.filter((x) => x.size > 0)) bySize.set(f.size, [...(bySize.get(f.size) ?? []), f]);
  const groups = [];
  let hashed = 0;
  for (const same of [...bySize.values()].filter((g) => g.length > 1)) {
    const byHash = new Map();
    for (const f of same) { if (hashed++ > 5000) break; try { const h = sha256(f.path); byHash.set(h, [...(byHash.get(h) ?? []), f]); } catch { /* in use */ } }
    for (const g of byHash.values()) if (g.length > 1) groups.push(g.sort((a, b) => a.mtimeMs - b.mtimeMs));
  }
  return { groups, truncated };
}

const monthOf = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };

const RENAMERS = {
  lowercase: (name) => name.toLowerCase(),
  dashes: (name) => name.replace(/[\s_]+/g, '-').replace(/-{2,}/g, '-'),
  'date-prefix': (name, f) => (/^\d{4}-\d{2}-\d{2}/.test(name) ? name : `${new Date(f.mtimeMs).toISOString().slice(0, 10)} ${name}`),
};

/** New names for the files in a folder (never a different folder). `by`: lowercase, dashes, date-prefix or number (001, 002... in the order they were last changed). */
function planRenames(root, { by, deep = false, now = Date.now() } = {}) {
  const base = path.resolve(root);
  const bad = refuseRoot(base);
  if (bad) return { error: bad };
  if (by !== 'number' && !RENAMERS[by]) return { error: 'by must be lowercase, dashes, date-prefix or number.' };
  const { files } = listFiles(base, { deep });
  const moves = [];
  const taken = new Set(files.map((f) => f.path.toLowerCase()));
  const ordered = by === 'number' ? [...files].sort((a, b) => a.mtimeMs - b.mtimeMs) : files;
  const width = Math.max(3, String(ordered.length).length);
  ordered.forEach((f, i) => {
    if (now - f.mtimeMs < RECENT_MS) return;
    const { name, ext } = path.parse(f.name);
    const newName = by === 'number' ? `${String(i + 1).padStart(width, '0')}-${name.replace(/^\d{3,}-/, '')}${ext}` : RENAMERS[by](f.name, f);
    const dir = path.dirname(f.path);
    let target = path.join(dir, newName);
    if (target === f.path) return;
    const parsed = path.parse(target);
    for (let n = 2; taken.has(target.toLowerCase()) && target.toLowerCase() !== f.path.toLowerCase(); n++) target = path.join(dir, `${parsed.name} (${n})${parsed.ext}`);
    taken.add(target.toLowerCase());
    moves.push({ from: f.path, to: target });
  });
  if (moves.length > MAX_MOVES) return { error: `That would rename ${moves.length} files; the limit for one plan is ${MAX_MOVES}.` };
  return { root: base, by, moves, rename: true };
}

/** Where each file would go. Never reads or changes anything. `by`: type, date, type-date or duplicates. Only files directly in the folder, unless `deep`. */
function planMoves(root, { by = 'type', deep = false, now = Date.now() } = {}) {
  const base = path.resolve(root);
  const bad = refuseRoot(base);
  if (bad) return { error: bad };
  const moves = [];
  const taken = new Set();
  const place = (file, folder) => {
    const dir = path.join(base, folder);
    if (path.dirname(file.path) === dir) return;
    let target = path.join(dir, file.name);
    const { name, ext } = path.parse(file.name);
    for (let i = 2; taken.has(target.toLowerCase()) || fs.existsSync(target); i++) target = path.join(dir, `${name} (${i})${ext}`);
    taken.add(target.toLowerCase());
    moves.push({ from: file.path, to: target });
  };
  if (by === 'duplicates') {
    const { groups } = duplicates(base);
    for (const g of groups) for (const extra of g.slice(1)) place(extra, '_Duplicates');
  } else {
    const { files } = listFiles(base, { deep });
    for (const f of files) {
      if (now - f.mtimeMs < RECENT_MS) continue;
      const kind = categoryOf(f.name);
      place(f, by === 'date' ? monthOf(f.mtimeMs) : by === 'type-date' ? path.join(kind, monthOf(f.mtimeMs)) : kind);
    }
  }
  if (moves.length > MAX_MOVES) return { error: `That would move ${moves.length} files; the limit for one plan is ${MAX_MOVES}. Organize a smaller folder.` };
  return { root: base, by, moves };
}

/** Short text of a plan for the question the person answers: counts per destination folder and the first moves, in full. */
function summarizePlan(plan, examples = 25) {
  const per = new Map();
  for (const m of plan.moves) { const d = path.relative(plan.root, path.dirname(m.to)); per.set(d, (per.get(d) ?? 0) + 1); }
  if (plan.rename) return [`Rename ${plan.moves.length} file${plan.moves.length === 1 ? '' : 's'} inside ${plan.root} (${plan.by}). Nothing is deleted or overwritten, and it can be undone.`, 'First renames:', ...plan.moves.slice(0, examples).map((m) => `  ${path.relative(plan.root, m.from)} -> ${path.relative(plan.root, m.to)}`), ...(plan.moves.length > examples ? [`  ... and ${plan.moves.length - examples} more`] : [])].join('\n');
  const lines = [`Move ${plan.moves.length} file${plan.moves.length === 1 ? '' : 's'} inside ${plan.root} into sub-folders. Nothing is deleted or overwritten, and it can be undone.`, ...[...per].map(([d, n]) => `  ${d}: ${n}`), 'First moves:', ...plan.moves.slice(0, examples).map((m) => `  ${path.relative(plan.root, m.from)} -> ${path.relative(plan.root, m.to)}`)];
  if (plan.moves.length > examples) lines.push(`  ... and ${plan.moves.length - examples} more`);
  return lines.join('\n');
}

/** Holds plans and the undo journal. `dir` is where the journal file lives. */
function createOrganizer({ dir, now = Date.now, random = () => crypto.randomBytes(6).toString('hex') }) {
  const plans = new Map();
  const journalFile = path.join(dir, 'organize-journal.json');
  const readJournal = () => { try { return JSON.parse(fs.readFileSync(journalFile, 'utf8')); } catch { return []; } };
  const writeJournal = (j) => { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(journalFile, JSON.stringify(j.slice(-20))); };
  const fresh = () => { for (const [id, p] of plans) if (now() - p.at > 30 * 60_000) plans.delete(id); };

  return {
    plan(root, opts) {
      fresh();
      const p = String(opts?.by ?? '').startsWith('rename-') ? planRenames(root, { ...opts, by: opts.by.slice(7), now: now() }) : planMoves(root, { ...opts, now: now() });
      if (p.error) return p;
      if (!p.moves.length) return { planId: null, moves: 0, note: 'Nothing needs to move: the files are already where this plan would put them.' };
      const id = random();
      plans.set(id, { ...p, at: now() });
      if (plans.size > 5) plans.delete(plans.keys().next().value);
      return { planId: id, moves: p.moves.length, by: p.by, preview: summarizePlan(p, 15) };
    },
    summary(id) { fresh(); const p = plans.get(String(id)); return p ? summarizePlan(p) : null; },
    apply(id) {
      fresh();
      const p = plans.get(String(id));
      if (!p) throw new Error('That plan has expired or does not exist. Make a new plan first.');
      plans.delete(String(id));
      const done = [];
      const skipped = [];
      for (const m of p.moves) {
        try {
          if (!fs.existsSync(m.from)) { skipped.push(`${path.basename(m.from)} is gone`); continue; }
          let to = m.to;
          // A rename that only changes capitals (A.TXT -> a.txt) names the same file on a case-insensitive disk: that is not a clash.
          const sameFile = m.to.toLowerCase() === m.from.toLowerCase();
          if (!sameFile && fs.existsSync(to)) { const { dir: d, name, ext } = path.parse(to); for (let i = 2; fs.existsSync(to); i++) to = path.join(d, `${name} (${i})${ext}`); }
          fs.mkdirSync(path.dirname(to), { recursive: true });
          fs.renameSync(m.from, to);
          done.push({ from: m.from, to });
        } catch (e) { skipped.push(`${path.basename(m.from)}: ${String(e.message || e).slice(0, 80)}`); }
      }
      if (done.length) writeJournal([...readJournal(), { at: new Date(now()).toISOString(), root: p.root, moves: done }]);
      return { moved: done.length, skipped: skipped.slice(0, 10), skippedCount: skipped.length, undo: 'Use files.undo to put them back.' };
    },
    undo() {
      const journal = readJournal();
      const last = journal.pop();
      if (!last) throw new Error('There is nothing to undo.');
      let back = 0;
      const stuck = [];
      for (const m of [...last.moves].reverse()) {
        try {
          if (!fs.existsSync(m.to)) { stuck.push(`${path.basename(m.to)} is no longer there`); continue; }
          if (m.from.toLowerCase() !== m.to.toLowerCase() && fs.existsSync(m.from)) { stuck.push(`${path.basename(m.from)}: the original spot is taken`); continue; }
          fs.mkdirSync(path.dirname(m.from), { recursive: true });
          fs.renameSync(m.to, m.from);
          back++;
        } catch (e) { stuck.push(`${path.basename(m.to)}: ${String(e.message || e).slice(0, 80)}`); }
      }
      // Empty folders the organizer made are removed (rmdir only works on empty ones).
      for (const d of new Set(last.moves.map((m) => path.dirname(m.to)))) { try { fs.rmdirSync(d); } catch { /* not empty */ } try { fs.rmdirSync(path.dirname(d)); } catch { /* not empty or the root */ } }
      writeJournal(journal);
      return { restored: back, couldNotRestore: stuck.slice(0, 10), couldNotRestoreCount: stuck.length, folder: last.root };
    },
  };
}

module.exports = { planRenames, createOrganizer, scan, find, duplicates, planMoves, summarizePlan, refuseRoot, categoryOf, listFiles };
