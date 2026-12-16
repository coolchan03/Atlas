'use strict';
const assert = require('node:assert/strict');
const { createApplicationMenu } = require('../lib/applicationMenu.cjs');

const actions = [];
let dataFolderOpened = false;
let githubOpened = false;
const menu = createApplicationMenu({
  sendAction: (action) => actions.push(action),
  openDataFolder: () => { dataFolderOpened = true; },
  openGitHub: () => { githubOpened = true; },
});
const submenu = (label) => menu.find((item) => item.label === label)?.submenu ?? [];
const click = (items, label) => items.find((item) => item.label === label)?.click?.();

assert.deepEqual(menu.map((item) => item.label), ['File', 'Edit', 'View', 'Tools', 'Help']);
assert.ok(submenu('Edit').some((item) => item.role === 'undo'));
assert.ok(submenu('View').some((item) => item.role === 'togglefullscreen'));
click(submenu('File'), 'New Chat');
click(submenu('File'), 'New Coding Chat');
click(submenu('View'), 'Projects');
click(submenu('Tools'), 'Command Palette');
click(submenu('Tools'), 'Search Everything');
click(submenu('Tools'), 'Settings');
click(submenu('Tools'), 'Keyboard Shortcuts');
click(submenu('Help'), 'Open the data folder');
click(submenu('Help'), 'Atlantis on GitHub');
assert.deepEqual(actions, ['newChat', 'newCodingChat', 'goWorkspace', 'openCommandPalette', 'searchChats', 'openSettings', 'showShortcuts']);
assert.equal(dataFolderOpened, true);
assert.equal(githubOpened, true);
console.log('Desktop application menu checks passed.');
