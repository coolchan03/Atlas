'use strict';
// AG-009: OCR readiness must state native language failure, opt-in fallback, revoked/corrupt/offline cases and privacy.
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const ocr = require('../lib/ocr.cjs');
const provisioning = require('../lib/ocrProvisioning.cjs');

(async () => {
  assert.deepStrictEqual(provisioning.DEFAULT_MANIFEST, [], 'no unlicenced OCR binary is bundled');
  const noLanguage = await ocr.probe({ run: async () => ({ code: 0, out: JSON.stringify({ ok: false, engine: 'windows-media-ocr', error: 'Windows has no text recognition language installed.', languages: [] }) }) });
  assert.strictEqual(noLanguage.ok, false);
  assert.strictEqual(noLanguage.code, 'OCR_NO_LANGUAGE');
  assert.deepStrictEqual(noLanguage.languages, []);
  const readFailed = await ocr.probe({ run: async () => ({ code: 0, out: JSON.stringify({ ok: true, sample: '' }) }) });
  assert.strictEqual(readFailed.ok, false);
  assert.strictEqual(readFailed.code, 'OCR_READ_FAILED');
  const nativeDown = async () => noLanguage;

  // Native failure with no bundled package reports a distinct code and never claims readiness.
  const none = await provisioning.readiness({ probe: nativeDown, cacheDir: '', manifest: [] });
  assert.strictEqual(none.ready, false);
  assert.strictEqual(none.code, 'OCR_NO_PACKAGE');
  assert.strictEqual(none.nativeCode, 'OCR_NO_LANGUAGE');
  assert.strictEqual(none.fallbackPackageAvailable, false);
  assert.strictEqual(none.offlineReady, false);
  assert.strictEqual(none.privacy, 'local-only');

  const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ocr-ready-'));
  const bytes = Buffer.from('synthetic-ocr-package-for-tests');
  const sha256 = crypto.createHash('sha256').update(bytes).digest('hex');
  const manifest = [{ id: 'local-ocr-en', version: '1.2.0', url: 'https://example.invalid/ocr-en.bin', sha256, size: bytes.length }];

  // Locked return: manifest packages can be revoked; no download or cache load is allowed.
  const revokedManifest = [{ ...manifest[0], revoked: true }];
  await assert.rejects(provisioning.provision({ manifest: revokedManifest, cacheDir, consent: true, fetchFn: async () => { throw new Error('must not fetch'); } }), (e) => e.code === 'OCR_PACKAGE_REVOKED');
  const revoked = await provisioning.readiness({ probe: nativeDown, cacheDir, manifest: revokedManifest, probeCached: async () => { throw new Error('must not load'); } });
  assert.strictEqual(revoked.ready, false);
  assert.strictEqual(revoked.code, 'OCR_PACKAGE_REVOKED');
  assert.strictEqual(revoked.provisioning.revoked, true);
  assert.strictEqual(revoked.provisioning.canProvision, false);
  const revokedByList = await provisioning.status({ cacheDir, manifest, revokedIds: ['local-ocr-en'] });
  assert.strictEqual(revokedByList.cached, false);
  assert.strictEqual(revokedByList.revoked, true);

  // Offline with no cache: no download and no fake engine.
  await assert.rejects(provisioning.provision({ manifest, cacheDir, consent: true, fetchFn: async () => { throw new Error('offline'); } }), (e) => e.code === 'OCR_OFFLINE');
  const offline = await provisioning.readiness({ probe: nativeDown, cacheDir, manifest });
  assert.strictEqual(offline.ready, false);
  assert.strictEqual(offline.code, 'OCR_FALLBACK_UNAVAILABLE');
  assert.strictEqual(offline.offlineReady, false);

  // Opt-in download then verified cache: offline ready only after the runtime smoke loader succeeds.
  const installed = await provisioning.provision({ manifest, cacheDir, consent: true, fetchFn: async () => ({ ok: true, status: 200, arrayBuffer: async () => bytes }) });
  assert.strictEqual(installed.cached, false);
  const cacheOnly = await provisioning.status({ cacheDir, manifest });
  assert.strictEqual(cacheOnly.cached, true);
  assert.strictEqual(cacheOnly.engineReady, false, 'cache integrity alone never proves the engine runs');
  assert.strictEqual(cacheOnly.offlineReady, true);
  assert.strictEqual(cacheOnly.privacy, 'local-only');
  const noLoader = await provisioning.readiness({ probe: nativeDown, cacheDir, manifest });
  assert.strictEqual(noLoader.ready, false);
  assert.strictEqual(noLoader.code, 'OCR_NO_LOADER');
  let smokeCalls = 0;
  const ready = await provisioning.readiness({ probe: nativeDown, cacheDir, manifest, probeCached: async () => { smokeCalls += 1; return { ok: true, version: '1.2.0' }; } });
  assert.strictEqual(ready.ready, true);
  assert.strictEqual(ready.source, 'cache');
  assert.strictEqual(ready.code, 'OCR_CACHE_READY');
  assert.strictEqual(ready.provisioning.engineReady, true);
  assert.strictEqual(smokeCalls, 1);

  // Corrupt binary is rejected and cleared, never reported ready.
  const corruptDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ocr-corrupt-'));
  fs.copyFileSync(path.join(cacheDir, 'local-ocr-en.bin'), path.join(corruptDir, 'local-ocr-en.bin'));
  fs.copyFileSync(path.join(cacheDir, 'local-ocr-en.json'), path.join(corruptDir, 'local-ocr-en.json'));
  fs.writeFileSync(path.join(corruptDir, 'local-ocr-en.bin'), Buffer.alloc(bytes.length, 3));
  const corrupt = await provisioning.readiness({ probe: nativeDown, cacheDir: corruptDir, manifest, probeCached: async () => ({ ok: true }) });
  assert.strictEqual(corrupt.ready, false);
  assert.match(corrupt.error, /checksum/);
  assert.strictEqual(fs.existsSync(path.join(corruptDir, 'local-ocr-en.bin')), false);
  assert.strictEqual(fs.existsSync(path.join(corruptDir, 'local-ocr-en.json')), false);

  // Native OCR first choice does not require a package or network.
  const nativeReady = await provisioning.readiness({
    probe: async () => ({ ok: true, engine: 'windows-media-ocr', language: 'en-US', languages: ['en-US'] }),
    cacheDir: '', manifest: [],
  });
  assert.strictEqual(nativeReady.ready, true);
  assert.strictEqual(nativeReady.source, 'native');

  fs.rmSync(cacheDir, { recursive: true, force: true });
  fs.rmSync(corruptDir, { recursive: true, force: true });
  console.log('ocr-readiness-test ok');
})().catch((error) => { console.error(error); process.exit(1); });
