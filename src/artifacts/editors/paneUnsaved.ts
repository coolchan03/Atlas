/**
 * Lets the document, spreadsheet and code editors say they have unsaved work to whatever pane shows them, so a tablet side
 * panel asks before it closes or replaces an editor, as it does for the code sandbox. The tablet layout plugs its own hook in
 * (useUnsavedInPane, PR #65) once at start-up with setPaneUnsavedReporter. Until then, and on phones, nothing is reported:
 * the editor's own Save and the library's unsaved marks still apply.
 */
export type PaneUnsavedReporter = (dirty: boolean, label: string) => void;

const NONE: PaneUnsavedReporter = () => undefined;
let reporter: PaneUnsavedReporter = NONE;

/** Called once, before the first render. The reporter may be a React hook: every editor calls it on every render. */
export function setPaneUnsavedReporter(next: PaneUnsavedReporter | null): void {
  reporter = next ?? NONE;
}

/** Reports this editor's unsaved state to its pane. */
export function useEditorUnsavedInPane(dirty: boolean, label: string): void {
  reporter(dirty, label);
}
