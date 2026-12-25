'use strict';
// Real-disk file system behind the renderer's virtual paths. "/atlas/files/x" lives under
// <userData>/data/atlas/files/x. Paths a person picked in a dialog ("/C:/Users/me/doc.pdf") are real
// absolute paths and are only reachable once a dialog (or the app itself) has allowed them.
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const connectedProjects = require('./connectedProjects.cjs');
const allowed = new Map();

let root = '';
const writers = new Map();
let writerSeq = 1;

function init(dataRoot) {
  fs.mkdirSync(dataRoot, { recursive: true });
  root = fs.realpathSync(dataRoot);
}
const norm = (p) => {
  const parts = [];
  for (const seg of String(p).replace(/^file:\/\//, '').replace(/\\/g, '/').split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') parts.pop();
    else parts.push(seg);
  }
  return '/' + parts.join('/');
};
const DRIVE = /^\/([A-Za-z]):(\/.*)?$/;
function real(virtual) {
  const p = norm(virtual);
  const m = DRIVE.exec(p);
  if (m) {
    const abs = path.win32.normalize(`${m[1]}:${m[2] || '\\'}`);
    if (!isAllowed(abs)) throw Object.assign(new Error(`Access to ${abs} has not been granted`), { code: 'EACCES' });
    const realAbs = canonicalPath(abs);
    connectedProjects.assertFileAccess(realAbs, { tool: 'file' });
    return realAbs;
  }
  // POSIX absolute paths from a dialog (macOS / Linux dev runs) are treated the same way when they name a real file.
  // Other absolute paths are virtual paths under the data folder (for example "/escape/x" is tested for symlink escapes).
  if (path.isAbsolute(virtual) && !p.startsWith('/atlas')) {
    const onDisk = canonicalPath(p);
    if (fs.existsSync(onDisk)) {
      if (isWithin(root, onDisk) || allowedHas(p)) { connectedProjects.assertFileAccess(onDisk, { tool: 'file' }); return onDisk; }
      throw Object.assign(new Error(`Access to ${p} has not been granted`), { code: 'EACCES' });
    }
    const target = path.join(root, ...p.split('/').filter(Boolean));
    const canonical = canonicalPath(target);
    if (!isWithin(root, canonical)) throw Object.assign(new Error('The requested path leaves Atlas data.'), { code: 'EACCES' });
    return canonical;
  }
  const target = path.join(root, ...p.split('/').filter(Boolean));
  const canonical = canonicalPath(target);
  if (!isWithin(root, canonical)) throw Object.assign(new Error('The requested path leaves Atlas data.'), { code: 'EACCES' });
  return canonical;
}
/** Resolve existing symlinks, including parents of files that will be created later. */
function canonicalPath(input) {
  let probe = path.resolve(input);
  const rest = [];
  while (true) {
    try {
      fs.lstatSync(probe);
      return path.resolve(fs.realpathSync(probe), ...rest.reverse());
    } catch (error) {
      if (error && error.code !== 'ENOENT' && error.code !== 'ENOTDIR') throw error;
      const parent = path.dirname(probe);
      if (parent === probe) throw error;
      rest.push(path.basename(probe));
      probe = parent;
    }
  }
}
const samePath = (a, b) => process.platform === 'win32'
  ? path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase()
  : path.resolve(a) === path.resolve(b);
function isWithin(rootPath, targetPath) {
  const from = process.platform === 'win32' ? path.resolve(rootPath).toLowerCase() : path.resolve(rootPath);
  const to = process.platform === 'win32' ? path.resolve(targetPath).toLowerCase() : path.resolve(targetPath);
  if (from === to) return true;
  const rel = path.relative(from, to);
  return !!rel && rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel);
}
const allowedHas = (p) => isAllowed(p);
const isAllowed = (abs) => {
  const target = canonicalPath(abs);
  return [...allowed].some(([grant, directory]) => samePath(grant, target) || (directory && isWithin(grant, target)));
};
function allow(absPath) {
  const canonical = canonicalPath(absPath);
  allowed.set(canonical, fs.statSync(canonical).isDirectory());
}
/** Allows one folder and everything under it, but not the folder around it. */
function allowFolder(dir) {
  let canonical;
  try { canonical = canonicalPath(String(dir)); } catch { throw new Error('That folder was not found.'); }
  if (!fs.existsSync(canonical) || !fs.statSync(canonical).isDirectory()) throw new Error('That folder was not found.');
  allowed.set(canonical, true);
  return canonical;
}
/** Virtual path for a real path (what the renderer should use). */
function virtualFor(absPath) {
  const rel = path.relative(root, absPath);
  if (rel && !rel.startsWith('..') && !path.isAbsolute(rel)) return '/' + rel.split(path.sep).join('/');
  return '/' + absPath.replace(/\\/g, '/').replace(/^\//, '');
}

const toStat = (virtual, name, st) => ({
  path: norm(virtual), name, size: st.isFile() ? st.size : 0, isFile: st.isFile(), isDirectory: st.isDirectory(),
  mtime: Math.round(st.mtimeMs), ctime: Math.round(st.ctimeMs),
});
const enoent = (p, e) => Object.assign(new Error(`ENOENT: no such file or directory, open '${p}'`), { code: 'ENOENT', cause: e });

async function wrap(p, fn) {
  try { return await fn(); } catch (e) { if (e && e.code === 'ENOENT') throw enoent(p, e); throw e; }
}

const ops = {
  read: (p) => wrap(p, async () => new Uint8Array(await fsp.readFile(real(p)))),
  readRange: (p, pos, len) => wrap(p, async () => {
    const fh = await fsp.open(real(p), 'r');
    try {
      const buf = Buffer.alloc(len);
      const { bytesRead } = await fh.read(buf, 0, len, pos);
      return new Uint8Array(buf.subarray(0, bytesRead));
    } finally { await fh.close(); }
  }),
  write: async (p, data) => { const r = real(p); await fsp.mkdir(path.dirname(r), { recursive: true }); await fsp.writeFile(r, typeof data === 'string' ? data : Buffer.from(data)); },
  append: async (p, data) => { const r = real(p); await fsp.mkdir(path.dirname(r), { recursive: true }); await fsp.appendFile(r, typeof data === 'string' ? data : Buffer.from(data)); },
  stat: (p) => wrap(p, async () => toStat(p, path.basename(real(p)), await fsp.stat(real(p)))),
  exists: async (p) => { try { await fsp.access(real(p)); return true; } catch { return false; } },
  mkdir: async (p) => { await fsp.mkdir(real(p), { recursive: true }); },
  readdir: (p) => wrap(p, async () => {
    const r = real(p);
    const out = [];
    for (const e of await fsp.readdir(r, { withFileTypes: true })) {
      try { out.push(toStat(norm(p) + (norm(p) === '/' ? '' : '/') + e.name, e.name, await fsp.stat(path.join(r, e.name)))); } catch { /* vanished */ }
    }
    return out;
  }),
  unlink: async (p) => { await fsp.rm(real(p), { recursive: true, force: true }); },
  move: async (a, b) => {
    const from = real(a), to = real(b);
    await fsp.mkdir(path.dirname(to), { recursive: true });
    try { await fsp.rename(from, to); } catch (e) {
      if (e.code === 'EXDEV') { await fsp.cp(from, to, { recursive: true }); await fsp.rm(from, { recursive: true, force: true }); } else throw e;
    }
  },
  copy: async (a, b) => { const to = real(b); await fsp.mkdir(path.dirname(to), { recursive: true }); await fsp.cp(real(a), to, { recursive: true }); },
  hash: (p, algo) => wrap(p, () => new Promise((resolve, reject) => {
    const h = crypto.createHash(algo === 'sha1' ? 'sha1' : algo === 'sha512' ? 'sha512' : algo === 'sha384' ? 'sha384' : algo === 'md5' ? 'md5' : 'sha256');
    fs.createReadStream(real(p)).on('data', (d) => h.update(d)).on('end', () => resolve(h.digest('hex'))).on('error', reject);
  })),
  writerOpen: async (p, keep) => {
    const r = real(p);
    await fsp.mkdir(path.dirname(r), { recursive: true });
    const fh = await fsp.open(r, keep ? 'a' : 'w');
    const id = writerSeq++;
    writers.set(id, fh);
    return id;
  },
  writerWrite: async (id, chunk) => { await writers.get(id).write(Buffer.from(chunk)); },
  writerClose: async (id) => { const fh = writers.get(id); writers.delete(id); await fh?.close(); },
  usage: async () => {
    try {
      const s = await fsp.statfs(root);
      const free = Number(s.bavail) * Number(s.bsize);
      const total = Number(s.blocks) * Number(s.bsize);
      return { used: total - free, quota: total };
    } catch { return { used: 0, quota: 0 }; }
  },
};

module.exports = { init, ops, real, norm, allow, allowFolder, virtualFor, getRoot: () => root };
