'use strict';
/**
 * Read-only program lookup for skill setup on Windows. It asks where.exe for one validated program name;
 * it never runs the program, never uses a shell, never installs anything and never changes the system.
 */
const { execFile } = require('node:child_process');

const SAFE_PROGRAM_NAME = /^[A-Za-z0-9_.-]{1,40}$/;
const LOOKUP_TIMEOUT_MS = 3000;
const MAX_OUTPUT_BYTES = 64 * 1024;
const MAX_DETAIL_CHARS = 200;

/** True for one plain executable base name such as node, curl, python3 or git.exe. */
function validProgramName(value) {
  const name = String(value ?? '').trim();
  if (!SAFE_PROGRAM_NAME.test(name)) return false;
  return name !== '.' && name !== '..' && !name.includes('..');
}

function cleanDetail(text) {
  const line = String(text ?? '').split(/\r?\n/).map((part) => part.trim()).find(Boolean) ?? '';
  return line.slice(0, MAX_DETAIL_CHARS);
}

/**
 * Check whether Windows can find one program. `options.platform` and `options.execFile` exist for tests;
 * production calls use the current OS and the system where.exe with fixed arguments and no shell.
 */
function checkProgram(name, options = {}) {
  const program = String(name ?? '').trim();
  if (!validProgramName(program)) {
    return Promise.resolve({
      name: program.slice(0, 80), supported: true, available: false,
      detail: 'Give one plain program name, such as node or curl.',
    });
  }
  const platform = options.platform || process.platform;
  if (platform !== 'win32') {
    return Promise.resolve({ name: program, supported: false, available: false, detail: 'Program checks run only in the Windows app.' });
  }
  const run = typeof options.execFile === 'function' ? options.execFile : execFile;
  return new Promise((resolve) => {
    let settled = false;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };
    try {
      run('where.exe', [program], { timeout: LOOKUP_TIMEOUT_MS, windowsHide: true, maxBuffer: MAX_OUTPUT_BYTES }, (error, stdout) => {
        if (error) {
          finish({ name: program, supported: true, available: false, detail: `Windows did not find ${program}.` });
          return;
        }
        const found = cleanDetail(stdout);
        finish({
          name: program, supported: true, available: !!found,
          detail: found ? `Found ${program} at ${found}.` : `Windows did not find ${program}.`,
        });
      });
    } catch (error) {
      finish({ name: program, supported: true, available: false, detail: 'Windows could not check that program.' });
    }
  });
}

module.exports = { checkProgram, validProgramName, SAFE_PROGRAM_NAME, LOOKUP_TIMEOUT_MS, MAX_OUTPUT_BYTES };
