/** Audit H15: a backup from a fresh install restores every part without silent loss, and secrets never enter it. */
import { installNativeBoundary } from '../harness/nativeBoundary';
import { EXCLUDED_BACKUP_KEYS, sanitizeBackupValue } from '../../src/atlasTools/backupKeys';

function loadRestore() {
  jest.resetModules();
  installNativeBoundary({ fs: true });
  return require('../../src/atlasTools/backupRestoreTest') as typeof import('../../src/atlasTools/backupRestoreTest');
}

const store = (state: object) => JSON.stringify({ state, version: 0 });
const documentFile = {
  projectId: 'p1', name: 'bank-statement.pdf', size: 3, enabled: true, createdAt: '2026-01-01T00:00:00.000Z',
  base64: 'YWJj', chunks: [{ content: 'Bank statement text', position: 0 }],
};
const items = {
  'local-llm-chat-storage': store({ conversations: [{ id: 'c1', title: 'Tax 2026', messages: [{ id: 'm1', content: 'hi' }] }] }),
  'local-llm-project-storage': store({ projects: [{ id: 'p1', name: 'Business' }, { id: 'p2', name: 'Acme Ltd', parentId: 'p1' }] }),
  'atlas-agent-storage': store({ agents: [{ id: 'accountant', name: 'Accountant' }] }),
  'atlas-skills': store({ skills: [{ name: 'openaccountant-tax-prep' }] }),
  'local-llm-app-storage': store({ settings: { userName: 'Sam', theme: 'dark' } }),
  'atlas-about-me': store({ about: { name: 'Sam' }, memories: ['Prefers simple English'] }),
};

describe('backup restore round trip (audit H15)', () => {
  it('opens chats, projects, agents, skills and settings from one archive on a fresh install', () => {
    const { testRestore } = loadRestore();
    const result = testRestore({ version: 2, items, projectFiles: [documentFile] });
    expect(result.ok).toBe(true);
    expect(result.failures).toEqual([]);
    expect(result.opened.sort()).toEqual(Object.keys(items).sort());
    expect(result.opened).toContain('atlas-skills');
    expect(result.opened).toContain('atlas-agent-storage');
  });

  it('reports a damaged or incomplete archive and refuses files for a missing project', () => {
    const { testRestore, formatRestoreTest } = loadRestore();
    expect(testRestore({ version: 2, items: {} }).ok).toBe(false);
    const damaged = testRestore({ version: 2, items: { ...items, 'local-llm-chat-storage': '{broken' } });
    expect(damaged.ok).toBe(false);
    expect(damaged.failures.join(' ')).toContain('damaged');
    const missingList = testRestore({ version: 2, items: { ...items, 'local-llm-project-storage': store({ projects: 'not-a-list' }) } });
    expect(missingList.ok).toBe(false);
    const strayFile = testRestore({ version: 2, items, projectFiles: [{ ...documentFile, projectId: 'not-in-backup' }] });
    expect(strayFile.ok).toBe(false);
    expect(strayFile.failures.join(' ')).toContain('Project documents do not open');
    expect(formatRestoreTest(strayFile)).toContain('Restore test failed');
    expect(formatRestoreTest(testRestore({ version: 2, items, projectFiles: [] }))).toContain('Restore test passed');
  });

  it('strips credentials from exported values but keeps token-count settings', () => {
    const raw = store({
      settings: { userName: 'Sam', apiKey: 'secret-key', token: 'tok', password: 'pw', maxTokens: 2048, contextTokens: 4096 },
      nested: [{ clientSecret: 'cs', safe: 1 }], remoteToken: 'r',
    });
    const clean = JSON.parse(sanitizeBackupValue(raw) ?? '{}');
    expect(clean.state.settings).toEqual({ userName: 'Sam', maxTokens: 2048, contextTokens: 4096 });
    expect(clean.state.nested).toEqual([{ safe: 1 }]);
    expect(clean.state.remoteToken).toBeUndefined();
    expect(sanitizeBackupValue('not json')).toBeNull();
    expect(EXCLUDED_BACKUP_KEYS.test('atlas-auth-state')).toBe(true);
    expect(EXCLUDED_BACKUP_KEYS.test('my-api-key-store')).toBe(true);
    expect(EXCLUDED_BACKUP_KEYS.test('atlas-search-settings')).toBe(true);
    expect(EXCLUDED_BACKUP_KEYS.test('atlas-goals')).toBe(false);
  });
});
