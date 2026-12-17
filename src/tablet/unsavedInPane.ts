/**
 * Lets a screen shown in a tablet pane say it has unsaved work, so closing or replacing the side panel, or leaving the
 * screen it sits beside, asks first (src/shell/unsavedChanges.ts). Outside the panes (phones) it reports nothing: there
 * the screen's own navigation decides.
 */
import { useEffect } from 'react';
import { useUnsaved } from '../shell/unsavedChanges';
import { useWorkspaceHostId } from './AdaptivePanes';
import { useInBesidePane } from './besideContext';
import { besideUnsavedPrefix } from './workspaceStore';

export const paneUnsavedId = (host: string, beside: boolean, label: string): string =>
  (beside ? besideUnsavedPrefix(host) : `pane:${host}:main:`) + label;

export function useUnsavedInPane(dirty: boolean, label: string): void {
  const host = useWorkspaceHostId();
  const beside = useInBesidePane();
  const id = host ? paneUnsavedId(host, beside, label) : null;
  useEffect(() => {
    if (!id) return undefined;
    if (dirty) useUnsaved.getState().markUnsaved(id, label); else useUnsaved.getState().clearUnsaved(id);
    return undefined;
  }, [id, dirty, label]);
  useEffect(() => () => { if (id) useUnsaved.getState().clearUnsaved(id); }, [id]);
}
