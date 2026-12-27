/** Bundled CC0 catalog: verified license and digest, real clips match, unrelated real clip is rejected, installed wins. */
import { installCatalogPackage } from '../../../src/music/songRecognition/catalog';
import { loadBundledCatalog, loadDefaultCatalog } from '../../../src/music/songRecognition/bundledCatalog';
import {
  FINGERPRINT_SAMPLE_RATE, MAX_QUERY_FRAMES, MAX_QUERY_LANDMARKS, MIN_MATCH_CONFIDENCE, fingerprintAudio, matchFingerprint,
} from '../../../src/music/songRecognition/fingerprint';
import { buildTestCatalog } from '../../utils/songAudio';
import { CC0_CLIPS, readCc0Clip } from '../../utils/cc0Audio';

function queryClip(name: string) {
  return fingerprintAudio(readCc0Clip(name), FINGERPRINT_SAMPLE_RATE, { maxFrames: MAX_QUERY_FRAMES, maxLandmarks: MAX_QUERY_LANDMARKS });
}

describe('bundled CC0 offline song catalog', () => {
  it('loads a verified CC0 catalog with five fingerprint-only songs', () => {
    const catalog = loadBundledCatalog();
    expect(catalog).not.toBeNull();
    expect(catalog?.catalogId).toBe('atlas-cc0-catalog-v1');
    expect(catalog?.version).toBe('1.0.0');
    expect(catalog?.license).toMatchObject({
      spdx: 'CC0-1.0',
      termsUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
      allowsOfflineRecognition: true,
      allowsLocalStorage: true,
    });
    expect(catalog?.songs.map((song) => song.id)).toEqual([
      'bad-guys-hq', 'melodic-power-track', 'alone-with-the-stars', 'scary-minute', 'music-box-6',
    ]);
    for (const song of catalog?.songs ?? []) {
      expect(song.fingerprint.hashes.length).toBeGreaterThan(1000);
      expect(song.fingerprint.hashes.length).toBe(song.fingerprint.offsets.length);
      expect(song).not.toHaveProperty('audio');
      expect(song).not.toHaveProperty('pcm');
    }
  });

  it('matches real CC0 clips and rejects a real unrelated CC0 clip', () => {
    const catalog = loadBundledCatalog();
    if (!catalog) throw new Error('Bundled catalog did not load.');
    const musicBox = matchFingerprint(queryClip(CC0_CLIPS.musicBox6), catalog);
    expect(musicBox).toMatchObject({ matched: true, songId: 'music-box-6', title: 'Music Box 6', artist: 'HoliznaCC0' });
    expect(musicBox.confidence).toBeGreaterThanOrEqual(MIN_MATCH_CONFIDENCE);
    const badGuys = matchFingerprint(queryClip(CC0_CLIPS.badGuysHq), catalog);
    expect(badGuys).toMatchObject({ matched: true, songId: 'bad-guys-hq', title: 'Bad Guys HQ', artist: 'Komiku' });
    expect(badGuys.confidence).toBeGreaterThanOrEqual(MIN_MATCH_CONFIDENCE);
    const unknown = matchFingerprint(queryClip(CC0_CLIPS.unknownRiverSpirit), catalog);
    expect(unknown).toMatchObject({ matched: false, reason: 'no-match', confidence: 0 });
    expect(unknown.songId).toBeUndefined();
  });

  it('prefers an installed catalog package over the bundled catalog', async () => {
    expect((await loadDefaultCatalog())?.catalogId).toBe('atlas-cc0-catalog-v1');
    const installed = await installCatalogPackage(JSON.stringify(buildTestCatalog()));
    expect(installed.ok).toBe(true);
    expect((await loadDefaultCatalog())?.catalogId).toBe('test-offline-catalog');
  });
});
