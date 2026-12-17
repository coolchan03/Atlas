/**
 * One open file in an editor. The state lives in the widget host's instance store, so the inline card, the workspace tab and
 * the full screen all show the same edits, and unsaved work survives switching screens, projects, rotation and folding.
 * Opening a file that is already open reuses its instance instead of making a copy. Saving adds a version to the library
 * (or creates the file), through the artifact store's own checks.
 */
import { create } from 'zustand';
import { useArtifacts } from './store';
import { useWidgetInstances } from '../widgets/host/instances';
import { useUnsaved } from '../shell/unsavedChanges';
import { getWidget } from '../widgets/host/registry';
import type { WidgetInstance } from '../widgets/host/types';
import { EDITOR_WIDGET, editorFor, formatForNew, type EditorKind } from './library';
import type { Artifact, ArtifactFormat } from './model';

export interface EditorState {
  /** The library file being edited; absent for a new file that has not been saved yet. */
  artifactId?: string;
  title: string;
  format: ArtifactFormat;
  language?: string;
  folder?: string;
  text: string;
  /** The version the edits started from. Saving checks it is still the latest, so edits elsewhere are never overwritten. */
  baseRevisionId?: string;
  savedTitle: string;
  savedText: string;
  /** An earlier version shown read-only, with Compare and Restore. */
  viewing?: string;
}

export const EDITOR_WIDGET_IDS = Object.values(EDITOR_WIDGET);
export const isEditorWidget = (widgetId: string): boolean => EDITOR_WIDGET_IDS.includes(widgetId);
export const isDirty = (s: EditorState): boolean => s.text !== s.savedText || s.title !== s.savedTitle;

export function stateForArtifact(a: Artifact): EditorState {
  const latest = a.revisions.at(-1)!;
  return { artifactId: a.id, title: a.title, format: a.format, language: a.language, folder: a.folder, text: latest.text, baseRevisionId: latest.id, savedTitle: a.title, savedText: latest.text };
}

export function newEditorState(kind: EditorKind | 'text', init: { title?: string; text?: string; language?: string; folder?: string } = {}): EditorState {
  const format = formatForNew(kind);
  return { title: init.title ?? '', format, language: format === 'code' ? init.language : undefined, folder: init.folder, text: init.text ?? '', savedTitle: '', savedText: '' };
}

/** The open editor instance for a library file, if any. */
export function findEditorInstance(artifactId: string): WidgetInstance<EditorState> | undefined {
  return Object.values(useWidgetInstances.getState().instances).find(
    (i) => isEditorWidget(i.widgetId) && (i.state as EditorState | undefined)?.artifactId === artifactId,
  ) as WidgetInstance<EditorState> | undefined;
}

/**
 * Open editors are saved to the device in one record with every other widget, and Android cannot read a record back once it
 * grows past a few megabytes. So the number of open files and the text they hold are capped: opening another file first
 * closes the oldest open files that have no unsaved edits and are not pinned. Unsaved work is never closed for you.
 */
export const MAX_OPEN_EDITORS = 8;
export const MAX_OPEN_CHARS = 600000;
const sizeOf = (st?: EditorState): number => (st ? st.text.length + (st.savedText === st.text ? 0 : st.savedText.length) : 0);

export function pruneEditors(incomingChars: number, keepId?: string): void {
  const store = useWidgetInstances.getState();
  const editors = Object.values(store.instances).filter((i) => isEditorWidget(i.widgetId) && i.id !== keepId) as Array<WidgetInstance<EditorState>>;
  let count = editors.length + 1;
  let chars = incomingChars + editors.reduce((n, i) => n + sizeOf(i.state), 0);
  const closable = editors.filter((i) => !i.dirty && !i.pinned).sort((a, b) => a.openedAt - b.openedAt);
  for (const inst of closable) {
    if (count <= MAX_OPEN_EDITORS && chars <= MAX_OPEN_CHARS) break;
    store.remove(inst.id);
    count -= 1;
    chars -= sizeOf(inst.state);
  }
  if (chars > MAX_OPEN_CHARS) throw new Error('Too much unsaved work is open. Save or close a file before opening another.');
}

/** For the widget host: makes room before an agent opens an editor, under the same limits as opening a file yourself. */
export const makeRoomFor = (state?: Partial<EditorState>): void => pruneEditors(state?.text?.length ?? 0);

