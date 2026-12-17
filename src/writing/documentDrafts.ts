/**
 * Unsaved edits to project documents, kept apart from the editor screen. The Windows app reuses one editor screen for every
 * document tab, so switching tabs remounts it; the edits wait here and come back when the tab does. Each draft is also reported
 * as unsaved under the document's tab key, so closing the tab, switching projects or closing the window asks first.
 * Kept in memory only: a draft is never written to disk unencrypted, and the window asks before it closes.
 */
import { create } from 'zustand';
import { useUnsaved } from '../shell/unsavedChanges';

export interface DocumentDraft {
  name: string;
  text: string;
  /** What the document said when it was opened, so a save still checks nobody changed it meanwhile. */
  original: { name: string; text: string };
}

interface DraftState {
  drafts: Record<string, DocumentDraft>;
  keep: (key: string, draft: DocumentDraft) => void;
  drop: (key: string) => void;
}

export const useDocumentDrafts = create<DraftState>()((set, get) => ({
  drafts: {},
  keep: (key, draft) => set({ drafts: { ...get().drafts, [key]: draft } }),
  drop: (key) => {
    if (!(key in get().drafts)) return;
    const { [key]: _gone, ...rest } = get().drafts;
    set({ drafts: rest });
  },
}));

/** The same key as the document's workspace tab (`document:<project>/<doc>`), or `/new` for a document not saved yet. */
export const documentDraftKey = (projectId: string, docId?: number | string): string => `document:${projectId}/${docId ?? 'new'}`;

/** Keeps an edited draft and reports it as unsaved. */
export function keepDraft(key: string, draft: DocumentDraft): void {
  useDocumentDrafts.getState().keep(key, draft);
  useUnsaved.getState().markUnsaved(key, draft.name.trim() || 'A new document');
}

/** Forgets a draft once it is saved or discarded. */
export function forgetDraft(key: string): void {
  useDocumentDrafts.getState().drop(key);
  useUnsaved.getState().clearUnsaved(key);
}
