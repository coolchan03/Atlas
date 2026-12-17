/**
 * Unsaved changes across the app. Editors and widgets report what is unsaved; anything that would drop it (closing a tab,
 * switching projects, leaving a screen, closing the window) asks first through confirmDiscard. Resizing, rotating and
 * folding never drop anything, because screens stay mounted and widget state lives in a store.
 */
import { Alert } from 'react-native';
import { create } from 'zustand';
import { useWidgetInstances } from '../widgets/host/instances';
import { getWidget } from '../widgets/host/registry';

interface UnsavedState {
  sources: Record<string, string>;
  markUnsaved: (id: string, label: string) => void;
  clearUnsaved: (id: string) => void;
}

export const useUnsaved = create<UnsavedState>()((set, get) => ({
  sources: {},
  markUnsaved: (id, label) => { if (get().sources[id] !== label) set({ sources: { ...get().sources, [id]: label } }); },
  clearUnsaved: (id) => {
    if (!(id in get().sources)) return;
    const { [id]: _gone, ...rest } = get().sources;
    set({ sources: rest });
  },
}));

export interface UnsavedItem { id: string; label: string }

/** Everything unsaved right now: reported editors plus dirty widget instances. Filter by id prefix, such as a project. */
export function unsavedItems(filter?: (id: string) => boolean): UnsavedItem[] {
  const reported = Object.entries(useUnsaved.getState().sources).map(([id, label]) => ({ id, label }));
  const fileOf = (i: { state?: unknown }) => (i.state as { artifactId?: string } | undefined)?.artifactId;
  const widgets = Object.values(useWidgetInstances.getState().instances)
    .filter((i) => i.dirty)
    .map((i) => ({ id: `widget:${i.id}`, label: getWidget(i.widgetId)?.title ?? 'A tool', file: fileOf(i) }));
  const kept = reported.filter((i) => !filter || filter(i.id));
  const keptIds = new Set(kept.map((i) => i.id));
  // An edited library file is also reported under its own key (artifact:<id>); then its editor is not named a second time.
  const editors = widgets
    .filter((w) => (!filter || filter(w.id)) && !(w.file && keptIds.has(`artifact:${w.file}`)))
    .map(({ id, label }) => ({ id, label }));
  return [...kept, ...editors];
}

/**
 * Runs `proceed` straight away when nothing matching is unsaved; otherwise asks first. "Keep editing" leaves everything as it is.
 * The wording names what would be lost, so the person can decide.
 */
export function confirmDiscard(opts: { proceed: () => void; filter?: (id: string) => boolean; action?: string }): void {
  const items = unsavedItems(opts.filter);
  if (!items.length) { opts.proceed(); return; }
  const names = items.slice(0, 3).map((i) => i.label).join(', ') + (items.length > 3 ? ` and ${items.length - 3} more` : '');
  Alert.alert(
    'Unsaved changes',
    `${names} ${items.length === 1 ? 'has' : 'have'} changes that are not saved. ${opts.action ?? 'Continue'} anyway and lose them?`,
    [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Discard changes', style: 'destructive', onPress: opts.proceed },
    ],
  );
}

/** Web and Windows: the browser asks before the window closes while anything is unsaved. */
export function startUnsavedWindowGuard(): () => void {
  const w = (globalThis as { window?: { addEventListener?: Function; removeEventListener?: Function } }).window;
  if (!w?.addEventListener) return () => undefined;
  const onBeforeUnload = (e: { preventDefault: () => void; returnValue?: string }) => {
    if (!unsavedItems().length) return;
    e.preventDefault();
    e.returnValue = '';
  };
  w.addEventListener('beforeunload', onBeforeUnload);
  return () => w.removeEventListener?.('beforeunload', onBeforeUnload);
}
