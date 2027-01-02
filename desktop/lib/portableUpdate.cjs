'use strict';
// Updating a flash-drive or portable-exe copy of Atlantis from inside the app. The running exe and its DLLs are locked on
// Windows, so the update runs in two steps:
//   1. now: download the asset this copy needs (the zip for a folder copy, the single Portable exe for a portable-exe copy),
//      check it is a real release file, and unpack it under AtlasData\temp (AtlasData itself is never in the zip).
//   2. after Atlantis quits: a hidden PowerShell helper waits for this process to end, copies the new files over the old ones
//      (with retries while files unlock), deletes the staging folder, and starts Atlantis again.
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { spawn } = require('node:child_process');
const protectedPaths = require('./protectedPaths.cjs');

const EOCD_SIG = 0x06054b50;
const CENTRAL_SIG = 0x02014b50;
const LOCAL_SIG = 0x04034b50;
const MAGIC = { zip: [0x50, 0x4b], exe: [0x4d, 0x5a] };

function readAt(fd, pos, len) {
  const buf = Buffer.alloc(len);
  let off = 0;
  while (off < len) {
    const n = fs.readSync(fd, buf, off, len - off, pos + off);
    if (n <= 0) throw new Error('The update zip is damaged.');
    off += n;
  }
  return buf;
}

/** A path inside the destination folder, or throws for names that could escape it. Pure. */
function safeEntryPath(name, destDir) {
  const parts = String(name).replace(/\\/g, '/').split('/').filter((part) => part && part !== '.');
  if (!parts.length) return '';
  if (parts.some((part) => part === '..' || part.includes(':'))) throw new Error('The update zip has an unsafe file name.');
  const out = path.join(destDir, ...parts);
  protectedPaths.assertNotProtected(out);
  return out;
}

function readEntry(fd, offset, compSize, method, uncompSize) {
  const head = readAt(fd, offset, 30);
  if (head.readUInt32LE(0) !== LOCAL_SIG) throw new Error('The update zip is damaged.');
  const start = offset + 30 + head.readUInt16LE(26) + head.readUInt16LE(28);
  const raw = readAt(fd, start, compSize);
  if (method === 0 && raw.length === uncompSize) return raw;
  if (method !== 8) throw new Error('The update zip uses compression Atlantis cannot read.');
  const data = zlib.inflateRawSync(raw);
  if (data.length !== uncompSize) throw new Error('The update zip is damaged.');
  return data;
}

/** Unpacks a zip file written by the release build (stored or deflated entries, no zip64) into destDir. Needed to update the zip copy in place. */
function extractZip(zipPath, destDir) {
  const fd = fs.openSync(zipPath, 'r');
  try {
    const size = fs.fstatSync(fd).size;
    const tailLen = Math.min(size, 65557);
    const tail = readAt(fd, size - tailLen, tailLen);
    let eocd = -1;
    for (let i = tailLen - 22; i >= 0; i -= 1) if (tail.readUInt32LE(i) === EOCD_SIG) { eocd = i; break; }
    if (eocd < 0) throw new Error('The update file is not a zip file.');
    const count = tail.readUInt16LE(eocd + 10);
    const cdSize = tail.readUInt32LE(eocd + 12);
    const cdOffset = tail.readUInt32LE(eocd + 16);
    if (cdOffset === 0xffffffff || cdSize === 0xffffffff || count === 0xffff) throw new Error('The update zip is too large to unpack here.');
    const cd = readAt(fd, cdOffset, cdSize);
    fs.mkdirSync(destDir, { recursive: true });
    let files = 0;
    let p = 0;
    for (let i = 0; i < count; i += 1) {
      if (p + 46 > cd.length || cd.readUInt32LE(p) !== CENTRAL_SIG) throw new Error('The update zip is damaged.');
      const method = cd.readUInt16LE(p + 10);
      const compSize = cd.readUInt32LE(p + 20);
      const uncompSize = cd.readUInt32LE(p + 24);
      const nameLen = cd.readUInt16LE(p + 28);
      const extraLen = cd.readUInt16LE(p + 30);
      const commentLen = cd.readUInt16LE(p + 32);
      const localOffset = cd.readUInt32LE(p + 42);
      const name = cd.subarray(p + 46, p + 46 + nameLen).toString('utf8');
      p += 46 + nameLen + extraLen + commentLen;
      const out = safeEntryPath(name, destDir);
      if (!out) continue;
      if (/[\\/]$/.test(name)) { fs.mkdirSync(out, { recursive: true }); continue; }
      fs.mkdirSync(path.dirname(out), { recursive: true });
      fs.writeFileSync(out, readEntry(fd, localOffset, compSize, method, uncompSize));
      files += 1;
    }
    return files;
  } finally { fs.closeSync(fd); }
}