/**
 * Opens a library file and returns the instance to show. An instance already open for it is reused; when it has no unsaved
 * edits it is brought up to the latest version first (someone may have saved elsewhere).
 */
export function openArtifact(artifactId: string, place?: string): string {
  const artifact = useArtifacts.getState().artifacts.find((a) => a.id === artifactId);
  if (!artifact) throw new Error('This file is no longer in the library.');
  const store = useWidgetInstances.getState();
  const existing = findEditorInstance(artifactId);
  if (existing) {
    if (!existing.dirty && existing.state.baseRevisionId !== artifact.revisions.at(-1)?.id) store.setState(existing.id, stateForArtifact(artifact), false);
    return store.open(existing.widgetId, { instanceId: existing.id });
  }
  const state = stateForArtifact(artifact);
  pruneEditors(sizeOf(state));
  return store.open(EDITOR_WIDGET[editorFor(artifact.format)], { place, state });
}

/** Opens an empty (or prefilled) new file of a kind. It joins the library when first saved. */
export function openNewFile(kind: EditorKind | 'text', init: Parameters<typeof newEditorState>[1] = {}, place?: string): string {
  const state = newEditorState(kind, init);
  pruneEditors(sizeOf(state));
  const id = useWidgetInstances.getState().open(EDITOR_WIDGET[kind === 'text' ? 'document' : kind], { place, state });
  // A prefilled new file has unsaved content from the start.
  if (init.text) useWidgetInstances.getState().setState(id, useWidgetInstances.getState().instances[id].state, true);
  return id;
}

/** Saves the editor's text: a new version of the file, or a new file. Returns the saved state. Errors are plain sentences. */
export function saveEditor(s: EditorState): EditorState {
  const store = useArtifacts.getState();
  if (!s.title.trim()) throw new Error('Give the file a name before saving.');
  if (s.artifactId) {
    const current = store.artifacts.find((a) => a.id === s.artifactId);
    if (!current) throw new Error('This file was deleted from the library. Copy your text, then save it as a new file.');
    if (s.baseRevisionId !== current.revisions.at(-1)?.id) throw new SaveConflict();
    store.save(s.artifactId, s.baseRevisionId ?? '', { title: s.title, text: s.text });
  } else {
    const id = store.create({ title: s.title, format: s.format, text: s.text, language: s.language, folder: s.folder });
    s = { ...s, artifactId: id };
  }
  const saved = useArtifacts.getState().artifacts.find((a) => a.id === s.artifactId)!;
  return { ...stateForArtifact(saved), viewing: undefined };
}

/** Someone saved a newer version of this file elsewhere (another tab, window or device sync) while these edits were open. */
export class SaveConflict extends Error {
  constructor() { super('A newer version of this file was saved somewhere else while you were editing.'); this.name = 'SaveConflict'; }
}

/** Saves these edits as the newest version on top of the other one. The history keeps the other version. */
export function saveAsNewest(s: EditorState): EditorState {
  const current = useArtifacts.getState().artifacts.find((a) => a.id === s.artifactId);
  return saveEditor({ ...s, baseRevisionId: current?.revisions.at(-1)?.id });
}

/** Drops these edits and loads the newest saved version. */
export function loadNewest(s: EditorState): EditorState {
  const current = useArtifacts.getState().artifacts.find((a) => a.id === s.artifactId);
  if (!current) throw new Error('This file is no longer in the library.');
  return stateForArtifact(current);
}

/** Restores an earlier version as a new latest version (the history keeps every version). */
export function restoreVersion(s: EditorState, revisionId: string): EditorState {
  const artifact = useArtifacts.getState().artifacts.find((a) => a.id === s.artifactId);
  const old = artifact?.revisions.find((r) => r.id === revisionId);
  if (!artifact || !old) throw new Error('That version is no longer available.');
  return saveEditor({ ...s, text: old.text, baseRevisionId: artifact.revisions.at(-1)!.id });
}

/** Saves and clears the unsaved mark on an instance. Used by the editors' Save button and keyboard shortcut. */
export function saveInstance(instanceId: string): EditorState {
  const store = useWidgetInstances.getState();
  const inst = store.instances[instanceId];
  if (!inst) throw new Error('This editor was closed.');
  const next = saveEditor(inst.state as EditorState);
  store.setState(instanceId, next, false);
  return next;
}

