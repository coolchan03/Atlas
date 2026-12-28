/** Desktop conveniences: middle-click close, divider reset, Show in folder, taskbar progress, tray and safe tab restore. */
export interface DesktopRestoreState { tabs: Array<{ kind: string; id: string; isPrivate?: boolean; pinVerifier?: string }>; panels: Array<{ id: string; isPrivate?: boolean; locked?: boolean }> }

export function isMiddleClickClose(event: { button?: number; ctrlKey?: boolean }): boolean {
  return event.button === 1 && !event.ctrlKey;
}

export function dividerWidthAfterDoubleClick(defaultWidth: number): number {
  return Math.max(120, Math.round(defaultWidth));
}

export function showInFolderCommand(path: string): { action: 'showItemInFolder'; path: string } {
  const normalized = path.replace(/\\/g, '/').replace(/\/+$/, '');
  if (!normalized || normalized.includes('\0')) throw new Error('A file path is required.');
  return { action: 'showItemInFolder', path: normalized };
}

export function taskbarProgress(done: number, total: number): { value: number; state: 'normal' | 'none' } {
  if (!Number.isFinite(total) || total <= 0) return { value: 0, state: 'none' };
  const value = Math.max(0, Math.min(1, done / total));
  return { value, state: done >= total ? 'none' : 'normal' };
}

export function trayBehavior(mode: 'off' | 'running' | 'always'): { keepInTray: boolean; showMenu: boolean } {
  return { keepInTray: mode !== 'off', showMenu: mode !== 'off' };
}

/** Tabs and panels restore, except private or locked sessions. */
export function restoreDesktopSession(saved: DesktopRestoreState): DesktopRestoreState {
  return {
    tabs: saved.tabs.filter((t) => !t.isPrivate && !t.pinVerifier),
    panels: saved.panels.filter((p) => !p.isPrivate && !p.locked),
  };
}
