'use strict';
/**
 * Wraps Electron IPC registration so only the top frame of Atlantis's own window can call or send to any channel
 * (audit N17). Guest webviews, child frames and any other sender are refused before a listener runs. The check
 * uses the window's own webContents and mainFrame, the same rule as isTrustedSender in main.cjs.
 */
function protectIpc(ipcMain, isTrustedSender) {
  if (!ipcMain || typeof ipcMain.handle !== 'function' || typeof ipcMain.on !== 'function') {
    throw new TypeError('IPC registration is not available.');
  }
  if (typeof isTrustedSender !== 'function') throw new TypeError('A sender check is required.');
  if (ipcMain.__atlasTrustGuard) return ipcMain;
  const handle = ipcMain.handle.bind(ipcMain);
  const on = ipcMain.on.bind(ipcMain);
  const denied = () => {
    const error = new Error('Only the Atlantis window can use this.');
    error.code = 'EACCES';
    return error;
  };
  ipcMain.handle = (channel, listener) => handle(channel, (event, ...args) => {
    if (!isTrustedSender(event)) throw denied();
    return listener(event, ...args);
  });
  ipcMain.on = (channel, listener) => on(channel, (event, ...args) => {
    if (!isTrustedSender(event)) return;
    listener(event, ...args);
  });
  Object.defineProperty(ipcMain, '__atlasTrustGuard', { value: true });
  return ipcMain;
}

module.exports = { protectIpc };
