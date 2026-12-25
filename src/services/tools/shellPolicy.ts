/**
 * How much the Windows shell tool may do. Four modes, kept per computer:
 * - deny: no command runs;
 * - ask: every command goes through the usual yes from the person for the chat (the default);
 * - allowlist: only commands built from programs on the allow list run, and chaining or sub-commands are refused, so an allowed program
 *   cannot be used to start a disallowed one;
 * - full: any command runs once the chat is allowed. The desktop shell still turns away commands that wipe a drive or power off the PC.
 * Apart from the mode, a list of folders can limit where commands run; the desktop shell refuses any other folder.
 * Pure rules; shellTool.ts applies them and the store below keeps the choice.
 */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';

export type ShellMode = 'deny' | 'ask' | 'allowlist' | 'full';

export const DEFAULT_ALLOWED = ['git', 'npm', 'npx', 'node', 'python', 'pip', 'pytest', 'dotnet', 'cargo', 'go', 'tsc', 'dir', 'ls', 'cat', 'type', 'echo', 'get-childitem', 'get-content', 'select-string'];

/** Operators and constructs that start or hide another command. A command with one is refused in allow-list mode. */
const HIDDEN_COMMAND = /(`|\$\(|\binvoke-expression\b|\biex\b|\bstart-process\b|\binvoke-command\b|&\s*[\w'"$]|[<>])/i;
const SEGMENT_SPLIT = /;|&&|\|\||\||\r?\n/;

export type ShellDecision = { allowed: true } | { allowed: false; reason: string };

/** Commands that ask Windows for administrator rights or another account. They are never allowed (audit AG-021). */
export function isElevatedShellCommand(command: string): boolean {
  const text = String(command ?? '');
  return /\b(?:runas|gsudo|sudo|psexec)\b|\b(?:start-process|saps|powershell|pwsh)\b[^;\n]*\b-verb\s+['"]?runas\b|\b-verb\s+['"]?runas\b|\bschtasks\b[^;\n]*\/ru\s+['"]?(?:system|nt authority\\system)\b/i.test(text);
}

/** Decides one command under a mode and an allow list. */
export function decideShell(mode: ShellMode, allowed: string[], command: string): ShellDecision {
  if (mode === 'deny') return { allowed: false, reason: 'Shell commands are turned off. Turn them on under Coding rules.' };
  if (isElevatedShellCommand(command)) return { allowed: false, reason: 'Elevated commands that ask for administrator rights or another account are not allowed. Run the step as the signed-in person, or ask the person to do it themselves.' };
  if (mode !== 'allowlist') return { allowed: true };
  if (HIDDEN_COMMAND.test(command)) return { allowed: false, reason: 'Allow-list mode does not run commands that chain, redirect, or start another command inside one.' };
  const list = new Set(allowed.map((a) => a.toLowerCase()));
  for (const part of command.split(SEGMENT_SPLIT)) {
    const program = part.trim().split(/\s+/)[0]?.replace(/^\.\\/, '').toLowerCase().replace(/\.(exe|cmd|bat)$/, '');
    if (!program) continue;
    if (!list.has(program)) return { allowed: false, reason: `"${program}" is not on the allow list. Add it under Coding rules, or switch the mode.` };
  }
  return { allowed: true };
}

interface ShellPolicyState {
  mode: ShellMode;
  allowed: string[];
  /** Folders commands may run in (and folders inside them). Empty: any folder. */
  folders: string[];
  setMode: (mode: ShellMode) => void;
  setAllowed: (allowed: string[]) => void;
  setFolders: (folders: string[]) => void;
}

/** Cleans a typed folder list: one per line or comma, trimmed, no trailing slash, no repeats. */
export function cleanFolders(folders: string[]): string[] {
  return [...new Set(folders.map((f) => f.trim().replace(/[\\/]+$/, '')).filter(Boolean))];
}

export const useShellPolicy = create<ShellPolicyState>()(persist((set) => ({
  mode: 'ask',
  allowed: DEFAULT_ALLOWED,
  folders: [],
  setMode: (mode) => set({ mode }),
  setFolders: (folders) => set({ folders: cleanFolders(folders) }),
  setAllowed: (allowed) => set({ allowed: [...new Set(allowed.map((a) => a.trim().toLowerCase()).filter(Boolean))] }),
}), { name: 'atlas-shell-policy', version: 1, storage: createJSONStorage(() => AsyncStorage) }));
