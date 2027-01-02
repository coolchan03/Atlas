'use strict';
// Runs only on Windows: drives a real Notepad through the same screen controller the app uses, then checks the file on disk.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const screenLib = require('../lib/screen.cjs');

if (process.platform !== 'win32') { console.log('windows-real-screen-test skipped (not Windows)'); process.exit(0); }

(async () => {
  // The runner's temp folder is given with a short name (RUNNER~1), which the app refuses on purpose.
  const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-real-')));
  const file = path.join(dir, 'atlantis-agent.txt');
  fs.writeFileSync(file, '');
  const screen = screenLib.create({ isEnabled: () => true });
  const req = (extra = {}) => screenLib.hostRequest({ leaseId: 'chat:ci', ...extra });
  const isNotepad = (title) => /atlantis-agent/i.test(String(title));
  const look = () => screen.look(req());
  const act = async (name, extra) => {
    const seen = await look();
    return screen[name](req({ observationId: seen.observationId, ...extra }));
  };
  const bringForward = async () => {
    for (let i = 0; i < 20; i += 1) {
      const seen = await look();
      if (isNotepad(seen.window)) return seen;
      const index = seen.windows.findIndex((w) => isNotepad(w.title));
      if (index >= 0) await screen.focus(req({ observationId: seen.observationId, window: index + 1 })).catch((e) => console.log('focus:', e.message));
      await screen.wait(req({ seconds: 1 }));
    }
    throw new Error(`Notepad never came to the front. Open windows: ${(await look()).windows.map((w) => w.title).join(' | ')}`);
  };

  await look(); // the controller launches only after a look has claimed the screen
  await screen.launch(req({ target: 'notepad.exe', args: [file] }));
  await bringForward();
  await act('type', { text: 'hello from Atlantis (100% real)' });
  await act('key', { combo: 'ctrl+s' });
  await screen.wait(req({ seconds: 2 }));
  assert.equal(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '').trim(), 'hello from Atlantis (100% real)');
  console.log('typed and saved');

  const after = await bringForward();
  console.log('document text read:', JSON.stringify(after.documentText));
  console.log('text controls:', JSON.stringify(after.elements.filter((e) => e.type === 'Edit' || e.type === 'Document' || e.type === 'Pane').map((e) => [e.type, e.className, e.name])));
  assert.match(after.documentText, /hello from Atlantis/);
  await act('window', { action: 'minimize' });
  await bringForward();
  await act('window', { action: 'close' });
  await screen.wait(req({ seconds: 2 }));
  assert.ok(!(await look()).windows.some((w) => isNotepad(w.title)), 'Notepad is still open');
  console.log('windows-real-screen-test ok');
})().catch((e) => { console.error(e); process.exit(1); });