/** The folder that holds the new Atlantis.exe inside an unpacked zip, or throws. */
function findAppDir(extracted, preferredName) {
  const names = [...new Set([preferredName, 'Atlantis.exe'].filter(Boolean))];
  const exeIn = (dir) => names.find((n) => fs.existsSync(path.join(dir, n)));
  const rootExe = exeIn(extracted);
  if (rootExe) return { dir: extracted, exeName: rootExe };
  for (const entry of fs.readdirSync(extracted, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const dir = path.join(extracted, entry.name);
    const exe = exeIn(dir);
    if (exe) return { dir, exeName: exe };
  }
  throw new Error('The update zip did not contain Atlantis.exe.');
}

/** Downloads one release asset to a file, with progress 0..1 when the size is known, and fails on a short download. */
async function downloadFile(url, file, options = {}) {
  const { onProgress, expectedSize = 0, fetchFn = fetch } = options;
  const res = await fetchFn(url);
  if (!res.ok) throw new Error(`GitHub answered ${res.status}.`);
  protectedPaths.assertNotProtected(file);
  protectedPaths.assertNotProtected(`${file}.part`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const part = `${file}.part`;
  let bytes = 0;
  const fd = fs.openSync(part, 'w');
  try {
    const body = res.body;
    if (body && typeof body.getReader === 'function') {
      const reader = body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = Buffer.from(value);
        fs.writeSync(fd, chunk);
        bytes += chunk.length;
        if (onProgress) onProgress(expectedSize ? Math.min(1, bytes / expectedSize) : 0);
      }
    } else if (typeof res.arrayBuffer === 'function') {
      const chunk = Buffer.from(await res.arrayBuffer());
      fs.writeSync(fd, chunk);
      bytes = chunk.length;
      if (onProgress) onProgress(expectedSize ? Math.min(1, bytes / expectedSize) : 1);
    } else throw new Error('GitHub sent an empty reply.');
  } catch (e) {
    fs.closeSync(fd);
    fs.rmSync(part, { force: true });
    throw e;
  }
  fs.closeSync(fd);
  if (expectedSize && bytes < expectedSize * 0.99) {
    fs.rmSync(part, { force: true });
    throw new Error('The download was cut short. Try again on a steadier connection.');
  }
  const head = Buffer.alloc(2);
  const hfd = fs.openSync(part, 'r');
  try { fs.readSync(hfd, head, 0, 2, 0); } finally { fs.closeSync(hfd); }
  fs.renameSync(part, file);
  return { bytes, head };
}

function checkMagic(head, kind) {
  const want = MAGIC[kind === 'exe' ? 'exe' : 'zip'];
  if (!want || head.length < 2 || head[0] !== want[0] || head[1] !== want[1]) {
    throw new Error('GitHub sent something other than the update file. Try again later.');
  }
}

function assetFor(update, kind) {
  const key = kind === 'exe' ? 'exe' : 'zip';
  const asset = update && update.assets ? update.assets[key] : null;
  if (asset && asset.url) return asset;
  const what = kind === 'exe' ? 'Portable exe' : 'FlashDrive zip';
  throw new Error(`The release has no ${what} to download. Open the release page to update by hand: ${update?.url || 'GitHub releases'}`);
}

function safeFileName(asset, kind) {
  const fallback = kind === 'exe' ? 'Atlantis-Portable.exe' : 'Atlantis-FlashDrive.zip';
  return path.basename(String(asset.name || fallback)).replace(/[\\/:*?"<>|]/g, '_');
}

/** Downloads and unpacks the update for this copy. Returns where the new files are and what to replace. */
async function prepareUpdate(options) {
  const { update, kind, tempDir, env = process.env, execPath = process.execPath, fetchFn, onProgress } = options;
  const asset = assetFor(update, kind);
  const file = path.join(tempDir, safeFileName(asset, kind));
  fs.rmSync(tempDir, { recursive: true, force: true });
  fs.mkdirSync(tempDir, { recursive: true });
  const got = await downloadFile(asset.url, file, { expectedSize: asset.size || 0, fetchFn, onProgress });
  checkMagic(got.head, kind);
  if (kind === 'exe') {
    const targetExe = env.PORTABLE_EXECUTABLE_FILE;
    if (!targetExe) throw new Error('Atlantis cannot tell where the portable exe is. Open the release page to update by hand.');
    protectedPaths.assertNotProtected(targetExe);
    return { kind, version: update.version, tempDir, stagedExe: file, targetExe, launchExe: targetExe, workDir: path.dirname(targetExe) };
  }
  const extracted = path.join(tempDir, 'app');
  extractZip(file, extracted);
  const appDir = path.dirname(execPath);
  protectedPaths.assertNotProtected(appDir);
  const found = findAppDir(extracted, path.basename(execPath));
  return { kind, version: update.version, tempDir, stagedDir: found.dir, targetDir: appDir, launchExe: path.join(appDir, found.exeName), workDir: appDir };
}

const ps = (value) => `'${String(value).replace(/'/g, "''")}'`;

/** The PowerShell script that swaps the files after this process exits and starts the new version. */
function updateScript({ prepared, pid, logFile }) {
  const copy = prepared.kind === 'exe'
    ? `Copy-Item -LiteralPath ${ps(prepared.stagedExe)} -Destination ${ps(prepared.targetExe)} -Force`
    : `Get-ChildItem -LiteralPath ${ps(prepared.stagedDir)} -Force | Copy-Item -Destination ${ps(prepared.targetDir)} -Recurse -Force`;
  const version = String(prepared.version || '').replace(/[^0-9.]/g, '');
  return [
    `$ErrorActionPreference = 'Stop'`,
    `$log = ${ps(logFile)}`,
    `function Write-Log([string]$m) { try { Add-Content -LiteralPath $log -Value ((Get-Date).ToString('s') + ' ' + $m) } catch { } }`,
    `try {`,
    `  Write-Log ${ps(`Update start: ${version}`)}`,
    `  $deadline = (Get-Date).AddSeconds(90)`,
    `  while ((Get-Process -Id ${Number(pid)} -ErrorAction SilentlyContinue) -and ((Get-Date) -lt $deadline)) { Start-Sleep -Milliseconds 400 }`,
    `  Start-Sleep -Milliseconds 600`,
    `  $copied = $false`,
    `  for ($i = 0; $i -lt 20 -and -not $copied; $i++) {`,
    `    try { ${copy}; $copied = $true } catch { Start-Sleep -Milliseconds 750 }`,
    `  }`,
    `  if (-not $copied) { throw 'The files stayed in use, so they could not be replaced.' }`,
    `  Write-Log 'Update copied'`,
    `  try { Remove-Item -LiteralPath ${ps(prepared.tempDir)} -Recurse -Force -ErrorAction SilentlyContinue } catch { }`,
    `  Start-Process -FilePath ${ps(prepared.launchExe)} -WorkingDirectory ${ps(prepared.workDir)}`,
    `  Write-Log 'Restarted'`,
    `} catch { Write-Log ('Update failed: ' + $_.Exception.Message) }`,
  ].join('\r\n');
}

/** Starts the helper hidden and detached from this app, so it keeps running after Atlantis quits. */
function startScript(script, { spawnFn = spawn, env = process.env } = {}) {
  const root = env.SystemRoot || env.windir || 'C:\\Windows';
  const exe = path.join(root, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const encoded = Buffer.from(script, 'utf16le').toString('base64');
  const child = spawnFn(exe, ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded], { detached: true, stdio: 'ignore', windowsHide: true });
  if (child && typeof child.on === 'function') child.on('error', () => undefined);
  if (child && typeof child.unref === 'function') child.unref();
  return exe;
}

/**
 * The whole in-app update for a portable copy: download + unpack now, then start the helper that applies it after quit.
 * The caller quits Atlantis when this resolves.
 */
async function installPortableUpdate(options) {
  const { update, kind, tempDir, logFile, env = process.env, execPath = process.execPath, pid = process.pid, fetchFn, spawnFn, onProgress } = options;
  if (!update || !update.available || !update.version) throw new Error('No newer Windows version is known yet. Check for updates first.');
  if (kind !== 'exe' && kind !== 'folder') throw new Error('This copy is not a portable copy, so it cannot be updated by copying files.');
  fs.mkdirSync(path.dirname(logFile), { recursive: true });
  const prepared = await prepareUpdate({ update, kind, tempDir, env, execPath, fetchFn, onProgress: (f) => onProgress?.(Math.min(0.85, f * 0.85)) });
  onProgress?.(0.9);
  const script = updateScript({ prepared, pid, logFile });
  startScript(script, { spawnFn, env });
  onProgress?.(1);
  return prepared;
}

module.exports = {
  extractZip, safeEntryPath, downloadFile, prepareUpdate, updateScript, startScript, installPortableUpdate,
};
