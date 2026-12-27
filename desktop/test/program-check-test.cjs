'use strict';
/** Audit A12: read-only Windows program lookup and its trusted-window IPC handler. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { checkProgram, validProgramName, LOOKUP_TIMEOUT_MS, MAX_OUTPUT_BYTES } = require('../lib/programCheck.cjs');

process.env.ATLAS_NO_AUTO_INSTALL = '1';

(async () => {
  assert.equal(validProgramName('node'), true);
  assert.equal(validProgramName('python3'), true);
  assert.equal(validProgramName('git.exe'), true);
  assert.equal(validProgramName(''), false);
  assert.equal(validProgramName('.'), false);
  assert.equal(validProgramName('..'), false);
  assert.equal(validProgramName('a..b'), false);
  assert.equal(validProgramName('node; whoami'), false);
  assert.equal(validProgramName('a b'), false);
  assert.equal(validProgramName('x'.repeat(41)), false);

  // Invalid names never reach where.exe.
  let calls = 0;
  const never = () => { calls += 1; };
  const bad = await checkProgram('node & calc', { platform: 'win32', execFile: never });
  assert.equal(bad.available, false);
  assert.match(bad.detail, /plain program name/);
  assert.equal(calls, 0);

  // Off Windows the lookup refuses and never runs a command.
  const off = await checkProgram('node', { platform: 'linux', execFile: never });
  assert.deepEqual(off, { name: 'node', supported: false, available: false, detail: 'Program checks run only in the Windows app.' });
  assert.equal(calls, 0);

  // On Windows it asks where.exe with fixed arguments, no shell, bounded time and output.
  const seen = [];
  const found = await checkProgram('node', {
    platform: 'win32',
    execFile: (file, args, options, callback) => {
      seen.push({ file, args, options });
      callback(null, 'C:\\Program Files\\nodejs\\node.exe\r\nC:\\Other\\node.exe\r\n', '');
    },
  });
  assert.equal(seen.length, 1);
  assert.equal(seen[0].file, 'where.exe');
  assert.deepEqual(seen[0].args, ['node']);
  assert.equal(seen[0].options.timeout, LOOKUP_TIMEOUT_MS);
  assert.equal(seen[0].options.windowsHide, true);
  assert.equal(seen[0].options.maxBuffer, MAX_OUTPUT_BYTES);
  assert.equal(seen[0].options.shell, undefined);
  assert.equal(found.supported, true);
  assert.equal(found.available, true);
  assert.match(found.detail, /Found node at C:\\Program Files\\nodejs\\node\.exe\./);

  const missing = await checkProgram('curl', {
    platform: 'win32',
    execFile: (_file, _args, _options, callback) => callback(Object.assign(new Error('not found'), { code: 1 }), '', ''),
  });
  assert.equal(missing.supported, true);
  assert.equal(missing.available, false);
  assert.match(missing.detail, /did not find curl/);

  const empty = await checkProgram('git', {
    platform: 'win32',
    execFile: (_file, _args, _options, callback) => callback(null, '\r\n', ''),
  });
  assert.equal(empty.available, false);
  assert.match(empty.detail, /did not find git/);

  const threw = await checkProgram('python', {
    platform: 'win32',
    execFile: () => { throw new Error('spawn failed'); },
  });
  assert.equal(threw.available, false);
  assert.match(threw.detail, /could not check/);

  // The IPC handler only answers the trusted window. It needs no native grant because it changes nothing.
  const extras = require('../lib/extras.cjs');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-program-ipc-'));
  try {
    const handlers = {};
    const ipcMain = { handle: (channel, fn) => { handlers[channel] = fn; } };
    let grants = 0;
    extras.register({
      ipcMain,
      electron: {
        screen: { getPrimaryDisplay: () => ({ id: 1, bounds: { x: 0, y: 0, width: 100, height: 100 }, size: { width: 100, height: 100 }, scaleFactor: 1 }), getAllDisplays: () => [] },
        desktopCapturer: { getSources: async () => [] },
        shell: { openPath: async () => '' },
      },
      diskfs: { real: (p) => path.join(root, String(p).replace(/^\/+/, '')) },
      userData: root,
      send: () => {},
      secrets: { get: () => null, set: () => {}, remove: () => {} },
      grants: { authorize: async () => { grants += 1; return {}; }, revokeAll: () => {} },
      isTrustedSender: (e) => !!e && e.trusted === true,
      settings: { getScreenControl: () => false, setScreenControl: () => {} },
    });
    assert.equal(typeof handlers['ext:program:check'], 'function');
    let r = await handlers['ext:program:check']({ trusted: false }, { name: 'node' });
    assert.match(r.__err.message, /Only the Atlantis window/);
    r = await handlers['ext:program:check']({ trusted: true }, { name: 'node' });
    assert.equal(r.name, 'node');
    assert.equal(typeof r.available, 'boolean');
    assert.equal(r.supported, process.platform === 'win32');
    assert.equal(grants, 0);
    r = await handlers['ext:program:check']({ trusted: true }, { name: 'bad name' });
    assert.equal(r.available, false);
    assert.match(r.detail, /plain program name/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
  console.log('program-check-test ok');
})().catch((error) => { console.error(error); process.exit(1); });