/** The library files open with unsaved edits (shown as "Unsaved" in the library). */
export function unsavedArtifactIds(instances: Record<string, WidgetInstance>): Set<string> {
  const out = new Set<string>();
  for (const i of Object.values(instances)) {
    const st = i.state as EditorState | undefined;
    if (i.dirty && isEditorWidget(i.widgetId) && st?.artifactId) out.add(st.artifactId);
  }
  return out;
}

/** The desktop workspace tab key for a library file (`artifact:<id>`), the same key the Windows tab strip uses. */
export const artifactTabKey = (artifactId: string): string => `artifact:${artifactId}`;

let reported = new Set<string>();
/** Reports every library file with unsaved edits under its tab key, so closing that tab, switching projects or closing the window asks first. */
export function syncUnsavedFiles(instances: Record<string, WidgetInstance>): void {
  const now = new Map<string, string>();
  for (const i of Object.values(instances)) {
    const st = i.state as EditorState | undefined;
    if (i.dirty && isEditorWidget(i.widgetId) && st?.artifactId) now.set(artifactTabKey(st.artifactId), st.title.trim() || 'A file');
  }
  const unsaved = useUnsaved.getState();
  for (const key of reported) if (!now.has(key)) unsaved.clearUnsaved(key);
  for (const [key, label] of now) unsaved.markUnsaved(key, label);
  reported = new Set(now.keys());
}

let stopSync: (() => void) | undefined;
/**
 * Edits live in the widget instance store, not in the screen, so switching tabs or remounting the editor keeps them. This keeps
 * the unsaved report in step with that store. Started once by the editors' registration; safe to call again.
 */
export function startUnsavedFileSync(): () => void {
  if (!stopSync) {
    syncUnsavedFiles(useWidgetInstances.getState().instances);
    const unsub = useWidgetInstances.subscribe((s, prev) => { if (s.instances !== prev.instances) syncUnsavedFiles(s.instances); });
    stopSync = () => { unsub(); stopSync = undefined; };
  }
  return stopSync;
}

/** Open editors for new files that have never been saved, so they are not lost from view. */
export function unsavedNewFiles(instances: Record<string, WidgetInstance>): Array<WidgetInstance<EditorState>> {
  return Object.values(instances).filter((i) => isEditorWidget(i.widgetId) && !(i.state as EditorState)?.artifactId && i.dirty) as Array<WidgetInstance<EditorState>>;
}

export const editorTitle = (inst: WidgetInstance): string => (inst.state as EditorState)?.title || `Untitled ${getWidget(inst.widgetId)?.title.toLowerCase() ?? 'file'}`;

/** Turns an agent's arguments into a new file's starting state. Only plain text values are taken; no AI runs here. */
export function editorFromAgent(kind: EditorKind) {
  return (args: Record<string, unknown>): Partial<EditorState> | undefined => {
    const text = typeof args.text === 'string' ? args.text.slice(0, 160000) : undefined;
    const title = typeof args.title === 'string' ? args.title.trim().slice(0, 100) : undefined;
    if (text === undefined && title === undefined) return undefined;
    const language = kind === 'code' && typeof args.language === 'string' && /^[a-z0-9+#-]{1,30}$/i.test(args.language) ? args.language.toLowerCase() : undefined;
    return { ...newEditorState(kind, { title, text, language }) };
  };
}

/**
 * What the person has selected in the focused editor. A contextual assistant panel can offer help on exactly this, and
 * nothing else from the file is sent. Cleared when the selection is empty.
 */
interface SelectionState { source?: { instanceId: string; title: string; kind: EditorKind }; text: string; set: (s?: SelectionState['source'], text?: string) => void }
export const useEditorSelection = create<SelectionState>()((set) => ({
  text: '',
  set: (source, text = '') => set(text.trim() ? { source, text } : { source: undefined, text: '' }),
}));

export const MAX_ASK_CHARS = 6000;

/** The message an optional AI question about a selection starts with. Only the selection is included, never the whole file. */
export function askAboutSelectionStarter(title: string, kind: EditorKind, selection: string): string {
  const what = kind === 'sheet' ? 'these cells' : kind === 'code' ? 'this code' : 'this passage';
  const clipped = selection.length > MAX_ASK_CHARS ? `${selection.slice(0, MAX_ASK_CHARS)}\n[cut at ${MAX_ASK_CHARS} characters]` : selection;
  const fence = kind === 'document' ? '' : '```\n';
  return `Explain ${what} from "${title || 'Untitled'}":\n\n${fence}${clipped}${fence ? '\n```' : ''}\n\n`;
}
