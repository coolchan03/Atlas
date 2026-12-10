/**
 * Which languages the phone's sandbox can handle, and how. "run" means the code runs inside the sandbox and its output comes back.
 * "check" means the code is read for mistakes but not run, because the phone has no compiler or runtime for it. Pure: the caller
 * asks what a language can do, and the sandbox routes on the answer.
 */

export type SandboxMode = 'run' | 'check' | 'none';

export interface SandboxLanguage {
  id: string;
  name: string;
  mode: SandboxMode;
  /** Plain words for the person, shown when the language is not run. */
  note: string;
}

export const SANDBOX_LANGUAGES: SandboxLanguage[] = [
  { id: 'javascript', name: 'JavaScript', mode: 'run', note: 'Runs in the sandbox.' },
  { id: 'typescript', name: 'TypeScript', mode: 'check', note: 'Checked for syntax only. Compile it on the PC worker to run it.' },
  { id: 'html', name: 'HTML', mode: 'check', note: 'Checked for structure. A visible preview is not built yet.' },
  { id: 'css', name: 'CSS', mode: 'check', note: 'Checked for structure. A visible preview is not built yet.' },
  { id: 'json', name: 'JSON', mode: 'run', note: 'Parsed in the sandbox.' },
  { id: 'python', name: 'Python', mode: 'check', note: 'Not run on the phone yet. Runs on the PC worker.' },
  { id: 'java', name: 'Java', mode: 'check', note: 'Needs a compiler the phone does not have. Runs on the PC worker.' },
  { id: 'c', name: 'C', mode: 'check', note: 'Needs a compiler the phone does not have. Runs on the PC worker.' },
  { id: 'cpp', name: 'C++', mode: 'check', note: 'Needs a compiler the phone does not have. Runs on the PC worker.' },
];

const BY_ID = new Map(SANDBOX_LANGUAGES.map((l) => [l.id, l]));

/** The language entry for an id or a common alias ("js", "ts", "c++", "py"), or null when the sandbox does not know it. */
export function sandboxLanguage(id: string): SandboxLanguage | null {
  const key = id.trim().toLowerCase().replace(/^c\+\+$/, 'cpp').replace(/^js$/, 'javascript').replace(/^ts$/, 'typescript').replace(/^py$/, 'python');
  return BY_ID.get(key) ?? null;
}

/** Plain-words line for what the sandbox will do with a language. */
export function sandboxModeText(lang: SandboxLanguage): string {
  return lang.mode === 'run' ? `${lang.name}: runs in the sandbox.` : `${lang.name}: ${lang.note}`;
}
