'use strict';
// In-app updates for the installed Windows app (electron-updater, NSIS installer).
// Checking only asks the feed. The download starts when the person presses the button, reports progress, then the
// installer runs silently and starts the new version. The main process sets its quit flags before quitAndInstall so
// the busy-tray and unsaved-changes guards cannot keep the old app alive while the installer waits for it to exit.

/** The update the feed offers, or "no update" when the installed version is already the newest. */
function checkResult(result) {
  return {
    available: result?.isUpdateAvailable === true,
    version: result?.updateInfo?.version,
  };
}

/**
 * Wraps electron-updater. `onProgress` gets 0..1, `beforeQuit` marks the app as updating, `onError` logs feed/download
 * errors (electron-updater emits them instead of rejecting).
 */
function createInstalledUpdater(options) {
  const { autoUpdater, onProgress = () => {}, beforeQuit = () => {}, onError = () => {} } = options;
  let wired = false;
  let checked = false;
  let hasUpdate = false;

  const wire = () => {
    if (wired) return;
    wired = true;
    autoUpdater.autoDownload = false;
    autoUpdater.removeAllListeners('download-progress');
    autoUpdater.on('download-progress', (p) => {
      onProgress(Math.min(0.9, ((Number(p?.percent) || 0) / 100) * 0.9));
    });
    autoUpdater.on('error', (error) => onError(error));
  };

  return {
    async check() {
      wire();
      const info = checkResult(await autoUpdater.checkForUpdates());
      checked = true;
      hasUpdate = info.available;
      return info;
    },
    async install() {
      wire();
      if (!checked || !hasUpdate) return { error: 'Atlantis is already up to date. Check for updates again.' };
      try {
        await autoUpdater.downloadUpdate();
        onProgress(0.95);
        hasUpdate = false;
        beforeQuit(autoUpdater);
        autoUpdater.quitAndInstall(true, true);
        return { started: true, restarting: true };
      } catch (error) {
        return { error: String(error?.message || error) };
      }
    },
  };
}

module.exports = { checkResult, createInstalledUpdater };
