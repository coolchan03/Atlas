'use strict';
// Opening an installed app that is not on PATH: its Start menu shortcut is found by name.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const screen = require('../lib/screen.cjs');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-start-menu-'));
try {
  fs.mkdirSync(path.join(root, 'Microsoft Office'), { recursive: true });
  fs.mkdirSync(path.join(root, 'Music', 'Streaming'), { recursive: true });
  fs.writeFileSync(path.join(root, 'Microsoft Office', 'Word.lnk'), 'shortcut');
  fs.writeFileSync(path.join(root, 'Music', 'Streaming', 'Spotify.lnk'), 'shortcut');
  fs.writeFileSync(path.join(root, 'Streaming Web.url'), 'shortcut');
  fs.writeFileSync(path.join(root, 'Microsoft Office', 'Contoso.appref-ms'), 'shortcut');
  fs.writeFileSync(path.join(root, 'readme.txt'), 'not a shortcut');

  // Exact shortcut name, case-insensitive, anywhere in the Start menu folders.
  assert.equal(screen.findStartMenuApp('Word', { dirs: [root] }), path.join(root, 'Microsoft Office', 'Word.lnk'));
  assert.equal(screen.findStartMenuApp('spotify', { dirs: [root] }), path.join(root, 'Music', 'Streaming', 'Spotify.lnk'));
  assert.equal(screen.findStartMenuApp('WORD.LNK', { dirs: [root] }), path.join(root, 'Microsoft Office', 'Word.lnk'));
  // ClickOnce apps use .appref-ms and web shortcuts use .url.
  assert.equal(screen.findStartMenuApp('Contoso', { dirs: [root] }), path.join(root, 'Microsoft Office', 'Contoso.appref-ms'));
  assert.equal(screen.findStartMenuApp('Streaming Web', { dirs: [root] }), path.join(root, 'Streaming Web.url'));

  // Unknown apps and unsafe names are not matched.
  assert.equal(screen.findStartMenuApp('Not Installed', { dirs: [root] }), null);
  assert.equal(screen.findStartMenuApp('Word', { dirs: [path.join(root, 'missing')] }), null);
  assert.equal(screen.findStartMenuApp('../Word', { dirs: [root] }), null);
  assert.equal(screen.findStartMenuApp('Sub/Word', { dirs: [root] }), null);
  assert.equal(screen.findStartMenuApp('', { dirs: [root] }), null);
  assert.equal(screen.findStartMenuApp('readme.txt', { dirs: [root] }), null);

  // The default folders come from the Windows environment variables, in user-then-machine order.
  assert.deepEqual(
    screen.startMenuDirs({ APPDATA: 'C:\\Users\\Sam\\AppData\\Roaming', PROGRAMDATA: 'C:\\ProgramData' }),
    [
      path.join('C:\\Users\\Sam\\AppData\\Roaming', 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
      path.join('C:\\ProgramData', 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
    ],
  );
  assert.deepEqual(screen.startMenuDirs({}), []);

  console.log('screen-launch-app-test ok');
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
