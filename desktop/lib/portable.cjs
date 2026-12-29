'use strict';
// Flash-drive mode: every file Atlas writes (chats, models, settings, caches, logs, temp files) stays in an
// AtlasData folder next to the app, so the whole app runs from a USB drive and leaves nothing on the PC.
// On: the portable exe, the zip (it ships a portable.txt marker), or any copy with an AtlasData folder beside it.
const fs = require('node:fs');
const path = require('node:path');

const DATA_DIR = 'AtlasData';
const MARKER = 'portable.txt';

/** The folder portable data lives in, or null when Atlas runs as an installed app. */
function portableDir({ env = process.env, execPath = process.execPath, exists = fs.existsSync } = {}) {
  if (env.ATLAS_DATA_DIR) return path.resolve(env.ATLAS_DATA_DIR);
  // The portable exe unpacks itself to a temp folder; electron-builder tells it where the exe really is.
  if (env.PORTABLE_EXECUTABLE_DIR) return path.join(env.PORTABLE_EXECUTABLE_DIR, DATA_DIR);
  if (env.PORTABLE_EXECUTABLE_FILE) return path.join(path.dirname(env.PORTABLE_EXECUTABLE_FILE), DATA_DIR);
  const appDir = path.dirname(execPath);
  if (exists(path.join(appDir, MARKER)) || exists(path.join(appDir, DATA_DIR))) return path.join(appDir, DATA_DIR);
  return null;
}

/** Which kind of portable copy is running: 'exe' for the single-file portable exe, 'folder' for the zip / copied folder, or null. */
function portableKind({ env = process.env, execPath = process.execPath, exists = fs.existsSync } = {}) {
  if (env.PORTABLE_EXECUTABLE_FILE || env.PORTABLE_EXECUTABLE_DIR) return 'exe';
  return portableDir({ env, execPath, exists }) ? 'folder' : null;
}

/** Empties the drive's temp folder from the last run, so it does not grow. */
function clearDir(dir) {
  for (const name of fs.readdirSync(dir)) {
    try { fs.rmSync(path.join(dir, name), { recursive: true, force: true }); } catch { /* still in use */ }
  }
}

/**
 * Points Electron's own folders, and the temp folder child programs use, at the drive.
 * Call before the app is ready. Returns the data folder, or null when Atlas is installed
 * or the drive can't be written to (then it runs as an installed app would).
 */
function setup(app, opts = {}) {
  const dir = portableDir(opts);
  if (!dir) return null;
  const env = opts.env || process.env;
  try {
    const temp = path.join(dir, 'temp');
    fs.mkdirSync(temp, { recursive: true });
    clearDir(temp);
    app.setPath('userData', dir);
    app.setPath('sessionData', dir);
    app.setPath('crashDumps', path.join(dir, 'crashes'));
    app.setAppLogsPath(path.join(dir, 'logs'));
    app.setPath('temp', temp);
    env.TEMP = temp;
    env.TMP = temp;
    env.UV_CACHE_DIR = path.join(dir, 'cache', 'uv'); // (caches on the drive too)
    return dir;
  } catch {
    return null;
  }
}

/** Keep an installed app's existing userData directory after its display/product name changes. */
function preserveInstalledUserData(app, portableData, legacyName = 'Atlas') {
  if (portableData) return;
  app.setPath('userData', path.join(app.getPath('appData'), legacyName));
}

const RELEASES = 'https://api.github.com/repos/coolchan03/Atlas/releases?per_page=100';
// Release tags carry the readable version (0.610 or the older 0.0.605) and the CI build number.
const TAGS = /^atlas-windows-(\d+\.\d+(?:\.\d+)?)-(\d+)$/;
const ASSET_NAMES = { exe: /^Atlantis-.*-Portable\.exe$/i, zip: /^Atlantis-.*-FlashDrive\.zip$/i };

// Compare versions as major.minor.patch, so the readable 0.610 equals the packaged 0.610.0.
const versionParts = (v) => {
  const p = String(v || '').split('.').map(Number);
  return [p[0] || 0, p[1] || 0, p[2] || 0];
};
const sameVersion = (a, b) => {
  const x = versionParts(a);
  const y = versionParts(b);
  return x[0] === y[0] && x[1] === y[1] && x[2] === y[2];
};
const newer = (a, b) => {
  const x = versionParts(a);
  const y = versionParts(b);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
};

/** The download a release offers for one kind of portable copy, or null when it is missing. */
function assetOf(release, kind) {
  const hit = (release.assets || []).find((a) => ASSET_NAMES[kind].test(a?.name || '') && a?.browser_download_url);
  return hit ? { name: hit.name, url: hit.browser_download_url, size: Number(hit.size) || 0 } : null;
}

/**
 * The newest Windows release, for a flash-drive copy that the installer's updater can't update.
 * Returns where to download it (and the portable exe / flash-drive zip assets) when it is newer than the running version.
 */
async function latestWindows(current, fetchFn = (u) => fetch(u), currentBuild = null) {
  const r = await fetchFn(RELEASES);
  if (!r.ok) throw new Error(`GitHub answered ${r.status}.`);
  const list = await r.json();
  const ownBuild = Number.isFinite(Number(currentBuild)) && Number(currentBuild) > 0 ? Number(currentBuild) : null;
  let best = null;
  for (const rel of Array.isArray(list) ? list : []) {
    if (!rel || rel.draft || rel.prerelease) continue;
    const m = TAGS.exec(rel.tag_name || '');
    if (!m) continue;
    const relBuild = Number(m[2]);
    const sameVersionNewerBuild = ownBuild !== null && sameVersion(m[1], current) && relBuild > ownBuild;
    if (!newer(m[1], current) && !sameVersionNewerBuild) continue;
    if (!best || newer(m[1], best.version) || (sameVersion(m[1], best.version) && relBuild > best.build)) {
      best = { rel, version: m[1], build: relBuild };
    }
  }
  if (!best) return { available: false, portable: true };
  const assets = { exe: assetOf(best.rel, 'exe'), zip: assetOf(best.rel, 'zip') };
  return {
    available: true, version: best.version, build: best.build, tag: best.rel.tag_name, url: best.rel.html_url,
    notes: String(best.rel.body || '').trim(), size: assets.zip?.size || assets.exe?.size || 0, assets, portable: true,
  };
}

module.exports = { portableDir, portableKind, setup, preserveInstalledUserData, latestWindows, assetOf, newer, DATA_DIR, MARKER };
