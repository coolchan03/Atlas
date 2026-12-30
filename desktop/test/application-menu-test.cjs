'use strict';
const assert = require('node:assert/strict');
const { createApplicationMenu, textContextMenu } = require('../lib/applicationMenu.cjs');

const actions = [];
let dataFolderOpened = false;
let githubOpened = false;
let quitCalled = false;
const menu = createApplicationMenu({
  sendAction: (action) => actions.push(action),
  openDataFolder: () => { dataFolderOpened = true; },
  openGitHub: () => { githubOpened = true; },
  quit: () => { quitCalled = true; },
});
const submenu = (label) => menu.find((item) => item.label === label)?.submenu ?? [];
const click = (items, label) => items.find((item) => item.label === label)?.click?.();

assert.deepEqual(menu.map((item) => item.label), ['File', 'Edit', 'View', 'Project', 'Agent', 'Tools', 'Help']);
assert.ok(submenu('Edit').some((item) => item.role === 'undo'));
assert.ok(submenu('View').some((item) => item.role === 'togglefullscreen'));
// Ctrl+W closes a tab, not the window: the window's own close moves to Ctrl+Shift+W.
assert.equal(submenu('File').find((item) => item.role === 'close').accelerator, 'CmdOrCtrl+Shift+W');
// Every shortcut shown is handled by the page, never registered twice.
const walk = (items) => items.flatMap((item) => [item, ...walk(item.submenu ?? [])]);
for (const item of walk(menu)) if (item.accelerator && !item.role) assert.equal(item.registerAccelerator, false, item.label);
click(submenu('File'), 'New Chat');
click(submenu('File'), 'New Coding Chat');
click(submenu('File'), 'New Agent Chat');
click(submenu('File'), 'Close Tab');
click(submenu('View'), 'Projects');
click(submenu('View'), 'Inspector');
click(submenu('View'), 'Dock Inspector Left');
click(submenu('View'), 'Dock Inspector Right');
click(submenu('View').find((i) => i.label === 'Layout').submenu, 'Focus');
click(submenu('Project'), 'New Project');
click(submenu('Agent'), 'Atlas Emergency Agent');
click(submenu('Agent'), 'New Agent Chat');
click(submenu('Tools'), 'Command Palette');
click(submenu('Tools'), 'Search Everything');
click(submenu('Tools'), 'Settings');
click(submenu('Help'), 'Keyboard Shortcuts');
click(submenu('Help'), 'Open the data folder');
click(submenu('Help'), 'Atlantis on GitHub');
click(submenu('File'), 'Exit');
assert.deepEqual(actions, ['newChat', 'newCodingChat', 'newAgentChat', 'closeTab', 'goWorkspace', 'toggleInspector', 'dockInspectorLeft', 'dockInspectorRight', 'layoutFocus', 'newProject', 'openEmergency', 'newAgentChat',
  'openCommandPalette', 'searchChats', 'openSettings', 'showShortcuts']);
assert.equal(dataFolderOpened, true);
assert.equal(githubOpened, true);
assert.equal(quitCalled, true);
// Action ids pass the preload's check (letters only).
for (const action of actions) assert.match(action, /^[a-zA-Z]+$/);
console.log('Desktop application menu checks passed.');

// Right-click: a text box gets the editing menu, selected words get Copy, empty space gets nothing.
const inBox = textContextMenu({ isEditable: true, selectionText: '', editFlags: { canPaste: true } });
assert.deepEqual(inBox.filter((i) => i.role).map((i) => i.role), ['undo', 'redo', 'cut', 'copy', 'paste', 'selectAll']);
assert.equal(inBox.find((i) => i.role === 'paste').enabled, true);
assert.equal(inBox.find((i) => i.role === 'cut').enabled, false);
assert.deepEqual(textContextMenu({ isEditable: false, selectionText: 'words' }), [{ role: 'copy' }]);
assert.deepEqual(textContextMenu({ isEditable: false, selectionText: '  ' }), []);
