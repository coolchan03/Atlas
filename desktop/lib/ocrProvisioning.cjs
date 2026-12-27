'use strict';
/**
 * Consent-gated local OCR components for Windows. Native Windows.Media.Ocr stays first choice; this module only
 * defines the honest provisioning contract for an optional signed local package. It never downloads without
 * explicit consent, verifies the marker, binary presence, size and SHA-256, caches verified files for offline use
 * and reports clearly when no signed package is bundled, the cache is corrupt or no engine loader can prove the
 * cached engine runs. No screenshot or text ever leaves the PC.
 */
const crypto = require('node:crypto');
const fsDefault = require('node:fs');
const pathDefault = require('node:path');

const DEFAULT_MANIFEST = Object.freeze([]);
const REVOKED_PACKAGE_IDS = Object.freeze(['local-ocr-revoked']);

/** True when a manifest entry has been explicitly revoked or is not marked as signed/pinned. */
function isRevoked(entry, options = {}) {
  if (!entry) return false;
  const revoked = Array.isArray(options.revokedIds) ? options.revokedIds : REVOKED_PACKAGE_IDS;
  if (revoked.includes(entry.id)) return true;
  return entry.revoked === true || String(entry.status || '').toLowerCase() === 'revoked';
}

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function wantedEntry(manifest, engineId) {
  const packages = Array.isArray(manifest) ? manifest : [];
  const wanted = engineId || (packages[0] && packages[0].id) || '';
  return packages.find((p) => p && p.id === wanted) || null;
}

function cachePaths(entry, cacheDir, path) {
  return {
    marker: path.join(cacheDir, `${entry.id}.json`),
    binary: path.join(cacheDir, `${entry.id}.bin`),
  };
}

/** Removes a corrupt or rejected cache entry so a stale marker can never look ready again. */
function invalidateCache(entry, cacheDir, fs = fsDefault, path = pathDefault) {
  if (!entry || !cacheDir) return;
  const { marker, binary } = cachePaths(entry, cacheDir, path);
  for (const file of [marker, binary]) {
    try { if (fs.existsSync(file) && typeof fs.unlinkSync === 'function') fs.unlinkSync(file); } catch { /* best effort */ }
  }
}

/**
 * Checks the cached package: marker schema, package id, version, pinned SHA-256 and byte count, then the binary's
 * presence, length and SHA-256. This proves cache integrity, not that an engine can load or read text.
 */
function verifyCache(entry, { cacheDir, fs = fsDefault, path = pathDefault } = {}) {
  if (!entry || !cacheDir) return { ok: false, code: 'OCR_NOT_CACHED', reason: 'No OCR package cache is set.' };
  const { marker, binary } = cachePaths(entry, cacheDir, path);
  if (!fs.existsSync(marker)) return { ok: false, code: 'OCR_NOT_CACHED', reason: 'No cached OCR package was found.' };
  let saved;
  try { saved = JSON.parse(fs.readFileSync(marker, 'utf8')); } catch {
    return { ok: false, code: 'OCR_BAD_MARKER', reason: 'The cached OCR package marker cannot be read.' };
  }
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) {
    return { ok: false, code: 'OCR_BAD_MARKER', reason: 'The cached OCR package marker has an invalid format.' };
  }
  if (saved.packageId !== entry.id) {
    return { ok: false, code: 'OCR_BAD_MARKER', reason: 'The cached OCR package marker belongs to a different package.' };
  }
  if (String(saved.version || '') !== entry.version) {
    return { ok: false, code: 'OCR_BAD_VERSION', reason: `The cached OCR package version "${String(saved.version || 'unknown')}" does not match the required version "${entry.version}".` };
  }
  if (String(saved.sha256 || '').toLowerCase() !== entry.sha256.toLowerCase()) {
    return { ok: false, code: 'OCR_BAD_CHECKSUM', reason: 'The cached OCR package marker has a different checksum than the signed list.' };
  }
  if (Number(saved.bytes) !== Number(entry.size)) {
    return { ok: false, code: 'OCR_BAD_SIZE', reason: 'The cached OCR package marker has a different size than the signed list.' };
  }
  if (!fs.existsSync(binary)) {
    return { ok: false, code: 'OCR_BINARY_MISSING', reason: 'The OCR cache marker exists, but the engine file is missing.' };
  }
  let buffer;
  try {
    const stat = fs.statSync(binary);
    if (!stat || Number(stat.size) !== Number(entry.size)) {
      return { ok: false, code: 'OCR_BAD_SIZE', reason: `The cached OCR engine size does not match the signed list (expected ${entry.size} bytes).` };
    }
    buffer = fs.readFileSync(binary);
  } catch {
    return { ok: false, code: 'OCR_BINARY_MISSING', reason: 'The cached OCR engine file cannot be read.' };
  }
  if (buffer.length !== Number(entry.size)) {
    return { ok: false, code: 'OCR_BAD_SIZE', reason: `The cached OCR engine size does not match the signed list (expected ${entry.size} bytes, got ${buffer.length}).` };
  }
  if (sha256(buffer).toLowerCase() !== entry.sha256.toLowerCase()) {
    return { ok: false, code: 'OCR_BAD_CHECKSUM', reason: 'The cached OCR engine checksum does not match the signed list.' };
  }
  return { ok: true, marker, binary, installedAt: saved.installedAt || null, bytes: entry.size, sha256: entry.sha256 };
}

