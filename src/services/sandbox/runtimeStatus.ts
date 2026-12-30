/**
 * Which on-device code runtimes have actually loaded and run on this device. JavaScript always runs in the
 * built-in WebView page. Python (Pyodide) and TypeScript are downloaded engines, so they count as installed
 * only after one successful run or compile; until then the playground does not offer them as runnable.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { EngineLanguage } from './enginePages';
import { ONLINE_LANGUAGES, type OnlineLanguageId } from './onlineCompilers';

export type DownloadedRuntime = 'python' | 'typescript';
export type PlaygroundLanguage = 'javascript' | 'python' | 'typescript' | EngineLanguage | OnlineLanguageId;
export interface PlaygroundLanguageOption { id: PlaygroundLanguage; label: string }

export interface SandboxRuntimeStatus { javascript: true; python: boolean; typescript: boolean }

const ENGINE_OPTIONS: PlaygroundLanguageOption[] = [{ id: 'r', label: 'R' }, { id: 'ruby', label: 'Ruby' }, { id: 'lua', label: 'Lua' }, { id: 'sql', label: 'SQL' }];

/**
 * The languages the playground screen may offer: JavaScript always, Python and TypeScript after a run, R, Ruby, Lua and SQL
 * (which download on their first run), and the compiled languages when online compilers are on.
 */
export function availablePlaygroundLanguages(status: SandboxRuntimeStatus, online = false): PlaygroundLanguageOption[] {
  const options: PlaygroundLanguageOption[] = [{ id: 'javascript', label: 'JavaScript' }];
  if (status.python) options.push({ id: 'python', label: 'Python' });
  if (status.typescript) options.push({ id: 'typescript', label: 'TypeScript' });
  options.push(...ENGINE_OPTIONS);
  if (online) options.push(...(Object.keys(ONLINE_LANGUAGES) as OnlineLanguageId[]).map((id) => ({ id, label: ONLINE_LANGUAGES[id].name })));
  return options;
}

const STORAGE_KEYS: Record<DownloadedRuntime, string> = {
  python: 'atlas-sandbox-runtime-python-v1',
  typescript: 'atlas-sandbox-runtime-typescript-v1',
};

/** Remembers that this engine loaded and worked on this device. Never throws. */
export async function markSandboxRuntimeReady(runtime: DownloadedRuntime): Promise<void> {
  try { await AsyncStorage.setItem(STORAGE_KEYS[runtime], 'ready'); } catch { /* a hint only; the run itself already worked */ }
}

/** JavaScript is always available. Python and TypeScript are available only after a successful run here. */
export async function getSandboxRuntimeStatus(): Promise<SandboxRuntimeStatus> {
  try {
    const [python, typescript] = await Promise.all([
      AsyncStorage.getItem(STORAGE_KEYS.python),
      AsyncStorage.getItem(STORAGE_KEYS.typescript),
    ]);
    return { javascript: true, python: python === 'ready', typescript: typescript === 'ready' };
  } catch {
    return { javascript: true, python: false, typescript: false };
  }
}

/** Test helper: forget remembered engine readiness. */
export async function resetSandboxRuntimeStatus(): Promise<void> {
  try { await Promise.all(Object.values(STORAGE_KEYS).map((key) => AsyncStorage.removeItem(key))); } catch { /* nothing to clear */ }
}
