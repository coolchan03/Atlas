/**
 * How a widget or artifact is shown in the Windows app (spec part 11): inline in the chat (the default), docked in the
 * inspector beside the chat, as a tab of its own, or expanded over the workspace. Phones and tablets keep their own
 * presentations (inline, bottom sheet, full screen, side by side); this file only offers the desktop ones on Windows.
 * Docked and expanded items are for this run only; a tab is saved with the other tabs.
 */
import { create } from 'zustand';
import { useShellPrefs } from '../design/shellPrefs';
import { showTab } from './workspaceActions';

export type PresentationMode = 'inline' | 'docked' | 'tab' | 'expanded';

/** A thing that can be presented: saved artifacts by id, code from a reply by its text. */
export interface PresentedItem {
  kind: 'artifact' | 'code' | 'widget';
  title: string;
  artifactId?: string;
  code?: string;
  /** The code fence's info string (language and file name). */
  info?: string;
  /** A tool's instance (widget host): every presentation shows this same instance and its state. */
  instanceId?: string;
}

interface Presentation {
  docked: PresentedItem | null;
  expanded: PresentedItem | null;
  setDocked: (item: PresentedItem | null) => void;
  setExpanded: (item: PresentedItem | null) => void;
}

export const useWorkspacePresentation = create<Presentation>((set) => ({
  docked: null,
  expanded: null,
  setDocked: (item) => set({ docked: item }),
  setExpanded: (item) => set({ expanded: item }),
}));

/** The presentations the Windows app offers for an item. A tab needs a saved artifact (code is saved first by the caller). */
export function desktopPresentations(item: PresentedItem, canSave = false): PresentationMode[] {
  const modes: PresentationMode[] = ['inline', 'docked'];
  if (item.artifactId || item.instanceId || (item.kind === 'code' && canSave)) modes.push('tab');
  modes.push('expanded');
  return modes;
}

export const PRESENTATION_LABELS: Record<PresentationMode, string> = {
  inline: 'Show in the chat',
  docked: 'Dock beside the chat',
  tab: 'Open in a tab',
  expanded: 'Expand',
};

/** Shows an item the chosen way. Docking opens the inspector; a tab needs `artifactId`. */
export function presentItem(item: PresentedItem, mode: PresentationMode): void {
  const store = useWorkspacePresentation.getState();
  if (mode === 'docked') {
    store.setDocked(item);
    useShellPrefs.getState().setInspectorOpen(true);
  } else if (mode === 'expanded') {
    store.setExpanded(item);
  } else if (mode === 'tab') {
    if (item.instanceId) showTab({ kind: 'widget', id: item.instanceId, title: item.title });
    else if (item.artifactId) showTab({ kind: 'artifact', id: item.artifactId, title: item.title });
    else throw new Error('Save it first to open it in a tab.');
  } else {
    if (store.expanded) store.setExpanded(null);
    if (store.docked && sameItem(store.docked, item)) store.setDocked(null);
  }
}

export const sameItem = (a: PresentedItem, b: PresentedItem): boolean =>
  a.kind === b.kind && (a.instanceId ? a.instanceId === b.instanceId : a.artifactId ? a.artifactId === b.artifactId : a.code === b.code);
