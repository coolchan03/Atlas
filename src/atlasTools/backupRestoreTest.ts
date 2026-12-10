/**
 * Restore test: rebuilds a backup in a scratch copy (plain objects in memory, never AsyncStorage or the
 * document index) and reports whether every part and project document would open. Changes nothing on the phone.
 */
import { RESTORABLE_STORE_KEYS, EXCLUDED_BACKUP_KEYS } from './backupKeys';
import { validateProjectFiles } from './projectBackupFiles';
import type { ProjectBackupFile } from './projectBackupFiles';

export interface RestoreTestResult { ok: boolean; opened: string[]; failures: string[] }

interface ScratchBackup {
  version?: number;
  scope?: unknown;
  items?: Record<string, unknown>;
  projectFiles?: ProjectBackupFile[];
}

/** Collections that must be arrays for the app to use the store after a restore. */
const COLLECTIONS: Record<string, string> = {
  'local-llm-chat-storage': 'conversations',
  'local-llm-project-storage': 'projects',
};

function openPart(key: string, raw: string): { state: Record<string, unknown> } | string {
  let parsed: any;
  try { parsed = JSON.parse(raw); } catch { return `${key} could not be opened: it is damaged (not valid JSON).`; }
  if (!parsed || typeof parsed.state !== 'object' || parsed.state === null) return `${key} could not be opened: it has no saved state.`;
  const collection = COLLECTIONS[key];
  if (collection && !Array.isArray(parsed.state[collection])) return `${key} could not be opened: its ${collection} list is missing.`;
  return { state: parsed.state };
}

/** Opens every restorable part in a scratch copy and checks the project documents against the manifest. */
export function testRestore(data: ScratchBackup): RestoreTestResult {
  const opened: string[] = [];
  const failures: string[] = [];
  const projectIds: string[] = [];
  for (const [key, value] of Object.entries(data.items ?? {})) {
    if (!RESTORABLE_STORE_KEYS.has(key) || EXCLUDED_BACKUP_KEYS.test(key) || typeof value !== 'string') continue;
    const result = openPart(key, value);
    if (typeof result === 'string') { failures.push(result); continue; }
    opened.push(key);
    if (key === 'local-llm-project-storage' && Array.isArray(result.state.projects)) {
      for (const p of result.state.projects as Array<{ id?: unknown }>) if (typeof p?.id === 'string') projectIds.push(p.id);
    }
  }
  if (!opened.length) failures.push('Nothing in this file can be opened.');
  if (data.version === 2 && !data.scope && data.items) {
    try { validateProjectFiles(data.projectFiles ?? [], projectIds); }
    catch (e: any) { failures.push(`Project documents do not open: ${e?.message ?? 'the manifest is damaged'}`); }
  }
  return { ok: failures.length === 0, opened, failures };
}

export function formatRestoreTest(r: RestoreTestResult): string {
  if (r.ok) return `Restore test passed: all ${r.opened.length} parts open in a scratch copy.`;
  return ['Restore test failed. The backup would not restore cleanly:', ...r.failures.map((f) => `- ${f}`)].join('\n');
}
