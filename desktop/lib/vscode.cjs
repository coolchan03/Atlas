'use strict';
/**
 * Opens a file or folder from Atlas's coding work in Visual Studio Code, through VS Code's own vscode://file link. `find` says
 * whether VS Code is installed in one of its usual places. Only paths the file layer already allows
 * (the data folder and folders the person picked) are opened.
 */
const fs = require('node:fs');
const path = require('node:path');

/** The usual install places of the `code` command on Windows. */
function candidates(env = process.env) {
  const out = [];
  if (env.LOCALAPPDATA) out.push(path.join(env.LOCALAPPDATA, 'Programs', 'Microsoft VS Code', 'bin', 'code.cmd'));
  if (env.ProgramFiles) out.push(path.join(env.ProgramFiles, 'Microsoft VS Code', 'bin', 'code.cmd'));
  if (env['ProgramFiles(x86)']) out.push(path.join(env['ProgramFiles(x86)'], 'Microsoft VS Code', 'bin', 'code.cmd'));
  return out;
}

function find({ env = process.env, exists = fs.existsSync } = {}) {
  const cli = candidates(env).find((p) => exists(p)) || null;
  return { installed: !!cli, cli };
}

/** VS Code's link for a real path, with the line when given (forward slashes, each segment encoded). */
function fileLink(realPath, line) {
  const p = String(realPath).replace(/\\/g, '/').split('/').map((seg, i) => (i === 0 && /^[A-Za-z]:$/.test(seg) ? seg : encodeURIComponent(seg))).join('/');
  const n = Number(line);
  return `vscode://file/${p.startsWith('/') ? p.slice(1) : p}${Number.isInteger(n) && n > 0 ? `:${n}` : ''}`;
}

/**
 * Opens `path` (a virtual path), at `line` when it is a file, through VS Code's vscode://file link. The link is used even when
 * the `code` command is found: starting a .cmd file needs a shell, and a shell would read characters in a file name.
 * `openExternal` is Electron's shell.openExternal.
 */
async function open({ path: virtual, line, real, openExternal, exists = fs.existsSync }) {
  if (typeof virtual !== 'string' || !virtual.trim()) throw new Error('Give the file or folder to open.');
  const target = real(virtual);
  if (!exists(target)) throw new Error('That file or folder does not exist.');
  const ext = openExternal || require('electron').shell.openExternal;
  await ext(fileLink(target, line));
  return { opened: target };
}

module.exports = { find, open, fileLink, candidates };
