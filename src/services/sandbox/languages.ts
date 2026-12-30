/**
 * Which languages the sandbox can handle, and how. "run" means the code runs on this device and its output comes back.
 * "online" means it is compiled and run by an online service, and only when the person has turned that on. "check" means
 * the code is read for mistakes but not run. Pure: the caller asks what a language can do, and the sandbox routes on the answer.
 */

export type SandboxMode = 'run' | 'online' | 'check' | 'none';

export interface SandboxLanguage {
  id: string;
  name: string;
  mode: SandboxMode;
  /** Plain words for the person about where and how it runs. */
  note: string;
}

const engine = (id: string, name: string): SandboxLanguage => ({ id, name, mode: 'run', note: `Runs in the sandbox. The first run downloads the ${name} engine, so it needs internet once.` });
const online = (id: string, name: string): SandboxLanguage => ({ id, name, mode: 'online', note: 'Compiled and run by Compiler Explorer (godbolt.org), so the program leaves this device. Only when online compilers are turned on.' });

export const SANDBOX_LANGUAGES: SandboxLanguage[] = [
  { id: 'javascript', name: 'JavaScript', mode: 'run', note: 'Runs in the sandbox.' },
  { id: 'typescript', name: 'TypeScript', mode: 'run', note: 'Compiled on the phone, then run in the sandbox. The first run downloads the TypeScript compiler, so it needs internet once.' },
  { id: 'html', name: 'HTML', mode: 'check', note: 'Checked for structure on the phone. A code block in a reply shows the rendered page, with scripts off.' },
  { id: 'css', name: 'CSS', mode: 'check', note: 'Checked for structure on the phone. A code block in a reply shows the rendered page, with scripts off.' },
  { id: 'json', name: 'JSON', mode: 'run', note: 'Parsed in the sandbox.' },
  { id: 'python', name: 'Python', mode: 'run', note: 'Runs in the sandbox. The first run downloads the Python engine, so it needs internet once.' },
  engine('r', 'R'), engine('ruby', 'Ruby'), engine('lua', 'Lua'), engine('sql', 'SQL'),
  online('rust', 'Rust'), online('java', 'Java'), online('kotlin', 'Kotlin'), online('dart', 'Dart'), online('go', 'Go'),
  online('c', 'C'), online('cpp', 'C++'), online('csharp', 'C#'), online('swift', 'Swift'),
];

const ALIASES: Record<string, string> = { js: 'javascript', ts: 'typescript', py: 'python', rb: 'ruby', rs: 'rust', kt: 'kotlin', golang: 'go', 'c++': 'cpp', 'c#': 'csharp', sqlite: 'sql' };

const BY_ID = new Map(SANDBOX_LANGUAGES.map((l) => [l.id, l]));

/** The language entry for an id or a common alias ("js", "ts", "c++", "py"), or null when the sandbox does not know it. */
export function sandboxLanguage(id: string): SandboxLanguage | null {
  const key = id.trim().toLowerCase();
  return BY_ID.get(ALIASES[key] ?? key) ?? null;
}

const EXTENSIONS: Record<string, string> = { javascript: 'js', typescript: 'ts', python: 'py', ruby: 'rb', rust: 'rs', kotlin: 'kt', csharp: 'cs' };

/** The file name ending for code in this language; most ids are already it. */
export const sourceExtension = (id: string): string => EXTENSIONS[id] ?? id;

/** Plain-words line for what the sandbox will do with a language. */
export function sandboxModeText(lang: SandboxLanguage): string {
  return lang.mode === 'run' ? `${lang.name}: runs in the sandbox.` : `${lang.name}: ${lang.note}`;
}
