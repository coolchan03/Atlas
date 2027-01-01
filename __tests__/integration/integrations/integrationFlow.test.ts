/** End-to-end flow: marketplace catalog -> signed plugin install -> scoped secret -> hub integration -> audit and panel model. */
import { buildIntegrationHubPanelModel } from '../../../src/components/integrations/integrationPanelModel';
import { IntegrationHub } from '../../../src/integrations/hub/registry';
import { parseMarketplaceCatalog, installMarketplaceEntry } from '../../../src/plugins/marketplace';
import { MemoryPluginStorage, PluginRegistry } from '../../../src/plugins/registry';
import { MemorySecretStore, SecretsVault } from '../../../src/plugins/secrets';
import { approvalFor, baseManifest, marketplaceEntry, signerVerifier } from '../../unit/integrations/fixtures';

it('installs a catalog plugin, stores its secret separately, adds an integration and reflects both in the panel model', async () => {
  const catalog = parseMarketplaceCatalog({ entries: [
    { ...marketplaceEntry(), manifest: baseManifest({ permissions: ['network', 'secrets.write'], scopes: ['notes:read'] }) },
  ] });
  expect(catalog.entries).toHaveLength(1);
  const entry = catalog.entries[0];
  const registry = new PluginRegistry({ storage: new MemoryPluginStorage(), now: () => 100 });
  const blocked = await installMarketplaceEntry(entry, registry, { verifier: signerVerifier });
  expect(blocked).toMatchObject({ ok: false, code: 'consent-required' });
  const installed = await installMarketplaceEntry(entry, registry, { verifier: signerVerifier, approval: approvalFor(entry.manifest) });
  expect(installed.ok).toBe(true);
  if (!installed.ok) return;

  const vault = new SecretsVault(new MemorySecretStore());
  await vault.setSecret(entry.manifest.id, 'api-key', 'sk-live-plugin-secret');
  expect(await vault.missingSecrets(entry.manifest.id, entry.manifest)).toEqual([]);
  expect(JSON.stringify(registry.listInstalled())).not.toContain('sk-live-plugin-secret');

  const hub = new IntegrationHub({ now: () => 200 });
  const integration = hub.addIntegration({
    id: 'notes-webhook', kind: 'webhook', name: 'Notes webhook',
    config: { direction: 'both', path: '/hooks/notes', targetUrl: 'https://hooks.example.test', secretRef: 'webhook-key' },
  }, { approval: { permissions: ['webhook'], scopes: [] } });
  expect(integration.ok).toBe(true);
  if (!integration.ok) return;
  expect(integration.integration.config).toMatchObject({ secretRef: 'webhook-key' });
  expect(JSON.stringify(integration.integration)).not.toContain('sk-live-plugin-secret');

  hub.recordHealth('notes-webhook', true);
  hub.recordUsage('notes-webhook', { action: 'deliver', ok: true, detail: 'token=sk-hidden123456', durationMs: 8.4 });
  expect(JSON.stringify(hub.getUsage('notes-webhook'))).not.toContain('sk-hidden123456');

  const model = buildIntegrationHubPanelModel({
    installed: registry.listInstalled(), marketplace: [entry], integrations: hub.listIntegrations(),
  });
  expect(model.summary).toMatchObject({
    installedCount: 1, enabledPlugins: 1, verifiedPlugins: 1, unverifiedPlugins: 0, updatesAvailable: 0,
    marketplaceCount: 1, integrationCount: 1, connectedCount: 1, errorCount: 0,
  });
  expect(model.plugins[0]).toMatchObject({ id: 'acme.tools', trust: 'verified', updateAvailable: false });
  expect(model.marketplace[0]).toMatchObject({ state: 'installed', installedVersion: '1.0.0' });
  expect(model.kinds.find((row) => row.kind === 'webhook')).toMatchObject({ total: 1, connected: 1 });
  expect(model.integrations[0]).toMatchObject({ id: 'notes-webhook', statusLabel: 'Connected', approved: true, kindLabel: 'Webhook' });

  const v2 = { ...entry, manifest: baseManifest({ version: '2.0.0', permissions: ['network', 'secrets.write', 'files.write'], scopes: ['notes:read'] }) };
  const needsNewConsent = await installMarketplaceEntry(v2, registry, { verifier: signerVerifier, approval: { permissions: [], scopes: [] } });
  expect(needsNewConsent).toMatchObject({ ok: false, code: 'consent-required' });
  const updated = await installMarketplaceEntry(v2, registry, { verifier: signerVerifier, approval: { permissions: ['files.write'], scopes: [] } });
  expect(updated.ok).toBe(true);
  if (updated.ok) expect(buildIntegrationHubPanelModel({ installed: registry.listInstalled(), marketplace: [v2] }).marketplace[0].state).toBe('installed');
});
