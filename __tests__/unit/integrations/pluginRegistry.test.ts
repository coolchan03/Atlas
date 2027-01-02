import { normalizeAdminPolicy } from '../../../src/admin/policy';
import { MemoryPluginStorage, PluginRegistry } from '../../../src/plugins/registry';
import { MemorySecretStore, SecretsVault } from '../../../src/plugins/secrets';
import { approvalFor, baseManifest, signerVerifier } from './fixtures';

const signedOptions = { verifier: signerVerifier };

function registry(now = 1000) {
  const storage = new MemoryPluginStorage();
  return { storage, reg: new PluginRegistry({ storage, now: () => now }) };
}

describe('plugin registry', () => {
  it('installs only valid, signed and approved plugins and records the real trust state', async () => {
    const { reg } = registry();
    const manifest = baseManifest();
    const noConsent = await reg.installPlugin(manifest, signedOptions);
    expect(noConsent).toMatchObject({ ok: false, code: 'consent-required' });
    if (!noConsent.ok) expect(noConsent.consent).toEqual({ addedPermissions: ['network'], removedPermissions: [], addedScopes: ['notes:read'], removedScopes: [], requiresConsent: true });

    const unsigned = await reg.installPlugin({ ...manifest, signature: undefined }, { ...signedOptions, approval: approvalFor(manifest) });
    expect(unsigned).toMatchObject({ ok: false, code: 'rejected' });

    const invalid = await reg.installPlugin({ ...manifest, version: 'bad' }, signedOptions);
    expect(invalid).toMatchObject({ ok: false, code: 'invalid' });

    const ok = await reg.installPlugin(manifest, { ...signedOptions, approval: approvalFor(manifest) });
    expect(ok.ok).toBe(true);
    if (!ok.ok) return;
    expect(ok.plugin).toMatchObject({ trust: 'verified', signer: 'Acme Publisher', enabled: true, settings: { endpoint: 'https://example.test' }, userData: {} });
    expect(reg.listInstalled().map((p) => p.manifest.id)).toEqual(['acme.tools']);

    const duplicate = await reg.installPlugin(manifest, { ...signedOptions, approval: approvalFor(manifest) });
    expect(duplicate).toMatchObject({ ok: false, code: 'exists' });
  });

  it('allows an unsigned plugin only when signatures are not required and marks it unverified', async () => {
    const { reg } = registry();
    const manifest = baseManifest({ signature: undefined });
    const result = await reg.installPlugin(manifest, { requireSignature: false, approval: approvalFor(manifest) });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.plugin.trust).toBe('unverified');
  });

  it('updates only to a newer signed version, re-consents new permissions and keeps user data', async () => {
    const { reg, storage } = registry(1000);
    const v1 = baseManifest({ settings: [
      { key: 'endpoint', label: 'Endpoint', type: 'string', default: 'https://v1.test' },
      { key: 'removed', label: 'Removed', type: 'string', default: 'old' },
    ] });
    const installed = await reg.installPlugin(v1, { ...signedOptions, approval: approvalFor(v1) });
    expect(installed.ok).toBe(true);
    await reg.setUserData(v1.id, { draft: 'keep me', nested: { count: 2 } });
    expect(reg.get(v1.id)?.settings).toEqual({ endpoint: 'https://v1.test', removed: 'old' });

    const v2 = baseManifest({ version: '1.1.0', permissions: ['network', 'files.write'], scopes: ['notes:read'], settings: [
      { key: 'endpoint', label: 'Endpoint', type: 'string', default: 'https://v2.test' },
      { key: 'fresh', label: 'Fresh', type: 'boolean', default: true },
    ] });
    const sameVersion = await reg.updatePlugin(v1, { ...signedOptions, approval: approvalFor(v1) });
    expect(sameVersion).toMatchObject({ ok: false, code: 'update-not-newer' });

    const blocked = await reg.updatePlugin(v2, { ...signedOptions, approval: { permissions: ['network'], scopes: ['notes:read'] } });
    expect(blocked).toMatchObject({ ok: false, code: 'consent-required' });
    if (!blocked.ok) expect(blocked.consent?.addedPermissions).toEqual(['files.write']);

    const updated = await reg.updatePlugin(v2, { ...signedOptions, approval: { permissions: ['files.write'], scopes: [] } });
    expect(updated.ok).toBe(true);
    if (!updated.ok) return;
    expect(updated.plugin.manifest.version).toBe('1.1.0');
    expect(updated.plugin.grantedPermissions).toEqual(['network', 'files.write']);
    expect(updated.plugin.userData).toEqual({ draft: 'keep me', nested: { count: 2 } });
    expect(updated.plugin.settings).toEqual({ endpoint: 'https://v1.test', fresh: true });
    expect(updated.plugin.previous?.manifest.version).toBe('1.0.0');
    expect(storage.state?.[v1.id]?.userData).toEqual({ draft: 'keep me', nested: { count: 2 } });
  });

  it('rolls back a version, asks for consent if permissions come back, and preserves user data', async () => {
    const { reg } = registry();
    const v1 = baseManifest({ permissions: ['network', 'files.write'], scopes: [] });
    await reg.installPlugin(v1, { ...signedOptions, approval: approvalFor(v1) });
    const v2 = baseManifest({ version: '2.0.0', permissions: ['network'], scopes: [] });
    const updated = await reg.updatePlugin(v2, { ...signedOptions, approval: { permissions: [], scopes: [] } });
    expect(updated.ok).toBe(true);
    await reg.setUserData(v1.id, { note: 'survives rollback' });
    const noPreviousBase = await reg.rollbackPlugin('missing.plugin');
    expect(noPreviousBase).toMatchObject({ ok: false, code: 'not-found' });

    const needsConsent = await reg.rollbackPlugin(v1.id);
    expect(needsConsent).toMatchObject({ ok: false, code: 'consent-required' });
    if (!needsConsent.ok) expect(needsConsent.consent?.addedPermissions).toEqual(['files.write']);
    const rolled = await reg.rollbackPlugin(v1.id, { approval: { permissions: ['files.write'] } });
    expect(rolled.ok).toBe(true);
    if (!rolled.ok) return;
    expect(rolled.plugin.manifest.version).toBe('1.0.0');
    expect(rolled.plugin.userData).toEqual({ note: 'survives rollback' });
    expect(rolled.plugin.previous).toBeUndefined();
    const again = await reg.rollbackPlugin(v1.id);
    expect(again).toMatchObject({ ok: false, code: 'no-previous' });
  });

  it('rolls back without new consent when the previous version asks for fewer permissions', async () => {
    const { reg } = registry();
    const v1 = baseManifest({ permissions: ['network'], scopes: [] });
    await reg.installPlugin(v1, { ...signedOptions, approval: approvalFor(v1) });
    const v2 = baseManifest({ version: '1.2.0', permissions: ['network', 'files.read'], scopes: [] });
    await reg.updatePlugin(v2, { ...signedOptions, approval: { permissions: ['files.read'], scopes: [] } });
    const rolled = await reg.rollbackPlugin(v1.id);
    expect(rolled.ok).toBe(true);
    if (rolled.ok) expect(rolled.plugin.grantedPermissions).toEqual(['network']);
  });

  it('keeps settings compatible on update and toggles, uninstalls and reloads state', async () => {
    const { reg, storage } = registry();
    const v1 = baseManifest({ settings: [
      { key: 'mode', label: 'Mode', type: 'select', options: ['a', 'b'], default: 'a' },
      { key: 'count', label: 'Count', type: 'number', default: 2 },
    ] });
    await reg.installPlugin(v1, { ...signedOptions, approval: approvalFor(v1) });
    expect(await reg.setEnabled(v1.id, false)).toBe(true);
    expect(await reg.setEnabled('missing', true)).toBe(false);
    expect(reg.get(v1.id)?.enabled).toBe(false);

    const v2 = baseManifest({ version: '1.0.1', settings: [
      { key: 'mode', label: 'Mode', type: 'select', options: ['b', 'c'], default: 'c' },
      { key: 'count', label: 'Count', type: 'number', default: 5 },
    ] });
    // Existing 'a' is no longer a valid option, so the new default is used.
    const updated = await reg.updatePlugin(v2, { ...signedOptions, approval: { permissions: [], scopes: [] } });
    expect(updated.ok).toBe(true);
    if (updated.ok) expect(updated.plugin.settings).toEqual({ mode: 'c', count: 2 });

    const reloaded = new PluginRegistry({ storage });
    await reloaded.load();
    expect(reloaded.listInstalled()).toHaveLength(1);
    expect(reloaded.get(v1.id)?.manifest.version).toBe('1.0.1');

    expect(await reg.uninstallPlugin('missing')).toMatchObject({ ok: false, code: 'not-found' });
    expect(await reg.uninstallPlugin(v1.id)).toEqual({ ok: true });
    expect(reg.get(v1.id)).toBeUndefined();
    expect(storage.state).toEqual({});
  });

  it('removes all plugin secrets on uninstall and keeps the plugin when secure cleanup fails', async () => {
    const store = new MemorySecretStore();
    const vault = new SecretsVault(store);
    const reg = new PluginRegistry({ storage: new MemoryPluginStorage(), secrets: vault });
    const manifest = baseManifest({ secrets: [{ key: 'api-key', label: 'API key', required: true }, { key: 'second-key', label: 'Second' }] });
    await vault.setSecret(manifest.id, 'api-key', 'one');
    await vault.setSecret(manifest.id, 'second-key', 'two');
    await vault.setSecret('other.plugin', 'api-key', 'keep');
    expect((await reg.installPlugin(manifest, { ...signedOptions, approval: approvalFor(manifest) })).ok).toBe(true);
    expect(await reg.uninstallPlugin(manifest.id)).toEqual({ ok: true });
    expect(await vault.hasSecret(manifest.id, 'api-key')).toBe(false);
    expect(await vault.hasSecret(manifest.id, 'second-key')).toBe(false);
    expect(await vault.getSecret('other.plugin', 'api-key')).toBe('keep');

    const failing = new PluginRegistry({
      storage: new MemoryPluginStorage(),
      secrets: { removePluginSecrets: async () => { throw new Error('keychain locked'); } },
    });
    await failing.installPlugin(manifest, { ...signedOptions, approval: approvalFor(manifest) });
    expect(await failing.uninstallPlugin(manifest.id)).toMatchObject({ ok: false, code: 'secret-cleanup-failed' });
    expect(failing.get(manifest.id)).toBeDefined();
  });

  it('enforces admin policy on install and update, including declared tools', async () => {
    const policy = normalizeAdminPolicy({ blockedTools: ['acme.tools', 'acme_search'] });
    const reg = new PluginRegistry({ storage: new MemoryPluginStorage(), policy, trustedKeys: {} });
    const manifest = baseManifest();
    expect(await reg.installPlugin(manifest, { ...signedOptions, approval: approvalFor(manifest) })).toMatchObject({ ok: false, code: 'policy-denied' });
    expect(reg.listInstalled()).toEqual([]);

    const onlyToolBlocked = normalizeAdminPolicy({ allowedTools: ['other_tool'] });
    const reg2 = new PluginRegistry({ storage: new MemoryPluginStorage(), getPolicy: () => onlyToolBlocked });
    expect(await reg2.installPlugin(manifest, { ...signedOptions, approval: approvalFor(manifest) })).toMatchObject({ ok: false, code: 'policy-denied' });

    const offline = normalizeAdminPolicy({ offlineOnly: true });
    const reg3 = new PluginRegistry({ storage: new MemoryPluginStorage(), policy: offline });
    expect(await reg3.installPlugin(manifest, { ...signedOptions, approval: approvalFor(manifest) })).toMatchObject({ ok: false, code: 'policy-denied' });

    let current = normalizeAdminPolicy({});
    const reg4 = new PluginRegistry({ storage: new MemoryPluginStorage(), getPolicy: () => current });
    expect((await reg4.installPlugin(manifest, { ...signedOptions, approval: approvalFor(manifest) })).ok).toBe(true);
    current = normalizeAdminPolicy({ blockedTools: ['acme.tools'] });
    expect(await reg4.updatePlugin(baseManifest({ version: '2.0.0' }), { ...signedOptions, approval: { permissions: [], scopes: [] } })).toMatchObject({ ok: false, code: 'policy-denied' });
  });

  it('rejects bad signatures on update and missing plugin updates', async () => {
    const { reg } = registry();
    expect(await reg.updatePlugin(baseManifest(), signedOptions)).toMatchObject({ ok: false, code: 'not-found' });
    const v1 = baseManifest();
    await reg.installPlugin(v1, { ...signedOptions, approval: approvalFor(v1) });
    const badSignature = baseManifest({ version: '2.0.0', signature: { algorithm: 'ed25519', keyId: 'other', signature: 'x' } });
    const rejected = await reg.updatePlugin(badSignature, { ...signedOptions, approval: { permissions: [], scopes: [] } });
    expect(rejected).toMatchObject({ ok: false, code: 'rejected' });
    const invalid = await reg.updatePlugin({ ...baseManifest({ version: '2.0.0' }), name: '' }, signedOptions);
    expect(invalid).toMatchObject({ ok: false, code: 'invalid' });
  });
});
