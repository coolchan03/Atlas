'use strict';
// Standard folders the Windows app may open without a folder dialog. Only Downloads is included: it is where people
// expect files they ask for (a new text document, for example) to appear. Every other folder still needs a native pick.
const pathDefault = require('node:path');

/** True for a renderer virtual drive path such as /C:/Users/Me/Downloads. */
const isVirtualDrivePath = (dir) => /^\/[A-Za-z]:(?:\/|$)/.test(String(dir || '').trim());

/** Turns a renderer virtual drive path into a real Windows path; other paths are returned unchanged. */
function toRealPath(dir, platform = process.platform) {
  const raw = String(dir || '').trim();
  if (!isVirtualDrivePath(raw)) return raw;
  const drivePath = raw.slice(1).replace(/\//g, platform === 'win32' ? '\\' : '/');
  return drivePath;
}

function comparable(dir, platform) {
  const raw = String(dir || '').trim();
  if (!raw) return '';
  const real = toRealPath(raw, platform);
  if (platform === 'win32' && /^[A-Za-z]:(?:[\\/]|$)/.test(real)) {
    return pathDefault.win32.resolve(real).replace(/[\\/]+$/, '').toLowerCase();
  }
  return pathDefault.posix.normalize(real.replace(/\\/g, '/')).replace(/\/+$/, '');
}

/** True when dir names the person's Downloads folder, as a real path (C:\Users\Me\Downloads) or virtual (/C:/...). */
function isDownloadsFolder(dir, downloadsDir, platform = process.platform) {
  const a = comparable(dir, platform);
  const b = comparable(downloadsDir, platform);
  return !!a && a === b;
}

module.exports = { isDownloadsFolder, isVirtualDrivePath, toRealPath };
