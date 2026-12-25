/** Connected Projects host bridge on Windows: lists, saves and removes protected projects through the host only. */
import { connectedProjectAudit, connectedProjectsAvailable, listConnectedProjects, localOcrReadiness, provisionLocalOcr, removeConnectedProject, saveConnectedProject } from '../../../src/windowsHost/connectedProjects';

const host = globalThis as { atlasHost?: unknown };
const calls: Array<[string, any]> = [];
let replies: Record<string, any> = {};

beforeEach(() => {
  calls.length = 0;
  replies = {};
  host.atlasHost = { ext: async (name: string, req: any) => { calls.push([name, req]); return replies[name]; } };
});
afterAll(() => { delete host.atlasHost; });

it('is unavailable off Windows and available through the host extras', () => {
  expect(connectedProjectsAvailable()).toBe(true);
  delete host.atlasHost;
  expect(connectedProjectsAvailable()).toBe(false);
});

it('lists, saves and removes a protected project without sending secrets into audit data', async () => {
  replies['connected:list'] = [{ id: 'aera', name: 'Aera Client', kind: 'aera', root: 'C:\\Clients\\Aera', protected: true }];
  expect(await listConnectedProjects()).toHaveLength(1);
  replies['connected:save'] = { project: { id: 'taxora', name: 'Taxora', kind: 'taxora', root: 'C:\\Clients\\Taxora', protected: true } };
  const saved = await saveConnectedProject({ id: 'taxora', name: 'Taxora', kind: 'taxora', root: 'C:\\Clients\\Taxora' });
  expect(saved.id).toBe('taxora');
  expect(calls[1]).toEqual(['connected:save', { id: 'taxora', name: 'Taxora', kind: 'taxora', root: 'C:\\Clients\\Taxora' }]);
  await expect(saveConnectedProject({ id: '', name: 'x', kind: 'aera', root: '' })).rejects.toThrow(/needs an id/);
  replies['connected:remove'] = { removed: true };
  expect(await removeConnectedProject('taxora')).toBe(true);
  replies['connected:audit'] = [{ at: '2026-12-25T00:00:00.000Z', principal: 'agent', client: 'mcp', workspaceId: 'aera', tool: 'mcp:get_context', contentHash: 'abc', decision: 'allow' }];
  const audit = await connectedProjectAudit();
  expect(audit[0]).toMatchObject({ workspaceId: 'aera', decision: 'allow' });
  expect(JSON.stringify(audit)).not.toMatch(/password|token/i);
});

it('asks for explicit consent before provisioning local OCR and passes the honest readiness result', async () => {
  replies['ocr:provision'] = { ok: true, cached: false };
  await provisionLocalOcr('local-ocr-en', false);
  expect(calls[0]).toEqual(['ocr:provision', { consent: false, engine: 'local-ocr-en' }]);
  replies['ocr:provisioning'] = { ready: false, source: 'none', error: 'No signed local OCR package is bundled with this build.' };
  const readiness = await localOcrReadiness('en-US');
  expect(readiness.ready).toBe(false);
  expect(readiness.error).toMatch(/No signed local OCR package/);
});
