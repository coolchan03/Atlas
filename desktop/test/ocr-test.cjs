'use strict';
// Windows text reading (lib/ocr.cjs): the PowerShell part only runs on Windows, so these tests feed made-up word lists
// through a stand-in and check how words become pieces with boxes, the same shape the phone's text reader returns.
const assert = require('node:assert');
const { readPictures, wordsToPieces, probe, SCRIPT, PROBE_SCRIPT } = require('../lib/ocr.cjs');
const { appVersionLabel } = require('../lib/versionLabel.cjs');

(async () => {
  // A made-up statement row: date, description and amount far apart on one line, plus a heading on the next line.
  const image = {
    ok: true, width: 1000, height: 1400,
    words: [
      [0, '12/03', 50, 100, 60, 20], [0, 'Card', 160, 100, 50, 20], [0, 'purchase', 215, 100, 90, 20], [0, 'Fuel', 310, 100, 45, 20],
      [0, '45.10', 800, 100, 60, 20],
      [1, 'Checks', 50, 140, 80, 22], [1, 'paid', 135, 140, 45, 22],
    ],
  };
  const pieces = wordsToPieces(image);
  assert.deepStrictEqual(pieces.map((p) => p.text), ['12/03', 'Card purchase Fuel', '45.10', 'Checks paid']);
  assert.ok(Math.abs(pieces[2].left - 0.8) < 1e-9 && Math.abs(pieces[2].top - 100 / 1400) < 1e-9, 'boxes are fractions of the picture');
  assert.deepStrictEqual(wordsToPieces({ width: 0, height: 0, words: [] }), []);

  // readPictures sends the paths as input, never inside the script, and matches answers to paths.
  let seen = null;
  const run = async (script, input) => {
    seen = { script, input };
    return { code: 0, err: '', out: 'noise\n' + JSON.stringify({ language: 'en-US', images: [image, { ok: false, error: 'Bad picture' }] }) + '\n' };
  };
  const out = await readPictures(['C:\\scans\\a.png', 'C:\\scans\\b.png'], { run, language: 'en-US' });
  assert.strictEqual(seen.script, SCRIPT);
  assert.deepStrictEqual(seen.input, { paths: ['C:\\scans\\a.png', 'C:\\scans\\b.png'], language: 'en-US' });
  assert.strictEqual(out.length, 2);
  assert.strictEqual(out[0].lines.length, 4);
  assert.deepStrictEqual(out[1], { error: 'Bad picture' });

  // One picture comes back from PowerShell as an object, not a list.
  const single = await readPictures('C:\\scans\\a.png', { run: async () => ({ code: 0, err: '', out: JSON.stringify({ images: image }) }) });
  assert.strictEqual(single[0].lines[0].text, '12/03');

  // A script failure surfaces its own first error line.
  await assert.rejects(readPictures(['x.png'], { run: async () => ({ code: 1, out: '', err: 'Windows has no text recognition language installed.\nmore' }) }), /no text recognition language/);
  assert.deepStrictEqual(await readPictures([], { run }), []);

  // Probe: runs a real sample read on Windows, reports engine and language, and returns a plain reason on failure.
  let probed = null;
  const ready = await probe({ language: 'en-US', run: async (script, input) => { probed = { script, input }; return { code: 0, out: JSON.stringify({ ok: true, engine: 'windows-media-ocr', language: 'en-US', languages: ['en-US', 'de-DE'], maxImageDimension: 2600, sample: 'ATLAS' }) }; } });
  assert.strictEqual(probed.script, PROBE_SCRIPT);
  assert.deepStrictEqual(probed.input, { language: 'en-US' });
  assert.match(PROBE_SCRIPT, /DrawString\('ATLAS'/);
  assert.match(PROBE_SCRIPT, /RecognizeAsync\(\$bitmap\)/);
  assert.match(PROBE_SCRIPT, /\$read -notmatch '\(\?i\)atlas'/);
  assert.strictEqual(ready.ok, true);
  assert.strictEqual(ready.engine, 'windows-media-ocr');
  assert.strictEqual(ready.language, 'en-US');
  assert.deepStrictEqual(ready.languages, ['en-US', 'de-DE']);
  assert.strictEqual(ready.maxImageDimension, 2600);
  const noLanguage = await probe({ run: async () => ({ code: 0, out: JSON.stringify({ ok: false, engine: 'windows-media-ocr', error: 'Windows has no text recognition language installed.' }) }) });
  assert.strictEqual(noLanguage.ok, false);
  assert.match(noLanguage.error, /no text recognition language/);
  // A probe that threw no error but did not read the sample picture is not ready.
  const unread = await probe({ run: async () => ({ code: 0, out: JSON.stringify({ ok: true, engine: 'windows-media-ocr', language: 'en-US', sample: '' }) }) });
  assert.strictEqual(unread.ok, false);
  assert.match(unread.error, /did not read the test picture/);
  const broken = await probe({ run: async () => ({ code: 1, out: '', err: 'Boom at line 1' }) });
  assert.strictEqual(broken.ok, false);
  assert.match(broken.error, /Boom/);

  // Consent-gated local OCR provisioning contract (no real download or fake engine).
  const ocrProvisioning = require('../lib/ocrProvisioning.cjs');
  const crypto = require('node:crypto');
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');
  const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ocr-cache-'));
  const bytes = Buffer.from('synthetic-ocr-package-for-tests');
  const goodSha = crypto.createHash('sha256').update(bytes).digest('hex');
  const manifest = [{ id: 'local-ocr-en', version: '1.2.0', url: 'https://example.invalid/ocr-en.bin', sha256: goodSha, size: bytes.length }];
  const noBundle = ocrProvisioning.status({ cacheDir, manifest: [] });
  assert.strictEqual(noBundle.bundled, false);
  assert.strictEqual(noBundle.requiresConsent, false);
  assert.match(noBundle.reason, /No signed local OCR package/);
  const native = await ocrProvisioning.readiness({ probe: async () => ({ ok: true, engine: 'windows-media-ocr', language: 'en-US' }), cacheDir, manifest });
  assert.strictEqual(native.ready, true);
  assert.strictEqual(native.source, 'native');
  const firstOffline = await ocrProvisioning.readiness({ probe: async () => ({ ok: false, error: 'No OCR language' }), cacheDir, manifest: [] });
  assert.strictEqual(firstOffline.ready, false);
  assert.strictEqual(firstOffline.source, 'none');
  assert.match(firstOffline.error, /No signed local OCR package/);
  const fetchCalls = [];
  const fakeFetch = async (url) => { fetchCalls.push(url); return { ok: true, status: 200, arrayBuffer: async () => bytes }; };
  await assert.rejects(ocrProvisioning.provision({ manifest, cacheDir, fetchFn: fakeFetch }), (e) => e.code === 'OCR_CONSENT_REQUIRED');
  assert.strictEqual(fetchCalls.length, 0);
  await assert.rejects(ocrProvisioning.provision({ manifest, cacheDir: path.join(cacheDir, 'bad'), consent: true, fetchFn: async () => ({ ok: true, status: 200, arrayBuffer: async () => Buffer.from('tampered-package-of-same-ish-size') }) }), (e) => e.code === 'OCR_BAD_SIZE');
  const wrongShaManifest = [{ ...manifest[0], sha256: '0'.repeat(64) }];
  await assert.rejects(ocrProvisioning.provision({ manifest: wrongShaManifest, cacheDir: path.join(cacheDir, 'wrong'), consent: true, fetchFn: async () => ({ ok: true, status: 200, arrayBuffer: async () => bytes }) }), (e) => e.code === 'OCR_BAD_CHECKSUM');
  const offlineFetch = async () => { throw new Error('offline'); };
  await assert.rejects(ocrProvisioning.provision({ manifest, cacheDir: path.join(cacheDir, 'offline'), consent: true, fetchFn: offlineFetch }), (e) => e.code === 'OCR_OFFLINE');
  const installed = await ocrProvisioning.provision({ manifest, cacheDir, consent: true, fetchFn: fakeFetch });
  assert.strictEqual(installed.ok, true);
  assert.strictEqual(installed.cached, false);
  assert.strictEqual(installed.offline, true);
  assert.ok(fs.existsSync(path.join(cacheDir, 'local-ocr-en.bin')));
  const cachedStatus = ocrProvisioning.status({ cacheDir, manifest });
  assert.strictEqual(cachedStatus.cached, true);
  assert.strictEqual(cachedStatus.requiresConsent, false);
  // A valid cache still fails closed when no verified engine loader exists to test it.
  const noLoader = await ocrProvisioning.readiness({ probe: async () => ({ ok: false, error: 'No OCR language' }), cacheDir, manifest });
  assert.strictEqual(noLoader.ready, false);
  assert.strictEqual(noLoader.source, 'none');
  assert.match(noLoader.error, /no verified engine loader/);
  assert.strictEqual(ocrProvisioning.status({ cacheDir, manifest }).cached, true);
  let loadedInfo = null;
  const cachedReady = await ocrProvisioning.readiness({
    probe: async () => ({ ok: false, error: 'No OCR language' }), cacheDir, manifest,
    probeCached: async (info) => { loadedInfo = info; return { ok: true, version: '1.2.0' }; },
  });
  assert.strictEqual(cachedReady.ready, true);
  assert.strictEqual(cachedReady.source, 'cache');
  assert.strictEqual(cachedReady.version, '1.2.0');
  assert.strictEqual(cachedReady.provisioning.engineReady, true);
  assert.strictEqual(loadedInfo.packageId, 'local-ocr-en');
  assert.strictEqual(loadedInfo.version, '1.2.0');
  assert.ok(fs.existsSync(loadedInfo.binaryPath));
  const again = await ocrProvisioning.provision({ manifest, cacheDir, consent: true, fetchFn: offlineFetch });
  assert.strictEqual(again.cached, true);
  assert.strictEqual(again.offline, true);
  assert.strictEqual(fetchCalls.length, 1);

  // Corrupt caches are rejected, cleared and never reported ready (F02, EDGE-03, EDGE-04).
  const copyCache = (name) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), `ocr-${name}-`));
    fs.copyFileSync(path.join(cacheDir, 'local-ocr-en.bin'), path.join(dir, 'local-ocr-en.bin'));
    fs.copyFileSync(path.join(cacheDir, 'local-ocr-en.json'), path.join(dir, 'local-ocr-en.json'));
    return dir;
  };
  const nativeDown = async () => ({ ok: false, error: 'No OCR language' });
  const missingBinary = copyCache('missing');
  fs.unlinkSync(path.join(missingBinary, 'local-ocr-en.bin'));
  const missingReadiness = await ocrProvisioning.readiness({ probe: nativeDown, cacheDir: missingBinary, manifest });
  assert.strictEqual(missingReadiness.ready, false);
  assert.match(missingReadiness.error, /engine file is missing/);
  assert.strictEqual(fs.existsSync(path.join(missingBinary, 'local-ocr-en.json')), false, 'corrupt marker is cleared');

  const badMarker = copyCache('marker');
  fs.writeFileSync(path.join(badMarker, 'local-ocr-en.json'), '{not json', 'utf8');
  const badMarkerReadiness = await ocrProvisioning.readiness({ probe: nativeDown, cacheDir: badMarker, manifest, probeCached: async () => ({ ok: true }) });
  assert.strictEqual(badMarkerReadiness.ready, false);
  assert.match(badMarkerReadiness.error, /marker cannot be read/);
  assert.strictEqual(fs.existsSync(path.join(badMarker, 'local-ocr-en.json')), false);

  const badShaBinary = copyCache('binary-sha');
  fs.writeFileSync(path.join(badShaBinary, 'local-ocr-en.bin'), Buffer.alloc(bytes.length, 7));
  const badShaReadiness = await ocrProvisioning.readiness({ probe: nativeDown, cacheDir: badShaBinary, manifest, probeCached: async () => ({ ok: true }) });
  assert.strictEqual(badShaReadiness.ready, false);
  assert.match(badShaReadiness.error, /checksum/);
  assert.strictEqual(fs.existsSync(path.join(badShaBinary, 'local-ocr-en.bin')), false);

  const goodCopy = copyCache('checks');
  assert.strictEqual(ocrProvisioning.verifyCache(manifest[0], { cacheDir: goodCopy }).ok, true);
  assert.strictEqual(ocrProvisioning.verifyCache({ ...manifest[0], sha256: '0'.repeat(64) }, { cacheDir: goodCopy }).code, 'OCR_BAD_CHECKSUM');
  assert.strictEqual(ocrProvisioning.verifyCache({ ...manifest[0], version: '9.9.9' }, { cacheDir: goodCopy }).code, 'OCR_BAD_VERSION');
  assert.strictEqual(ocrProvisioning.verifyCache({ ...manifest[0], id: 'other-id' }, { cacheDir: goodCopy }).code, 'OCR_NOT_CACHED');
  const entriesBefore = fs.readdirSync(goodCopy).sort();
  const loaderFailed = await ocrProvisioning.readiness({ probe: nativeDown, cacheDir: goodCopy, manifest, probeCached: async () => ({ ok: false, error: 'engine smoke test failed' }) });
  assert.strictEqual(loaderFailed.ready, false);
  assert.match(loaderFailed.error, /could not be loaded or did not pass its smoke test/);
  assert.match(loaderFailed.error, /cache was cleared/);
  assert.strictEqual(ocrProvisioning.status({ cacheDir: goodCopy, manifest }).cached, false);
  assert.strictEqual(fs.existsSync(path.join(goodCopy, 'local-ocr-en.bin')), false);
  assert.ok(entriesBefore.includes('local-ocr-en.bin'));

  // Version label: matches the Windows release title when a build number is present, and stays plain otherwise.
  const version = require('../package.json').version;
  // A package version of 0.N.0 (needed by the updater) reads as 0.N, the number the rest of the release uses.
  assert.strictEqual(appVersionLabel('0.610.0', 180), '0.610 (build 180)');
  assert.strictEqual(appVersionLabel('1.2.3', undefined), '1.2.3');
  assert.match(appVersionLabel(version, 180), /^\d+\.\d+(\.\d+)? \(build 180\)$/);
  assert.strictEqual(appVersionLabel(version, 'x'), require('../lib/versionLabel.cjs').readableVersion(version));
  assert.strictEqual(appVersionLabel('0.610.0', 180), '0.610 (build 180)');
  assert.strictEqual(require('../lib/versionLabel.cjs').readableVersion('0.610.0'), '0.610');
  assert.strictEqual(require('../lib/versionLabel.cjs').readableVersion('0.0.605'), '0.0.605');
  console.log('ocr tests passed');
})().catch((e) => { console.error(e); process.exit(1); });
