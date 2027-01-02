/** A new persisted store cannot be forgotten: it is backed up, synced by its own code, or listed with the reason it is left out. */
import fs from 'fs';
import path from 'path';
import { RESTORABLE_STORE_KEYS, NOT_BACKED_UP } from '../../src/atlasTools/backupKeys';
import { persistedStoreKeys } from '../../src/atlasTools/storeRegistry';
import { keyInBackupScope } from '../../src/atlasTools/backupScopes';
import { describeBackup } from '../../src/atlasTools/backupSummary';

function sources(dir: string, out: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) sources(p, out); else if (/\.tsx?$/.test(e.name)) out.push(p);
  }
  return out;
}

it('every persisted store is backed up or has a reason it is not', () => {
  const keys = new Set<string>();
  for (const file of sources(path.join(__dirname, '../../src'))) {
    for (const m of fs.readFileSync(file, 'utf8').matchAll(/name:\s*'((?:atlas|atlantis)-[a-z0-9-]+|remote-servers)'/g)) keys.add(m[1]);
  }
  const missing = [...keys].filter((k) => !RESTORABLE_STORE_KEYS.has(k) && !(k in NOT_BACKED_UP));
  expect(missing).toEqual([]);
});

it('every backed-up store can be loaded into the running app after a restore', () => {
  const registry = new Set(persistedStoreKeys());
  const own = new Set(['local-llm-chat-storage', 'local-llm-project-storage']);
  expect([...RESTORABLE_STORE_KEYS].filter((k) => !registry.has(k) && !own.has(k))).toEqual([]);
});

it('gives every saved store its own name, so none overwrites another', () => {
  const names = sources(path.join(__dirname, '../../src')).flatMap((file) =>
    [...fs.readFileSync(file, 'utf8').matchAll(/\bname: '((?:atlas|local-llm)-[\w-]+)',[^}]{0,120}?createJSONStorage/g)].map((m) => m[1]));
  expect(names.length).toBeGreaterThan(20);
  expect(names.filter((n, i) => names.indexOf(n) !== i)).toEqual([]);
});

it('never backs up or restores machine-specific writable roots', () => {
  const roots = JSON.stringify({ state: { rootsByScope: { default: ['C:/Users/Sam/Projects'] } }, version: 0 });
  expect(RESTORABLE_STORE_KEYS.has('atlas-writable-roots')).toBe(false);
  expect(NOT_BACKED_UP['atlas-writable-roots']).toMatch(/writable|paths/i);
  expect(keyInBackupScope('atlas-writable-roots')).toBe(false);
  for (const scope of ['preferences', 'prompts', 'personal'] as const) {
    expect(keyInBackupScope('atlas-writable-roots', scope)).toBe(false);
  }
  const report = describeBackup({ version: 2, items: { 'atlas-writable-roots': roots } });
  expect(report.skipped).toContain('atlas-writable-roots');
  expect(report.restorable).toBe(0);
  expect(report.problems).toContain('Nothing in this file can be restored.');
});
