'use strict';
/**
 * Folders the person chose in a native Windows dialog and that may be reopened later without a new dialog (audit N17).
 * A renderer request alone can never add a folder: only paths picked in the native folder dialog are remembered.
 * Stored as canonical real paths, so a symlink swapped after the pick does not reopen a different folder.
 */
const fsDefault = require('node:fs');
const pathDefault = require('node:path');

function create({ storeFile, fs = fsDefault, path = pathDefault, platform = process.platform } = {}) {
  if (typeof storeFile !== 'string' || !storeFile) throw new TypeError('A folder store file is required.');
  const same = (a, b) => (platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b);
  let cache = null;

  function load() {
    if (cache) return cache;
    try {
      const parsed = JSON.parse(fs.readFileSync(storeFile, 'utf8'));
      cache = Array.isArray(parsed) ? parsed.filter((item) => typeof item === 'string' && item.trim()) : [];
    } catch {
      cache = [];
    }
    return cache;
  }

  function save(list) {
    cache = list.slice(-200);
    try {
      fs.mkdirSync(path.dirname(storeFile), { recursive: true });
      fs.writeFileSync(storeFile, JSON.stringify(cache), 'utf8');
    } catch {
      // The in-memory list still works for this session; a failed write never opens a folder.
    }
  }

  function canonical(dir) {
    if (typeof dir !== 'string' || !dir.trim()) throw new Error('That folder is not valid.');
    let real;
    try { real = fs.realpathSync(dir); } catch { throw new Error('That folder was not found.'); }
    if (!fs.statSync(real).isDirectory()) throw new Error('That folder was not found.');
    return real;
  }

  /** Remembers a folder that the native dialog just picked. */
  function remember(dir) {
    const real = canonical(dir);
    const list = load().filter((item) => !same(item, real));
    list.push(real);
    save(list);
    return real;
  }

  /** True only when the real folder is the same one a native dialog picked earlier. */
  function includes(dir) {
    const real = canonical(dir);
    return load().some((item) => same(item, real));
  }

  return { remember, includes, list: () => [...load()] };
}

module.exports = { create };
