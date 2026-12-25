'use strict';
/**
 * Consent-gated local OCR components for Windows. Native Windows.Media.Ocr stays first choice; this module only
 * defines the honest provisioning contract for an optional signed local package. It never downloads without
 * explicit consent, verifies size and SHA-256, caches the verified files for offline use and reports clearly when
 * no signed package is bundled or the network is unavailable. No screenshot or text ever leaves the PC.
 */
const crypto = require('node:crypto');
const fsDefault = require('node:fs');
const pathDefault = require('node:path');

const DEFAULT_MANIFEST = Object.freeze([]);

function status({ probe, cacheDir, manifest = DEFAULT_MANIFEST, fs = fsDefault, path = pathDefault, engineId } = {}) {
  const packages = Array.isArray(manifest) ? manifest : [];
  const wanted = engineId || (packages[0] && packages[0].id) || '';
  const entry = packages.find((p) => p && p.id === wanted);
  const cacheFile = entry && cacheDir ? path.join(cacheDir, `${entry.id}.json`) : null;
  const cached = !!(entry && cacheFile && fs.existsSync(cacheFile));
  return {
    engine: 'windows-media-ocr',
    nativeProbe: typeof probe === 'function' ? probe : null,
    cacheDir: cacheDir || '',
    bundled: packages.length > 0,
    packageId: entry ? entry.id : null,
    packageVersion: entry ? String(entry.version || '') : null,
    cached,
    canProvision: !!entry && !cached,
    requiresConsent: !!entry && !cached,
    ...(entry ? { downloadBytes: Number(entry.size) || 0, sha256: entry.sha256 || '' } : {}),
    reason: entry ? (cached ? 'A verified local OCR package is cached for offline use.' : 'A local OCR package is available. Ask the person before downloading it.') : 'No signed local OCR package is bundled with this build. Install a Windows OCR language in Settings > Time and language > Language.',
  };
}

