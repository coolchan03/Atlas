import { compareSemver, isValidSemver, parseSemver } from '../../../src/plugins/semver';
import { diffPluginConsent, hasPluginConsent, manifestPermissionLabels, validatePluginManifest } from '../../../src/plugins/manifest';
import { trustSummary, verifyPluginSignature } from '../../../src/plugins/verifier';
import { baseManifest, signerVerifier } from './fixtures';

describe('semver', () => {
  it('parses and orders releases, prereleases and build metadata', () => {
    expect(parseSemver('1.2.3')?.major).toBe(1);
    expect(isValidSemver('1.2.3-beta.1+build.7')).toBe(true);
    expect(isValidSemver('1.2')).toBe(false);
    expect(isValidSemver('01.2.3')).toBe(true);
    expect(parseSemver('1.2.3-01')).toBeNull();
    expect(compareSemver('1.2.3', '1.2.4')).toBe(-1);
    expect(compareSemver('2.0.0', '1.99.99')).toBe(1);
    expect(compareSemver('1.2.3', '1.2.3+build')).toBe(0);
    expect(compareSemver('1.2.3-alpha', '1.2.3')).toBe(-1);
    expect(compareSemver('1.2.3-alpha.2', '1.2.3-alpha.10')).toBe(-1);
    expect(compareSemver('1.2.3-beta', '1.2.3-alpha')).toBe(1);
    expect(compareSemver('1.2.3-alpha.1', '1.2.3-alpha')).toBe(1);
    expect(() => compareSemver('bad', '1.0.0')).toThrow('Invalid version');
    expect(() => compareSemver('1.0.0', 'bad')).toThrow('Invalid version');
  });
});

describe('plugin manifest validation', () => {
  it('normalizes a valid manifest and strips unknown fields', () => {
    const raw = { ...baseManifest(), unknownField: 'ignored', extra: 42 };
    const result = validatePluginManifest(raw);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.manifest.id).toBe('acme.tools');
    expect(result.manifest.secrets[0]).toEqual({ key: 'api-key', label: 'API key', required: true });
    expect(result.manifest.tools[0].name).toBe('acme_search');
    expect((result.manifest as unknown as Record<string, unknown>).unknownField).toBeUndefined();
    expect(manifestPermissionLabels(result.manifest)).toEqual(['Permission: network', 'Scope: notes:read']);
  });

  it('rejects invalid ids, versions, permissions, duplicates and embedded secret values', () => {
    const badId = validatePluginManifest({ ...baseManifest(), id: 'Bad Id' });
    expect(badId.ok).toBe(false);
    const badVersion = validatePluginManifest({ ...baseManifest(), version: '1.2' });
    expect(badVersion.ok).toBe(false);
    const badPermission = validatePluginManifest({ ...baseManifest(), permissions: ['network', 'root.everything'] });
    expect(badPermission.ok).toBe(false);
    if (!badPermission.ok) expect(badPermission.errors.join(' ')).toContain('Unknown permission');
    const duplicatePermission = validatePluginManifest({ ...baseManifest(), permissions: ['network', 'network'] });
    expect(duplicatePermission.ok).toBe(false);
    const duplicateScope = validatePluginManifest({ ...baseManifest(), scopes: ['notes:read', 'notes:read'] });
    expect(duplicateScope.ok).toBe(false);
    const secretValue = validatePluginManifest({ ...baseManifest(), secrets: [{ key: 'api-key', label: 'API key', value: 'sk-secret' }] });
    expect(secretValue.ok).toBe(false);
    if (!secretValue.ok) expect(secretValue.errors.join(' ')).toContain('must not contain secret values');
    expect(validatePluginManifest({ ...baseManifest(), secrets: [{ key: 'api-key', label: 'API key', value: 'sk-secret' }] })).not.toHaveProperty('manifest');
    expect(validatePluginManifest(null).ok).toBe(false);
    expect(validatePluginManifest({ ...baseManifest(), schemaVersion: 2 }).ok).toBe(false);
    expect(validatePluginManifest({ ...baseManifest(), kind: 'unknown' }).ok).toBe(false);
    expect(validatePluginManifest({ ...baseManifest(), signature: { algorithm: 'x' } }).ok).toBe(false);
    expect(validatePluginManifest({ ...baseManifest(), signature: { ...baseManifest().signature, signedAt: 'not a date' } }).ok).toBe(false);
    expect(validatePluginManifest({ ...baseManifest(), scopes: 'notes' }).ok).toBe(false);
    expect(validatePluginManifest({ ...baseManifest(), tools: 'bad' }).ok).toBe(false);
    expect(validatePluginManifest({ ...baseManifest(), events: [{ name: 'bad name' }] }).ok).toBe(false);
    expect(validatePluginManifest({ ...baseManifest(), tools: [{ name: 'x', inputSchema: 'bad' }] }).ok).toBe(false);
  });

  it('validates settings types, select options, defaults and secret refs', () => {
    const valid = validatePluginManifest({
      ...baseManifest(),
      settings: [
        { key: 'mode', label: 'Mode', type: 'select', options: ['fast', 'slow'], default: 'fast' },
        { key: 'count', label: 'Count', type: 'number', default: 3 },
        { key: 'on', label: 'On', type: 'boolean', default: false },
        { key: 'plain', label: 'Plain', type: 'string' },
      ],
    });
    expect(valid.ok).toBe(true);
    const badSelect = validatePluginManifest({ ...baseManifest(), settings: [{ key: 'mode', label: 'Mode', type: 'select', options: [] }] });
    expect(badSelect.ok).toBe(false);
    const badDefault = validatePluginManifest({ ...baseManifest(), settings: [{ key: 'count', label: 'Count', type: 'number', default: 'three' }] });
    expect(badDefault.ok).toBe(false);
    const badSelectDefault = validatePluginManifest({ ...baseManifest(), settings: [{ key: 'mode', label: 'Mode', type: 'select', options: ['fast'], default: 'slow' }] });
    expect(badSelectDefault.ok).toBe(false);
    const duplicate = validatePluginManifest({ ...baseManifest(), settings: [{ key: 'a', label: 'A', type: 'string' }, { key: 'a', label: 'B', type: 'string' }] });
    expect(duplicate.ok).toBe(false);
    const badSecret = validatePluginManifest({ ...baseManifest(), secrets: [{ key: 'Bad Key', label: 'x' }] });
    expect(badSecret.ok).toBe(false);
    const dupSecret = validatePluginManifest({ ...baseManifest(), secrets: [{ key: 'a', label: 'A' }, { key: 'a', label: 'B' }] });
    expect(dupSecret.ok).toBe(false);
    const badRequired = validatePluginManifest({ ...baseManifest(), secrets: [{ key: 'a', label: 'A', required: 'yes' }] });
    expect(badRequired.ok).toBe(false);
  });

  it('computes consent only for new permissions and scopes', () => {
    const previous = baseManifest();
    const updated = baseManifest({ version: '1.1.0', permissions: ['network', 'files.write'], scopes: ['notes:write'] });
    const diff = diffPluginConsent(previous, updated);
    expect(diff.addedPermissions).toEqual(['files.write']);
    expect(diff.addedScopes).toEqual(['notes:write']);
    expect(diff.removedScopes).toEqual(['notes:read']);
    expect(diff.requiresConsent).toBe(true);
    expect(hasPluginConsent(diff, undefined)).toBe(false);
    expect(hasPluginConsent(diff, { permissions: ['files.write'], scopes: ['notes:write'] })).toBe(true);
    expect(hasPluginConsent(diff, { permissions: ['files.write'] })).toBe(false);
    const initial = diffPluginConsent(null, previous);
    expect(initial.addedPermissions).toEqual(['network']);
    expect(initial.requiresConsent).toBe(true);
    const none = diffPluginConsent(previous, baseManifest({ permissions: [], scopes: [] }));
    expect(none.requiresConsent).toBe(false);
    expect(hasPluginConsent(none, undefined)).toBe(true);
  });
});