function cacheIsPresent(entry, cacheDir, fs = fsDefault, path = pathDefault) {
  if (!entry || !cacheDir) return false;
  try { return fs.existsSync(cachePaths(entry, cacheDir, path).marker); } catch { return false; }
}

function status({ probe, cacheDir, manifest = DEFAULT_MANIFEST, fs = fsDefault, path = pathDefault, engineId, revokedIds } = {}) {
  const packages = Array.isArray(manifest) ? manifest : [];
  const entry = wantedEntry(packages, engineId);
  const revoked = isRevoked(entry, { revokedIds });
  let cache = { ok: false, code: 'OCR_NOT_CACHED', reason: 'No cached OCR package was found.' };
  if (entry && !revoked && cacheDir) {
    cache = verifyCache(entry, { cacheDir, fs, path });
    if (!cache.ok && cacheIsPresent(entry, cacheDir, fs, path)) invalidateCache(entry, cacheDir, fs, path);
  }
  const cached = !!cache.ok && !revoked;
  const corrupt = !cached && !revoked && cache.code !== 'OCR_NOT_CACHED' && !!entry;
  return {
    engine: 'windows-media-ocr',
    nativeProbe: typeof probe === 'function' ? probe : null,
    cacheDir: cacheDir || '',
    bundled: packages.length > 0,
    packageId: entry ? entry.id : null,
    packageVersion: entry ? String(entry.version || '') : null,
    cached,
    cacheVerified: cached,
    engineReady: false,
    offlineReady: cached,
    privacy: 'local-only',
    ...(revoked ? { revoked: true, cacheError: 'The OCR package was revoked and cannot be used.', cacheErrorCode: 'OCR_PACKAGE_REVOKED' } : {}),
    ...(corrupt ? { cacheError: cache.reason, cacheErrorCode: cache.code } : {}),
    canProvision: !!entry && !cached && !revoked,
    requiresConsent: !!entry && !cached && !revoked,
    ...(entry ? { downloadBytes: Number(entry.size) || 0, sha256: entry.sha256 || '' } : {}),
    reason: revoked
      ? 'This OCR package has been revoked and will not be downloaded or loaded.'
      : entry
        ? (cached ? 'A verified local OCR package is cached for offline use.' : 'A local OCR package is available. Ask the person before downloading it.')
        : 'No signed local OCR package is bundled with this build. Install a Windows OCR language in Settings > Time and language > Language.',
  };
}

/**
 * Quick readiness report. Native OCR is first choice. A cached package counts as ready only after the cache
 * passes verifyCache AND the supplied engine loader runs a smoke OCR probe. No loader means fail closed.
 */
async function readiness({ probe, cacheDir, manifest = DEFAULT_MANIFEST, fs = fsDefault, path = pathDefault, engineId, probeCached, revokedIds } = {}) {
  let native = { ok: false, engine: 'windows-media-ocr', error: 'Windows text recognition is not available.' };
  try { if (typeof probe === 'function') native = await probe(); } catch (error) { native = { ok: false, engine: 'windows-media-ocr', error: String(error && error.message || error) }; }
  if (native && native.ok) return { source: 'native', ready: true, native, provisioning: status({ cacheDir, manifest, fs, path, engineId, revokedIds }) };
  const info = status({ probe, cacheDir, manifest, fs, path, engineId, revokedIds });
  const fallback = {
    nativeReady: false, nativeCode: native?.code || (native?.ok === false ? 'OCR_NATIVE_FAILED' : undefined),
    fallbackPackageAvailable: info.bundled && !info.revoked, cacheVerified: info.cacheVerified, offlineReady: info.cached,
    requiresConsent: info.requiresConsent, privacy: 'local-only',
  };
  if (!info.cached) {
    const id = info.cacheErrorCode || (info.bundled ? 'OCR_FALLBACK_UNAVAILABLE' : 'OCR_NO_PACKAGE');
    return { source: 'none', ready: false, native, provisioning: info, code: id, ...fallback, error: info.cacheError || info.reason };
  }
  if (typeof probeCached !== 'function') {
    return {
      source: 'none', ready: false, native, provisioning: info, code: 'OCR_NO_LOADER', ...fallback,
      error: 'A cached OCR package passed its file checks, but this build has no verified engine loader to test it. Install a Windows OCR language or use a signed package loader.',
    };
  }
  const entry = wantedEntry(manifest, engineId);
  const cache = verifyCache(entry, { cacheDir, fs, path });
  let loaded;
  try { loaded = await probeCached({ packageId: entry.id, version: entry.version, binaryPath: cache.binary, sha256: entry.sha256 }); }
  catch (error) { loaded = { ok: false, error: String(error && error.message || error) }; }
  if (loaded && loaded.ok === true) {
    return { source: 'cache', ready: true, native, provisioning: { ...info, engineReady: true }, code: 'OCR_CACHE_READY', ...fallback, offlineReady: true, ...(loaded.version ? { version: String(loaded.version) } : {}) };
  }
  invalidateCache(entry, cacheDir, fs, path);
  return {
    source: 'none', ready: false, native, code: 'OCR_SMOKE_FAILED', ...fallback, cacheVerified: false, offlineReady: false,
    provisioning: status({ cacheDir, manifest, fs, path, engineId, revokedIds }),
    error: `The cached OCR package could not be loaded or did not pass its smoke test: ${String(loaded && loaded.error || 'unknown error')}. The cache was cleared.`,
  };
}

