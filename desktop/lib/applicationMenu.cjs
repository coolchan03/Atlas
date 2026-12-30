'use strict';

/**
 * Native menu template for the Windows app: File, Edit, View, Project, Agent, Tools and Help, like a desktop program. Items send
 * an action id to the renderer's action registry (src/navigation/shortcutActions.ts), so a menu item, its keyboard shortcut,
 * the command palette and the sidebar all run the same code. The shortcut shown beside an item is drawn from the renderer's
 * own map (src/navigation/keyboardShortcuts.ts) and is not registered here (`registerAccelerator: false`): the page handles
 * the key, so a shortcut never fires twice. A test keeps the two lists in step (__tests__/unit/windowsHost/desktopMenu.test.ts).
 */
/**
 * The menu for a right-click in a text box or on selected words. Electron shows nothing there by itself. Places in the page
 * with their own menu stop the event, so this never opens on top of theirs.
 */
function textContextMenu({ isEditable, selectionText, editFlags = {} }) {
  const sep = { type: 'separator' };
  if (isEditable) {
    return [
      { role: 'undo', enabled: !!editFlags.canUndo }, { role: 'redo', enabled: !!editFlags.canRedo }, sep,
      { role: 'cut', enabled: !!editFlags.canCut }, { role: 'copy', enabled: !!editFlags.canCopy }, { role: 'paste', enabled: !!editFlags.canPaste }, sep,
      { role: 'selectAll' },
    ];
  }
  return String(selectionText || '').trim() ? [{ role: 'copy' }] : [];
}

function createApplicationMenu({ sendAction, openDataFolder, openGitHub, quit }) {
  const item = (label, action, accelerator) => ({
    label, click: () => sendAction(action), ...(accelerator ? { accelerator, registerAccelerator: false } : {}),
  });
  const sep = { type: 'separator' };
  return [
    {
      label: 'File',
      submenu: [
        item('New Chat', 'newChat', 'CmdOrCtrl+N'),
        item('New Coding Chat', 'newCodingChat', 'CmdOrCtrl+Shift+N'),
        item('New Agent Chat', 'newAgentChat', 'CmdOrCtrl+Alt+A'),
        item('New Project', 'newProject', 'CmdOrCtrl+Alt+N'),
        sep,
        item('Close Tab', 'closeTab', 'CmdOrCtrl+W'),
        item('Reopen Closed Tab', 'reopenTab', 'CmdOrCtrl+Shift+T'),
        sep,
        item('Settings', 'openSettings', 'CmdOrCtrl+,'),
        sep,
        { role: 'close', label: 'Close Window', accelerator: 'CmdOrCtrl+Shift+W' },
        ...(quit ? [{ label: 'Exit', click: quit }] : []),
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' }, { role: 'redo' }, sep,
        { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }, sep,
        item('Find', 'searchChats', 'CmdOrCtrl+F'),
      ],
    },
    {
      label: 'View',
      submenu: [
        item('Home', 'goHome', 'CmdOrCtrl+1'),
        item('Chats', 'goChats', 'CmdOrCtrl+2'),
        item('Projects', 'goWorkspace', 'CmdOrCtrl+3'),
        item('Agents', 'goAgents', 'CmdOrCtrl+4'),
        item('Artifacts', 'goArtifacts', 'CmdOrCtrl+5'),
        item('Tools', 'goTools', 'CmdOrCtrl+6'),
        item('Tasks', 'goTasks', 'CmdOrCtrl+7'),
        sep,
        item('Sidebar', 'toggleSidebar', 'CmdOrCtrl+B'),
        item('Inspector', 'toggleInspector', 'CmdOrCtrl+Alt+B'),
        item('Dock Inspector Left', 'dockInspectorLeft'),
        item('Dock Inspector Right', 'dockInspectorRight'),
        item('Assistant Beside', 'toggleAssistant', 'CmdOrCtrl+J'),
        item('Close Pane Beside', 'closeBeside'),
        sep,
        item('Next Tab', 'nextTab', 'Ctrl+Tab'),
        item('Previous Tab', 'prevTab', 'Ctrl+Shift+Tab'),
        sep,
        {
          label: 'Layout',
          submenu: [
            item('Standard', 'layoutStandard'), item('Focus', 'layoutFocus'), item('Review', 'layoutReview'), sep,
            item('Window Layouts...', 'manageLayouts'),
          ],
        },
        sep,
        { role: 'togglefullscreen' }, sep,
        { role: 'zoomIn' }, { role: 'zoomOut' }, { role: 'resetZoom' },
      ],
    },
    {
      label: 'Project',
      submenu: [
        item('New Project', 'newProject'),
        item('All Projects', 'goWorkspace'),
        sep,
        item('Artifacts', 'goArtifacts'),
        item('Tasks', 'goTasks'),
      ],
    },
    {
      label: 'Agent',
      submenu: [
        item('New Agent Chat', 'newAgentChat'),
        sep,
        item('All Agents', 'goAgents'),
        item('Models', 'goModels', 'CmdOrCtrl+Shift+M'),
        sep,
        item('Atlas Emergency Agent', 'openEmergency', 'CmdOrCtrl+Shift+E'),
      ],
    },
    {
      label: 'Tools',
      submenu: [
        item('Command Palette', 'openCommandPalette', 'CmdOrCtrl+K'),
        item('Search Everything', 'searchChats'),
        sep,
        item('All Tools', 'goTools'),
        item('Database Browser', 'openDatabase', 'CmdOrCtrl+Shift+D'),
        item('GitHub', 'openGitHub', 'CmdOrCtrl+Shift+G'),
        sep,
        item('Settings', 'openSettings'),
      ],
    },
    {
      label: 'Help',
      submenu: [
        item('Keyboard Shortcuts', 'showShortcuts', 'CmdOrCtrl+/'),
        item('About Atlantis', 'openAbout'),
        sep,
        { label: 'Open the data folder', click: openDataFolder },
        { label: 'Atlantis on GitHub', click: openGitHub },
      ],
    },
  ];
}

module.exports = { createApplicationMenu, textContextMenu };
