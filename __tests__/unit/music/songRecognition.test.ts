import {
  SONG_RECOGNITION_STATUS, buildSongRecognitionStatus, isSongRecognitionAvailable, loadBundledCatalog, songRecognitionStatus,
} from '../../../src/music/songRecognition';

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
  });
});