describe('plugin signature verification', () => {
  beforeEach(() => signerVerifier.verify.mockClear());

  it('marks a signed package verified only when the verifier names a trusted signer', async () => {
    const manifest = baseManifest();
    const ok = await verifyPluginSignature(manifest, { verifier: signerVerifier });
    expect(ok).toMatchObject({ trust: 'verified', signer: 'Acme Publisher' });
    expect(trustSummary(ok)).toBe('Verified signer: Acme Publisher');
    const unknown = await verifyPluginSignature(manifest, {
      verifier: { verify: () => ({ trusted: true }) },
    });
    expect(unknown.trust).toBe('rejected');
    const rejected = await verifyPluginSignature(baseManifest({ signature: { algorithm: 'ed25519', keyId: 'other', signature: 'x' } }), { verifier: signerVerifier });
    expect(rejected).toMatchObject({ trust: 'rejected', reason: 'Unknown signer key.' });
    expect(trustSummary(rejected)).toContain('Rejected');
  });

  it('fails closed for unsigned packages when signatures are required and for missing or throwing verifiers', async () => {
    const unsigned = validatePluginManifest({ ...baseManifest(), signature: undefined });
    expect(unsigned.ok).toBe(true);
    if (!unsigned.ok) return;
    expect((await verifyPluginSignature(unsigned.manifest)).trust).toBe('rejected');
    expect((await verifyPluginSignature(unsigned.manifest, { requireSignature: false })).trust).toBe('unverified');
    expect(trustSummary(await verifyPluginSignature(unsigned.manifest, { requireSignature: false }))).toContain('Unsigned or unverified');
    expect((await verifyPluginSignature(baseManifest())).trust).toBe('rejected');
    expect((await verifyPluginSignature(baseManifest(), { requireSignature: false })).trust).toBe('unverified');
    const throwing = { verify: () => { throw new Error('crypto broken sk-secret'); } };
    const failed = await verifyPluginSignature(baseManifest(), { verifier: throwing });
    expect(failed).toMatchObject({ trust: 'rejected', reason: 'Signature verification failed.' });
    expect(JSON.stringify(failed)).not.toContain('sk-secret');
  });
});
