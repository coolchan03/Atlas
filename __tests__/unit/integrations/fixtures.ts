/** Shared fixtures for integration layer tests. No real secrets or network. */
import type { PluginConsentApproval } from '../../../src/plugins/manifest';
import type { MarketplaceEntry } from '../../../src/plugins/marketplace';
import type { PluginManifest } from '../../../src/plugins/types';

export function baseManifest(overrides: Partial<PluginManifest> = {}): PluginManifest {
  return {
    schemaVersion: 1,
    id: 'acme.tools',
    name: 'Acme Tools',
    version: '1.0.0',
    description: 'Small test tools.',
    kind: 'tool',
    permissions: ['network'],
    scopes: ['notes:read'],
    secrets: [{ key: 'api-key', label: 'API key', required: true }],
    tools: [{ name: 'acme_search', description: 'Search notes', inputSchema: { type: 'object', properties: { query: { type: 'string' } } } }],
    events: [{ name: 'acme_event' }],
    settings: [{ key: 'endpoint', label: 'Endpoint', type: 'string', default: 'https://example.test' }],
    signature: { algorithm: 'ed25519', keyId: 'test-key', signature: 'signed-bytes' },
    ...overrides,
  };
}

export const signerVerifier = {
  verify: jest.fn(({ signature }: { signature: { keyId: string } }) => (
    signature.keyId === 'test-key'
      ? { trusted: true, signer: 'Acme Publisher' }
      : { trusted: false, reason: 'Unknown signer key.' }
  )),
};

export function approvalFor(manifest: PluginManifest): PluginConsentApproval {
  return { permissions: [...manifest.permissions], scopes: [...manifest.scopes] };
}

export function marketplaceEntry(overrides: Partial<MarketplaceEntry> = {}): MarketplaceEntry {
  const manifest = overrides.manifest ?? baseManifest();
  return {
    manifest,
    category: 'notes',
    source: 'local',
    author: 'Acme',
    tags: ['notes', 'search'],
    ...overrides,
  };
}
