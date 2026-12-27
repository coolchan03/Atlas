/**
 * Which on-device code runtimes have actually loaded and run on this device. JavaScript always runs in the
 * built-in WebView page. Python (Pyodide) and TypeScript are downloaded engines, so they count as installed
 * only after one successful run or compile; until then the playground does not offer them as runnable.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

export type DownloadedRuntime = 'python' | 'typescript';
export type PlaygroundLanguage = 'javascript' | 'python' | 'typescript';
export interface PlaygroundLanguageOption { id: PlaygroundLanguage; label: string }

export interface SandboxRuntimeStatus { javascript: true; python: boolean; typescript: boolean }

/** The languages the playground screen may offer: JavaScript always, the downloaded engines only after a run. */
export function availablePlaygroundLanguages(status: SandboxRuntimeStatus): PlaygroundLanguageOption[] {
  const options: PlaygroundLanguageOption[] = [{ id: 'javascript', label: 'JavaScript' }];
  if (status.python) options.push({ id: 'python', label: 'Python' });
  if (status.typescript) options.push({ id: 'typescript', label: 'TypeScript' });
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