function validateManifestEntry(entry, index) {
  if (!entry || typeof entry !== 'object') throw new Error(`OCR package ${index + 1} is not valid.`);
  if (!entry.id || !/^[a-z0-9][a-z0-9._-]{1,63}$/i.test(entry.id)) throw new Error('The OCR package has no valid id.');
  if (typeof entry.url !== 'string' || !/^https:\/\//i.test(entry.url)) throw new Error('The OCR package address must use HTTPS.');
  if (typeof entry.sha256 !== 'string' || !/^[a-f0-9]{64}$/i.test(entry.sha256)) throw new Error('The OCR package has no valid SHA-256 checksum.');
  if (!Number.isFinite(entry.size) || entry.size <= 0 || entry.size > 512 * 1024 * 1024) throw new Error('The OCR package size is not valid.');
  if (typeof entry.version !== 'string' || !entry.version.trim()) throw new Error('The OCR package needs a version.');
  if (entry.revoked === true || String(entry.status || '').toLowerCase() === 'revoked') {
    throw Object.assign(new Error('This OCR package has been revoked and cannot be installed.'), { code: 'OCR_PACKAGE_REVOKED' });
  }
  return entry;
}

/**
 * Downloads and caches one manifest package after explicit consent. `fetchFn(url)` must resolve to
 * `{ ok, status, arrayBuffer() }`; tests inject their own. Rejects on missing consent, missing package, checksum or
 * size mismatch, and HTTP/network failure. A corrupt cache is cleared and replaced only after consent. Never logs
 * URLs with tokens or screen data.
 */
async function provision(options = {}) {
  const { consent = false, manifest = DEFAULT_MANIFEST, cacheDir, fs = fsDefault, path = pathDefault, fetchFn = globalThis.fetch, engineId, now = () => Date.now(), revokedIds } = options;
  const packages = Array.isArray(manifest) ? manifest : [];
  if (!packages.length) throw Object.assign(new Error('No signed local OCR package is bundled with this build. Nothing was downloaded. Install a Windows OCR language in Settings instead.'), { code: 'OCR_NO_PACKAGE' });
  const wanted = engineId || packages[0].id;
  const raw = packages.find((p) => p && p.id === wanted);
  if (isRevoked(raw, { revokedIds })) throw Object.assign(new Error('This OCR package has been revoked and cannot be installed.'), { code: 'OCR_PACKAGE_REVOKED' });
  const entry = validateManifestEntry(raw, 0);
  if (consent !== true) throw Object.assign(new Error('Ask the person before downloading the local OCR package. Nothing was downloaded.'), { code: 'OCR_CONSENT_REQUIRED' });
  if (!cacheDir) throw Object.assign(new Error('The OCR cache folder is not available.'), { code: 'OCR_NO_CACHE' });
  if (typeof fetchFn !== 'function') throw Object.assign(new Error('The downloader is not available in this environment. Try again when the app is running.'), { code: 'OCR_NO_DOWNLOADER' });
  const marker = cachePaths(entry, cacheDir, path).marker;
  const existing = verifyCache(entry, { cacheDir, fs, path });
  if (existing.ok) {
    return { ok: true, cached: true, packageId: entry.id, version: entry.version, sha256: entry.sha256, bytes: entry.size, offline: true, installedAt: existing.installedAt };
  }
  if (cacheIsPresent(entry, cacheDir, fs, path)) invalidateCache(entry, cacheDir, fs, path);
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
  const file = cachePaths(entry, cacheDir, path).binary;
  const temp = `${file}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(temp, bytes);
  fs.renameSync(temp, file);
  const record = { packageId: entry.id, version: entry.version, sha256: entry.sha256, bytes: entry.size, installedAt: new Date(now()).toISOString() };
  fs.writeFileSync(marker, JSON.stringify(record), 'utf8');
  return { ok: true, cached: false, packageId: entry.id, version: entry.version, sha256: entry.sha256, bytes: entry.size, offline: true, installedAt: record.installedAt };
}

module.exports = { DEFAULT_MANIFEST, REVOKED_PACKAGE_IDS, isRevoked, status, readiness, provision, validateManifestEntry, verifyCache };
