import {
  DEFAULT_MARKETPLACE_CATALOG, fetchMarketplaceCatalog, installMarketplaceEntry, marketplaceEntriesFor,
  parseMarketplaceCatalog, summarizeMarketplaceEntry,
} from '../../../src/plugins/marketplace';
import { MemoryPluginStorage, PluginRegistry } from '../../../src/plugins/registry';
import type { InstalledPlugin } from '../../../src/plugins/types';
import { approvalFor, baseManifest, marketplaceEntry, signerVerifier } from './fixtures';

function registry() {
  return new PluginRegistry({ storage: new MemoryPluginStorage(), now: () => 10 });
}

describe('marketplace catalog parsing', () => {
  it('parses entries, rejects invalid ones and skips duplicate ids', () => {
    const valid = marketplaceEntry();
    const raw = { plugins: [
      { ...valid, extra: 'ignored' },
      { ...valid },
      { ...baseManifest({ id: 'Bad Id' }), category: 'bad' },
      { ...baseManifest({ id: 'second.tool', name: 'Second' }), source: 'builtin', category: '', tags: [' a ', 'a', ''] },
    ] };
    const catalog = parseMarketplaceCatalog(raw);
    expect(catalog.entries.map((entry) => entry.manifest.id)).toEqual(['acme.tools', 'second.tool']);
    expect(catalog.entries[0].category).toBe('notes');
    expect(catalog.entries[0].source).toBe('local');
    expect(catalog.entries[1]).toMatchObject({ category: 'uncategorized', source: 'builtin', tags: ['a'] });
    expect(catalog.rejected).toHaveLength(1);
    expect(catalog.warnings.join(' ')).toContain('Duplicate listing skipped: acme.tools');
    expect(catalog.warnings.join(' ')).toContain('1 marketplace entry was skipped');
    expect(parseMarketplaceCatalog('not a catalog')).toEqual({ entries: [], rejected: [], warnings: ['The marketplace catalog must be a list of plugins.'] });
    expect(DEFAULT_MARKETPLACE_CATALOG).toEqual([]);
  });

  it('normalizes optional metadata and drops unsafe homepage links', () => {
    const entry = marketplaceEntry({
      author: ' A '.repeat(100), homepage: 'ftp://unsafe', publishedAt: '2027-01-01T00:00:00.000Z', packageBytes: 'bytes',
    });
    const catalog = parseMarketplaceCatalog([entry]);
    expect(catalog.entries[0].homepage).toBeUndefined();
    expect(catalog.entries[0].author?.length).toBeLessThanOrEqual(80);
    expect(catalog.entries[0].packageBytes).toBe('bytes');
    expect(catalog.entries[0].publishedAt).toBe('2027-01-01T00:00:00.000Z');
    expect(parseMarketplaceCatalog({ entries: [{ ...marketplaceEntry(), source: 'remote', homepage: 'https://example.test' }] }).entries[0]).toMatchObject({ source: 'remote', homepage: 'https://example.test' });
  });
});

