/**
 * Consent-gated program verification state (audit A12). Results come from the trusted Windows host's
 * read-only program lookup. Only programs reported present are exposed to skill capability checks.
 */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { currentTarget } from '../platform/featureSupport';

export interface VerifiedProgram {
  present: boolean;
  detail: string;
  checkedAt: number;
}

export interface ProgramCheckEntry {
  name: string;
  status: 'present' | 'missing' | 'error';
  detail: string;
}

interface ProgramChecksState {
  programs: Record<string, VerifiedProgram>;
  record: (results: ProgramCheckEntry[]) => void;
  clear: () => void;
}

interface HostBridge {
  platform?: string;
  ext?: (name: string, req?: Record<string, unknown>) => Promise<unknown>;
}

const host = (): HostBridge | undefined => (globalThis as { atlasHost?: HostBridge }).atlasHost;
const normalizeName = (name: string): string => String(name ?? '').trim().toLowerCase();

/** Live verified results, persisted so a consent-gated check survives a reload. Errors are not stored as missing. */
export const useProgramChecks = create<ProgramChecksState>()(persist((set) => ({
  programs: {},
  record: (results) => set((state) => {
    const programs = { ...state.programs };
    for (const result of results) {
      const name = normalizeName(result.name);
      if (!name || result.status === 'error') continue;
      programs[name] = { present: result.status === 'present', detail: result.detail, checkedAt: Date.now() };
    }
    return { programs };
  }),
  clear: () => set({ programs: {} }),
}), {
  name: 'atlas-skill-programs',
  version: 1,
  storage: createJSONStorage(() => AsyncStorage),
}));

/** Program names the person verified as present on this machine. */
export function verifiedProgramNames(): string[] {
  return Object.entries(useProgramChecks.getState().programs)
    .filter(([, value]) => value?.present === true)
    .map(([name]) => name);
}

/** Host platform when the Windows shell is present, otherwise the current build target. */
export function hostPlatform(): string {
  const bridge = host();
  if (typeof bridge?.platform === 'string' && bridge.platform.trim()) return bridge.platform;
  return currentTarget();
}

export function canCheckProgramsOnHost(): boolean {
  const platform = hostPlatform().toLowerCase();
  return platform === 'windows' || platform === 'win32';
}

/** Ask the trusted Windows host where one program is. The host never runs or installs it. */
export async function probeProgramWithHost(program: string): Promise<{ available: boolean; detail?: string }> {
  const bridge = host();
  if (!bridge || typeof bridge.ext !== 'function') {
    throw new Error('Program checks run only in the Windows app.');
  }
  // Windows usually installs Python as "python" or "py", so a skill's "python3" or "pip" is looked for under those too.
  const names = /^(python3?|pip3?)$/i.test(program) ? [program, 'python', 'py'] : [program];
  let result: { supported?: unknown; available?: unknown; detail?: unknown } = {};
  for (const name of new Set(names)) {
    const raw = await bridge.ext('program:check', { name });
    result = (raw && typeof raw === 'object' ? raw : {}) as typeof result;
    if (result.available === true || result.supported === false) break;
  }
  if (result.supported === false) {
    throw new Error(typeof result.detail === 'string' && result.detail ? result.detail : 'Program checks run only in the Windows app.');
  }
  return {
    available: result.available === true,
    ...(typeof result.detail === 'string' && result.detail ? { detail: result.detail } : {}),
  };
}
