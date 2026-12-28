import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';

const release = require('../../../scripts/release/unsigned-manifest.cjs');

describe('unsigned release manifest and authorized signer handoff', () => {
  it('hashes exact artifacts, signs through a signer and rejects tampering', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-release-'));
    try {
      fs.writeFileSync(path.join(dir, 'app.apk'), 'apk-bytes');
      fs.writeFileSync(path.join(dir, 'manifest.txt'), 'release notes');
      const unsigned = release.buildUnsignedManifest({ artifactsDir: dir, revision: 'abc123', buildIdentity: 'run-7' });
      expect(unsigned.signature).toBeNull();
      expect(unsigned.artifacts.map((a: any) => a.path)).toEqual(['app.apk', 'manifest.txt']);
      expect(unsigned.artifacts.every((a: any) => a.sha256.length === 64)).toBe(true);

      const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
      const signed = release.signManifest(unsigned, privateKey.export({ type: 'pkcs8', format: 'pem' }).toString());
      expect(signed.signature.algorithm).toBe('RSA-SHA256');
      expect(release.verifySignedManifest(signed, publicKey.export({ type: 'spki', format: 'pem' }).toString(), dir)).toEqual({ ok: true, problems: [] });

      fs.writeFileSync(path.join(dir, 'app.apk'), 'tampered');
      const tampered = release.verifySignedManifest(signed, publicKey.export({ type: 'spki', format: 'pem' }).toString(), dir);
      expect(tampered.ok).toBe(false);
      expect(tampered.problems.join(' ')).toMatch(/Hash mismatch/);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