describe('marketplace search and states', () => {
  it('filters by query, category, kind and source', () => {
    const notes = marketplaceEntry();
    const slack = marketplaceEntry({
      manifest: baseManifest({ id: 'slack.channel', name: 'Slack Bridge', description: 'Talk to Slack channels', kind: 'channel', permissions: ['network'], scopes: [] }),
      category: 'chat', source: 'remote', author: 'Other', tags: ['team', 'messages'],
    });
    const entries = [notes, slack];
    expect(marketplaceEntriesFor(entries, [], { query: 'slack messages' }).map((e) => e.id)).toEqual(['slack.channel']);
    expect(marketplaceEntriesFor(entries, [], { category: 'NOTES' }).map((e) => e.id)).toEqual(['acme.tools']);
    expect(marketplaceEntriesFor(entries, [], { kind: 'channel' }).map((e) => e.id)).toEqual(['slack.channel']);
    expect(marketplaceEntriesFor(entries, [], { source: 'remote' }).map((e) => e.id)).toEqual(['slack.channel']);
    expect(marketplaceEntriesFor(entries, [], { query: 'missing' })).toEqual([]);
  });

  it('shows installed, update-available and not-installed states with trust and permission summaries', () => {
    const entry = marketplaceEntry();
    const summary = summarizeMarketplaceEntry(entry);
    expect(summary).toMatchObject({
      id: 'acme.tools', state: 'not-installed', signed: true, secretCount: 1, toolCount: 1, eventCount: 1,
      permissionLine: 'Permission: network · Scope: notes:read',
    });
    expect(summary.trustNote).toContain('Signature present');
    expect(summarizeMarketplaceEntry({ ...entry, manifest: baseManifest({ signature: undefined }) }).trustNote).toContain('Unsigned package');

    const installed: InstalledPlugin = {
      manifest: baseManifest({ version: '1.0.0' }), installedAt: 1, updatedAt: 1, trust: 'verified',
      enabled: true, grantedPermissions: ['network'], grantedScopes: ['notes:read'], settings: {}, userData: {},
    };
    expect(marketplaceEntriesFor([{ ...entry, manifest: baseManifest({ version: '1.0.0' }) }], [installed])[0]).toMatchObject({
      state: 'installed', installedVersion: '1.0.0', enabled: true,
    });
    expect(marketplaceEntriesFor([entry], [installed])[0]).toMatchObject({ state: 'installed' });
    expect(marketplaceEntriesFor([{ ...entry, manifest: baseManifest({ version: '2.0.0' }) }], [installed])[0]).toMatchObject({
      state: 'update-available', installedVersion: '1.0.0',
    });
    expect(marketplaceEntriesFor([entry], [{ ...installed, enabled: false }])[0]).toMatchObject({ state: 'installed', enabled: false });
  });
});

describe('marketplace fetching and installation', () => {
  it('fetches a remote catalog with an injectable fetch and reports failures plainly', async () => {
    const fetcher = jest.fn(async () => ({ ok: true, status: 200, json: async () => [marketplaceEntry()] }));
    const catalog = await fetchMarketplaceCatalog('https://market.example/catalog.json', fetcher);
    expect(catalog.entries[0].source).toBe('remote');
    expect(fetcher).toHaveBeenCalledWith('https://market.example/catalog.json', { headers: { accept: 'application/json' } });

    await expect(fetchMarketplaceCatalog('ftp://bad', fetcher)).rejects.toThrow('must start with https://');
    await expect(fetchMarketplaceCatalog('https://x.test', async () => ({ ok: false, status: 503, json: async () => null }))).rejects.toThrow('HTTP 503');
    await expect(fetchMarketplaceCatalog('https://x.test', async () => { throw new Error('offline'); })).rejects.toThrow('Could not reach the marketplace: offline');
    await expect(fetchMarketplaceCatalog('https://x.test', async () => ({ ok: true, status: 200, json: async () => { throw new Error('bad'); } }))).rejects.toThrow('invalid JSON catalog');
  });

  it('installs and updates entries through the registry with consent and signature checks', async () => {
    const reg = registry();
    const v1 = marketplaceEntry();
    const noConsent = await installMarketplaceEntry(v1, reg, { verifier: signerVerifier });
    expect(noConsent).toMatchObject({ ok: false, code: 'consent-required' });
    const installed = await installMarketplaceEntry(v1, reg, { verifier: signerVerifier, approval: approvalFor(v1.manifest) });
    expect(installed.ok).toBe(true);
    const verify = jest.fn(() => ({ trusted: true, signer: 'Acme Publisher' }));
    const verifier = { verify };
    const v2 = marketplaceEntry({ manifest: baseManifest({ version: '2.0.0' }), packageBytes: 'new-bytes' });
    const updated = await installMarketplaceEntry(v2, reg, { verifier, approval: { permissions: [], scopes: [] } });
    expect(updated.ok).toBe(true);
    expect(verify).toHaveBeenCalledWith(expect.objectContaining({ packageBytes: 'new-bytes' }));
    if (updated.ok) expect(updated.plugin.manifest.version).toBe('2.0.0');
  });
});
