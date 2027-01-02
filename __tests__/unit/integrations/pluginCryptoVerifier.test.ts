import { MemoryPluginStorage, PluginRegistry } from '../../../src/plugins/registry';
import {
  createWebCryptoPluginVerifier, pluginSigningPayload, verifyPluginSignature,
  type PluginTrustedKeys,
} from '../../../src/plugins/verifier';
import type { PluginManifest } from '../../../src/plugins/types';
import { approvalFor, baseManifest } from './fixtures';

function toBase64(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('base64');
}

async function signedFixture(keyId = 'release-key'): Promise<{
  manifest: PluginManifest;
  trustedKeys: PluginTrustedKeys;
  privateKey: CryptoKey;
}> {
  const pair = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']) as CryptoKeyPair;
  const rawPublic = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  const unsigned = baseManifest({ signature: undefined });
  const payload = new TextEncoder().encode(pluginSigningPayload(unsigned));
  const signature = new Uint8Array(await crypto.subtle.sign('Ed25519', pair.privateKey, payload));
  const manifest: PluginManifest = {
    ...unsigned,
    signature: { algorithm: 'ed25519', keyId, signature: toBase64(signature), signedAt: '2027-01-01T00:00:00.000Z' },
  };
  return {
    manifest,
    privateKey: pair.privateKey,
    trustedKeys: { [keyId]: { signer: 'Release Publisher', publicKey: toBase64(rawPublic) } },
  };
}

describe('real Ed25519 plugin verifier', () => {
  it('verifies a real signed manifest and installs it through the registry trust root', async () => {
    const { manifest, trustedKeys } = await signedFixture();
    const check = await verifyPluginSignature(manifest, { trustedKeys });
    expect(check).toMatchObject({ trust: 'verified', signer: 'Release Publisher' });

    const reg = new PluginRegistry({ storage: new MemoryPluginStorage(), trustedKeys });
    const installed = await reg.installPlugin(manifest, { approval: approvalFor(manifest) });
    expect(installed.ok).toBe(true);
    if (installed.ok) expect(installed.plugin).toMatchObject({ trust: 'verified', signer: 'Release Publisher' });
  });

  it('rejects tampered manifests, wrong keys, unsupported algorithms and bad signature bytes', async () => {
    const { manifest, trustedKeys } = await signedFixture();
    const tampered: PluginManifest = { ...manifest, description: 'Changed after signing.' };
    expect((await verifyPluginSignature(tampered, { trustedKeys })).trust).toBe('rejected');

    const wrongKey = await signedFixture('other-key');
    expect((await verifyPluginSignature(manifest, { trustedKeys: wrongKey.trustedKeys })).reason).toBe('Unknown signer key.');
    expect((await verifyPluginSignature({ ...manifest, signature: { ...manifest.signature!, algorithm: 'rsa' } }, { trustedKeys })).reason).toContain('Unsupported signature algorithm');
    expect((await verifyPluginSignature({ ...manifest, signature: { ...manifest.signature!, signature: 'not base64!' } }, { trustedKeys })).trust).toBe('rejected');
    expect((await verifyPluginSignature({ ...manifest, signature: { ...manifest.signature!, signature: toBase64(new Uint8Array(10)) } }, { trustedKeys })).reason).toContain('not valid base64 Ed25519');
    expect((await verifyPluginSignature(manifest, { trustedKeys: { 'release-key': { signer: 'Bad', publicKey: toBase64(new Uint8Array(10)) } } })).reason).toContain('not a valid Ed25519 key');
    expect((await verifyPluginSignature(manifest, { trustedKeys: { 'release-key': { signer: '', publicKey: trustedKeys['release-key'].publicKey } } })).reason).toContain('no name');
  });

  it('fails closed when Web Crypto is unavailable and does not trust a package without a configured key', async () => {
    const { manifest, trustedKeys } = await signedFixture();
    const verifier = createWebCryptoPluginVerifier({ trustedKeys, subtle: null });
    expect(await verifier.verify({ manifest, signature: manifest.signature! })).toMatchObject({
      trusted: false, reason: 'Secure signature verification is not available on this device.',
    });
    expect((await verifyPluginSignature(manifest)).trust).toBe('rejected');
    expect((await verifyPluginSignature(manifest, { requireSignature: false })).trust).toBe('unverified');
    const reg = new PluginRegistry({ storage: new MemoryPluginStorage(), trustedKeys: {} });
    expect(await reg.installPlugin(manifest, { approval: approvalFor(manifest) })).toMatchObject({ ok: false, code: 'rejected' });
  });

  it('signs over canonical key order so JSON field order does not change the result', async () => {
    const { manifest, privateKey } = await signedFixture();
    const unsigned = baseManifest({ signature: undefined });
    const reversedKeys = Object.fromEntries(Object.entries(unsigned).reverse());
    const payload = new TextEncoder().encode(pluginSigningPayload(reversedKeys as unknown as PluginManifest));
    const sig = toBase64(new Uint8Array(await crypto.subtle.sign('Ed25519', privateKey, payload)));
    expect(sig).toBe(manifest.signature!.signature);
  });
});
