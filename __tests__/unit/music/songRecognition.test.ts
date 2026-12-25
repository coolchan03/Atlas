import {
  SONG_RECOGNITION_STATUS, buildSongRecognitionStatus, isSongRecognitionAvailable, loadBundledCatalog, songRecognitionStatus,
} from '../../../src/music/songRecognition';
import { describeCatalog } from '../../../src/music/songRecognition/status';
import type { CatalogManifest } from '../../../src/music/songRecognition/types';

describe('offline song recognition status', () => {
  it('reports the verified bundled CC0 catalog and stays off until the person opts in', () => {
    const status = songRecognitionStatus();
    expect(status.state).toBe('disabled-by-user');
    expect(status.implemented).toBe(true);
    expect(status.available).toBe(true);
    expect(status.label).toBe('Song recognition: off');
    expect(status.catalogId).toBe('atlas-cc0-catalog-v1');
    expect(status.catalogVersion).toBe('1.0.0');
    expect(status.licenseName).toMatch(/CC0 1\.0/);
    expect(status.songs).toBe(5);
    expect(status.privacy).toEqual({ offlineOnly: true, uploadsAudio: false, cachesAudio: false });
    expect(status.catalogSource).toBe('bundled-sample');
    expect(status.sampleLabel).toBe('Sample local catalog: five tracks');
    expect(status.catalogStatus).toMatch(/Bundled sample catalog \(verified offline; matches only the sample songs\)/);
    expect(status.catalogUpdatedAt).toBe('2026-12-25');
    expect(status.licenseSpdx).toBe('CC0-1.0');
    expect(status.attributionNote).toMatch(/CC0 1\.0 public domain\. Credit is not required\./);
    expect(status.attributionNote).toContain('Komiku');
    expect(status.licenseTermsUrl).toContain('creativecommons.org/publicdomain/zero/1.0');
    expect(isSongRecognitionAvailable()).toBe(true);
    expect(SONG_RECOGNITION_STATUS).toBe(status);
    expect(loadBundledCatalog()?.catalogId).toBe('atlas-cc0-catalog-v1');
  });

  it('reports needs-catalog when no verified catalog is loaded', () => {
    const status = buildSongRecognitionStatus(null, false);
    expect(status.state).toBe('needs-catalog');
    expect(status.available).toBe(false);
    expect(status.label).toBe('Song recognition: catalog needed');
    expect(status.explanation).toMatch(/verified offline song catalog/);
    expect(status.blockers.length).toBeGreaterThan(0);
    expect(status.sampleLabel).toBeUndefined();
  });

  it('describes an installed catalog by its real size and license instead of calling it the bundled sample', () => {
    const bundled = loadBundledCatalog();
    if (!bundled) throw new Error('Bundled catalog did not load.');
    const installed = {
      ...bundled, catalogId: 'my-installed-catalog', version: '2.0.0', generatedAt: '2026-02-03T10:00:00.000Z',
      songs: bundled.songs.slice(0, 3),
      license: { ...bundled.license, name: 'Custom local license', attribution: 'Tracks credited in the catalog file.' },
    } as CatalogManifest;
    const description = describeCatalog(installed);
    expect(description).toMatchObject({
      catalogSource: 'installed',
      sampleLabel: 'Local catalog: 3 tracks',
      catalogStatus: 'Installed catalog (verified offline)',
      catalogUpdatedAt: '2026-02-03',
      attributionNote: 'Tracks credited in the catalog file.',
    });
    const status = buildSongRecognitionStatus(installed, true);
    expect(status.sampleLabel).toBe('Local catalog: 3 tracks');
    expect(status.catalogSource).toBe('installed');
    expect(status.songs).toBe(3);
    expect(describeCatalog({ ...installed, songs: [] }).sampleLabel).toBe('Local catalog: 0 tracks');
  });
});
