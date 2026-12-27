/** Licensed catalog validation: integrity, license terms, fingerprint shape and fail-closed local storage. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { sha256 } from 'js-sha256';
import {
  CATALOG_STORAGE_KEY, buildCatalogManifest, clearInstalledCatalog, installCatalogPackage, loadInstalledCatalog,
  stableStringify, validateCatalogManifest,
} from '../../../src/music/songRecognition/catalog';
import type { CatalogManifest } from '../../../src/music/songRecognition/types';
import { FIXTURE_LICENSE, buildFixtureSongs, buildTestCatalog } from '../../utils/songAudio';

function rehash(manifest: CatalogManifest): CatalogManifest {
  const payload = { ...manifest } as Record<string, unknown>;
  delete payload.integrity;
  return { ...manifest, integrity: { sha256: sha256(stableStringify(payload)) } };
}

describe('offline song catalog validation', () => {
  it('accepts a valid licensed catalog with a matching SHA-256 digest', () => {
    const manifest = buildTestCatalog();
    const result = validateCatalogManifest(manifest);
    expect(result.ok).toBe(true);
    expect(result.manifest?.catalogId).toBe('test-offline-catalog');
    expect(result.manifest?.license.allowsOfflineRecognition).toBe(true);
    expect(result.manifest?.songs.map((song) => song.id)).toEqual(['song-a', 'song-b', 'song-c']);
    expect(result.manifest?.songs[0].fingerprint.hashes.length).toBeGreaterThan(0);
    expect(result.manifest?.integrity.sha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it('rejects a manifest changed after it was signed', () => {
    const tampered = JSON.parse(JSON.stringify(buildTestCatalog())) as CatalogManifest;
    tampered.songs[0].title = 'Changed Title';
    const result = validateCatalogManifest(tampered);
    expect(result.ok).toBe(false);
    expect(result.errors.join(' ')).toMatch(/integrity check failed/i);
  });

  it('rejects a missing integrity digest', () => {
    const manifest = JSON.parse(JSON.stringify(buildTestCatalog())) as Record<string, unknown>;
    delete manifest.integrity;
    expect(validateCatalogManifest(manifest).ok).toBe(false);
  });

  it('rejects a catalog whose license does not allow offline recognition', () => {
    const manifest = rehash(buildCatalogManifest({
      catalogId: 'bad-license', version: '1.0.0', generatedAt: '2026-12-25T00:00:00.000Z',
      license: { ...FIXTURE_LICENSE, allowsOfflineRecognition: false }, songs: buildFixtureSongs(),
    }));
    const result = validateCatalogManifest(manifest);
    expect(result.ok).toBe(false);
    expect(result.errors.join(' ')).toMatch(/does not permit offline recognition/);
  });

  it('rejects a catalog whose license forbids local storage or has no name', () => {
    const noStorage = rehash(buildCatalogManifest({
      catalogId: 'no-storage', version: '1.0.0', generatedAt: '2026-12-25T00:00:00.000Z',
      license: { ...FIXTURE_LICENSE, allowsLocalStorage: false }, songs: buildFixtureSongs(),
    }));
    expect(validateCatalogManifest(noStorage).errors.join(' ')).toMatch(/does not permit local storage/);
    const noName = rehash(buildCatalogManifest({
      catalogId: 'no-name', version: '1.0.0', generatedAt: '2026-12-25T00:00:00.000Z',
      license: { ...FIXTURE_LICENSE, name: '' }, songs: buildFixtureSongs(),
    }));
    expect(validateCatalogManifest(noName).errors.join(' ')).toMatch(/license needs a name/);
  });

  it('rejects an unsupported schema and invalid fingerprint landmarks', () => {
    const badSchema = rehash({ ...buildTestCatalog(), schema: 9 as unknown as 1 });
    expect(validateCatalogManifest(badSchema).errors.join(' ')).toMatch(/schema version is not supported/);

    const badLandmark = buildTestCatalog();
    badLandmark.songs[0].fingerprint.hashes[0] = 'not-a-hash';
    expect(validateCatalogManifest(rehash(badLandmark)).errors.join(' ')).toMatch(/landmark 1 is invalid/);

    const mismatched = buildTestCatalog();
    mismatched.songs[0].fingerprint.offsets.pop();
    expect(validateCatalogManifest(rehash(mismatched)).errors.join(' ')).toMatch(/landmark counts do not match/);
  });

  it('rejects duplicate song ids, empty catalogs and invalid song fields', () => {
    const songs = buildFixtureSongs();
    const duplicate = rehash(buildCatalogManifest({
      catalogId: 'dupes', version: '1.0.0', generatedAt: '2026-12-25T00:00:00.000Z', license: FIXTURE_LICENSE,
      songs: [songs[0], { ...songs[1], id: songs[0].id }],
    }));
    expect(validateCatalogManifest(duplicate).errors.join(' ')).toMatch(/id is duplicated/);

    const empty = rehash(buildCatalogManifest({
      catalogId: 'empty', version: '1.0.0', generatedAt: '2026-12-25T00:00:00.000Z', license: FIXTURE_LICENSE, songs: [],
    }));
    expect(validateCatalogManifest(empty).errors.join(' ')).toMatch(/Catalog has no songs/);

    const badSong = buildFixtureSongs();
    badSong[0].durationSeconds = 0;
    badSong[0].artist = '';
    const result = validateCatalogManifest(rehash(buildCatalogManifest({
      catalogId: 'bad-song', version: '1.0.0', generatedAt: '2026-12-25T00:00:00.000Z', license: FIXTURE_LICENSE, songs: badSong,
    })));
    expect(result.errors.join(' ')).toMatch(/duration is invalid/);
    expect(result.errors.join(' ')).toMatch(/artist is missing/);
  });
});

describe('installed catalog storage', () => {
  it('saves a verified package and loads it again', async () => {
    const manifest = buildTestCatalog();
    const installed = await installCatalogPackage(JSON.stringify(manifest));
    expect(installed.ok).toBe(true);
    const loaded = await loadInstalledCatalog();
    expect(loaded?.catalogId).toBe('test-offline-catalog');
    expect(loaded?.songs).toHaveLength(3);
  });

  it('does not store a package that fails validation', async () => {
    const bad = { ...buildTestCatalog(), catalogId: 'other' };
    const installed = await installCatalogPackage(JSON.stringify(bad));
    expect(installed.ok).toBe(false);
    expect(await loadInstalledCatalog()).toBeNull();
    expect(AsyncStorage.setItem).not.toHaveBeenCalled();
  });

  it('returns an error for malformed JSON without storing anything', async () => {
    const installed = await installCatalogPackage('{not json');
    expect(installed.ok).toBe(false);
    expect(installed.errors[0]).toMatch(/not valid JSON/);
  });

  it('fails closed when the stored copy is damaged or tampered with', async () => {
    const manifest = buildTestCatalog();
    const stored = { manifest, installedAt: 1 };
    stored.manifest.songs[0].title = 'Changed in storage';
    await AsyncStorage.setItem(CATALOG_STORAGE_KEY, JSON.stringify(stored));
    expect(await loadInstalledCatalog()).toBeNull();
    await AsyncStorage.setItem(CATALOG_STORAGE_KEY, '{broken');
    expect(await loadInstalledCatalog()).toBeNull();
  });

  it('clears the installed catalog', async () => {
    await installCatalogPackage(JSON.stringify(buildTestCatalog()));
    await clearInstalledCatalog();
    expect(await loadInstalledCatalog()).toBeNull();
  });
});
