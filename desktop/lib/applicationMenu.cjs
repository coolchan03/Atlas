'use strict';

/** Native menu template for the Electron shell. Navigation is sent to the renderer's existing action registry. */
function createApplicationMenu({ sendAction, openDataFolder, openGitHub }) {
  return [
    {
      label: 'File',
      submenu: [
        { label: 'New Chat', click: () => sendAction('newChat') },
        { label: 'New Coding Chat', click: () => sendAction('newCodingChat') },
        { type: 'separator' },
        { role: 'close' },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' }, { role: 'redo' }, { type: 'separator' },
        { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' },
      ],
    },
    {
      label: 'View',
      submenu: [
        { label: 'Home', click: () => sendAction('goHome') },
        { label: 'Chats', click: () => sendAction('goChats') },
        { label: 'Projects', click: () => sendAction('goWorkspace') },
        { label: 'Models', click: () => sendAction('goModels') },
        { type: 'separator' },
        { role: 'togglefullscreen' }, { type: 'separator' },
        { role: 'zoomIn' }, { role: 'zoomOut' }, { role: 'resetZoom' },
      ],
    },
    {
      label: 'Tools',
      submenu: [
        { label: 'Command Palette', click: () => sendAction('openCommandPalette') },
        { label: 'Search Everything', click: () => sendAction('searchChats') },
        { label: 'Keyboard Shortcuts', click: () => sendAction('showShortcuts') },
        { label: 'Settings', click: () => sendAction('openSettings') },
      ],
    },
    {
      label: 'Help',
      submenu: [
        { label: 'Open the data folder', click: openDataFolder },
        { label: 'Atlantis on GitHub', click: openGitHub },
      ],
    },
  ];
}

module.exports = { createApplicationMenu };
