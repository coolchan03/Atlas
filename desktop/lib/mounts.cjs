'use strict';
// Where the app's model files live. By default inside the app's data folder; the person can point it at any folder, including one on a
// flash drive or an external disk. The app keeps using its normal path ("/atlas/files/models/<file>"): diskfs maps that path to the
// chosen folder, so a model is read where it sits (llama-server gets the real path and memory-maps it) and nothing is copied.
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const MODELS_VIRTUAL = '/atlas/files/models';
const KNOWN_NAMES = ['models', 'Models', 'LLM', 'LLMs', 'llm', 'gguf', 'GGUF', 'Atlas models'];
let file = '';
let state = { models: null };

function init(userData) {
  file = path.join(userData, 'folders.json');
  try { state = { models: null, ...JSON.parse(fs.readFileSync(file, 'utf8')) }; } catch { state = { models: null }; }
}
const save = () => { try { fs.writeFileSync(file, JSON.stringify(state)); } catch { /* read-only profile: the choice lasts until quit */ } };

/** The chosen models folder, or null for the default (inside the app's data). */
const modelsFolder = () => state.models;

/** True while the chosen folder can be read (a removed flash drive makes it false). */
const modelsFolderReady = () => { try { return !!state.models && fs.statSync(state.models).isDirectory(); } catch { return false; } };

function setModelsFolder(abs) {
  if (abs === null) { state.models = null; save(); return null; }
  const resolved = path.resolve(abs);
  if (!fs.existsSync(resolved)) fs.mkdirSync(resolved, { recursive: true });
  if (!fs.statSync(resolved).isDirectory()) throw new Error('That is not a folder.');
  fs.accessSync(resolved, fs.constants.R_OK);
  state.models = resolved;
  save();
  return resolved;
}

/**
 * Maps a virtual path to the chosen folder when it is inside the models folder, else returns null.
 * While the drive is missing the path still maps (so the app sees "file not found" and the person can plug it in again) instead of
 * quietly writing models into the default folder.
 */
function mapVirtual(virtualPath) {
  if (!state.models) return null;
  if (virtualPath !== MODELS_VIRTUAL && !virtualPath.startsWith(`${MODELS_VIRTUAL}/`)) return null;
  const rest = virtualPath.slice(MODELS_VIRTUAL.length).split('/').filter(Boolean);
  return path.join(state.models, ...rest);
}

/** Fixed and removable drives. Windows asks the system; elsewhere (development) nothing is listed. */
function listDrives() {
  if (process.platform !== 'win32') return [];
  try {
    const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', 'Get-CimInstance Win32_LogicalDisk | Select-Object DeviceID,DriveType,VolumeName,Size,FreeSpace | ConvertTo-Json -Compress'], { encoding: 'utf8', timeout: 8000, windowsHide: true });
    const raw = JSON.parse(r.stdout || '[]');
    return parseDrives(Array.isArray(raw) ? raw : [raw]);
  } catch { return probeLetters(); }
}

const TYPES = { 2: 'removable', 3: 'fixed', 4: 'network', 5: 'optical' };
function parseDrives(rows) {
  return rows.filter((d) => d && /^[A-Z]:$/i.test(d.DeviceID || '') && (d.DriveType === 2 || d.DriveType === 3))
    .map((d) => ({ letter: d.DeviceID.toUpperCase(), root: `${d.DeviceID.toUpperCase()}\\`, kind: TYPES[d.DriveType], label: d.VolumeName || '', size: Number(d.Size) || 0, free: Number(d.FreeSpace) || 0 }));
}
function probeLetters() {
  const out = [];
  for (let c = 67; c <= 90; c++) { const letter = `${String.fromCharCode(c)}:`; try { if (fs.existsSync(`${letter}\\`)) out.push({ letter, root: `${letter}\\`, kind: 'unknown', label: '', size: 0, free: 0 }); } catch { /* not ready */ } }
  return out;
}

const countModels = (dir) => { try { return fs.readdirSync(dir).filter((n) => /\.gguf$/i.test(n)).length; } catch { return 0; } };

/** The folder on a drive that already holds models (the root, or a usual name), else a new "Atlas models" folder name (not created yet). */
function modelsFolderOn(root) {
  let best = { dir: root, n: countModels(root) };
  for (const name of KNOWN_NAMES) {
    const dir = path.join(root, name);
    const n = countModels(dir);
    if (n > best.n) best = { dir, n };
  }
  return best.n > 0 ? best.dir : path.join(root, 'Atlas models');
}

/** The model files in a folder, largest first, with the size, so the person can see what the drive holds. */
function scanModels(dir) {
  try {
    return fs.readdirSync(dir).filter((n) => /\.gguf$/i.test(n)).map((name) => ({ name, size: fs.statSync(path.join(dir, name)).size })).sort((a, b) => b.size - a.size);
  } catch { return []; }
}

module.exports = { init, modelsFolder, modelsFolderReady, setModelsFolder, mapVirtual, listDrives, parseDrives, modelsFolderOn, scanModels, MODELS_VIRTUAL };