/** Quick readiness report with the live native probe, falling back to provisioning status. */
async function readiness({ probe, cacheDir, manifest = DEFAULT_MANIFEST, fs = fsDefault, path = pathDefault, engineId } = {}) {
  let native = { ok: false, engine: 'windows-media-ocr', error: 'Windows text recognition is not available.' };
  try { if (typeof probe === 'function') native = await probe(); } catch (error) { native = { ok: false, engine: 'windows-media-ocr', error: String(error && error.message || error) }; }
  if (native && native.ok) return { source: 'native', ready: true, native, provisioning: status({ cacheDir, manifest, fs, path, engineId }) };
  const info = status({ probe, cacheDir, manifest, fs, path, engineId });
  if (info.cached) return { source: 'cache', ready: true, native, provisioning: info };
  return { source: 'none', ready: false, native, provisioning: info, error: info.reason };
}

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function validateManifestEntry(entry, index) {
  if (!entry || typeof entry !== 'object') throw new Error(`OCR package ${index + 1} is not valid.`);
  if (!entry.id || !/^[a-z0-9][a-z0-9._-]{1,63}$/i.test(entry.id)) throw new Error('The OCR package has no valid id.');
  if (typeof entry.url !== 'string' || !/^https:\/\//i.test(entry.url)) throw new Error('The OCR package address must use HTTPS.');
  if (typeof entry.sha256 !== 'string' || !/^[a-f0-9]{64}$/i.test(entry.sha256)) throw new Error('The OCR package has no valid SHA-256 checksum.');
  if (!Number.isFinite(entry.size) || entry.size <= 0 || entry.size > 512 * 1024 * 1024) throw new Error('The OCR package size is not valid.');
  if (typeof entry.version !== 'string' || !entry.version.trim()) throw new Error('The OCR package needs a version.');
  return entry;
}

/**
 * Downloads and caches one manifest package after explicit consent. `fetchFn(url)` must resolve to
 * `{ ok, status, arrayBuffer() }`; tests inject their own. Rejects on missing consent, missing package, checksum or
 * size mismatch, and HTTP/network failure. Never logs URLs with tokens or screen data.
 */
async function provision(options = {}) {
  const { consent = false, manifest = DEFAULT_MANIFEST, cacheDir, fs = fsDefault, path = pathDefault, fetchFn = globalThis.fetch, engineId, now = () => Date.now() } = options;
  const packages = Array.isArray(manifest) ? manifest : [];
  if (!packages.length) throw Object.assign(new Error('No signed local OCR package is bundled with this build. Nothing was downloaded.'), { code: 'OCR_NO_PACKAGE' });
  const wanted = engineId || packages[0].id;
  const raw = packages.find((p) => p && p.id === wanted);
  const entry = validateManifestEntry(raw, 0);
  if (consent !== true) throw Object.assign(new Error('Ask the person before downloading the local OCR package. Nothing was downloaded.'), { code: 'OCR_CONSENT_REQUIRED' });
  if (!cacheDir) throw Object.assign(new Error('The OCR cache folder is not available.'), { code: 'OCR_NO_CACHE' });
  if (typeof fetchFn !== 'function') throw Object.assign(new Error('The downloader is not available in this environment. Try again when the app is running.'), { code: 'OCR_NO_DOWNLOADER' });
  const marker = path.join(cacheDir, `${entry.id}.json`);
  if (fs.existsSync(marker)) {
    try {
      const saved = JSON.parse(fs.readFileSync(marker, 'utf8'));
      const file = path.join(cacheDir, `${entry.id}.bin`);
      if (saved && saved.sha256 === entry.sha256 && saved.version === entry.version && fs.existsSync(file) && fs.statSync(file).size === entry.size) {
        return { ok: true, cached: true, packageId: entry.id, version: entry.version, sha256: entry.sha256, bytes: entry.size, offline: true, installedAt: saved.installedAt };
      }
    } catch { /* an unreadable old cache entry is replaced after a fresh verified download */ }
  }
  let response;
  try {
    response = await fetchFn(entry.url);
  } catch (error) {
    throw Object.assign(new Error('Could not reach the local OCR package download. Check the internet connection, or install a Windows OCR language instead.'), { code: 'OCR_OFFLINE', cause: error });
  }
  if (!response || response.ok === false) {
    const code = response && response.status === 0 ? 'OCR_OFFLINE' : 'OCR_DOWNLOAD_FAILED';
    throw Object.assign(new Error(`The local OCR package could not be downloaded${response && response.status ? ` (HTTP ${response.status})` : ''}. Check the connection and try again.`), { code });
  }
  let bytes;
  try { bytes = Buffer.from(await response.arrayBuffer()); } catch { throw Object.assign(new Error('The downloaded OCR package could not be read.'), { code: 'OCR_BAD_DOWNLOAD' }); }
  if (bytes.length !== entry.size) {
    throw Object.assign(new Error(`The OCR package size does not match the signed list (expected ${entry.size} bytes, got ${bytes.length}). Nothing was installed.`), { code: 'OCR_BAD_SIZE' });
  }
  const digest = sha256(bytes);
  if (digest.toLowerCase() !== entry.sha256.toLowerCase()) {
    throw Object.assign(new Error('The OCR package checksum does not match. Nothing was installed.'), { code: 'OCR_BAD_CHECKSUM' });
  }
  fs.mkdirSync(cacheDir, { recursive: true });
  const file = path.join(cacheDir, `${entry.id}.bin`);
  const temp = `${file}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(temp, bytes);
  fs.renameSync(temp, file);
  const record = { packageId: entry.id, version: entry.version, sha256: entry.sha256, bytes: entry.size, installedAt: new Date(now()).toISOString() };
  fs.writeFileSync(marker, JSON.stringify(record), 'utf8');
  return { ok: true, cached: false, packageId: entry.id, version: entry.version, sha256: entry.sha256, bytes: entry.size, offline: true, installedAt: record.installedAt };
}

module.exports = { DEFAULT_MANIFEST, status, readiness, provision, validateManifestEntry };
