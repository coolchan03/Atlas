/** Local fingerprint and matcher tests with synthetic audio: same song matches, others do not, work is bounded. */
import {
  FINGERPRINT_SAMPLE_RATE, MAX_QUERY_FRAMES, MAX_QUERY_LANDMARKS, fingerprintAudio, matchFingerprint,
} from '../../../src/music/songRecognition/fingerprint';
import { buildTestCatalog, MELODY_A, MELODY_UNKNOWN, addNoise, repeatPcm, synthesizeMelody } from '../../utils/songAudio';

describe('offline song fingerprint and matcher', () => {
  const catalog = buildTestCatalog();

  it('matches a clip of the same synthetic song and reports its title and artist', () => {
    const clip = synthesizeMelody(MELODY_A);
    const query = fingerprintAudio(clip, FINGERPRINT_SAMPLE_RATE, { maxFrames: MAX_QUERY_FRAMES, maxLandmarks: MAX_QUERY_LANDMARKS });
    const result = matchFingerprint(query, catalog);
    expect(result.matched).toBe(true);
    expect(result.songId).toBe('song-a');
    expect(result.title).toBe('Song A');
    expect(result.artist).toBe('Artist A');
    expect(result.confidence).toBeGreaterThan(0.3);
    expect(result.score).toBeGreaterThanOrEqual(8);
  });

  it('still matches with light background noise', () => {
    const noisy = addNoise(synthesizeMelody(MELODY_A), 0.02);
    const query = fingerprintAudio(noisy, FINGERPRINT_SAMPLE_RATE);
    const result = matchFingerprint(query, catalog);
    expect(result.matched).toBe(true);
    expect(result.songId).toBe('song-a');
  });

  it('matches when the clip was recorded at another sample rate', () => {
    const wide = synthesizeMelody(MELODY_A, { sampleRate: 48000 });
    const query = fingerprintAudio(wide, 48000);
    const result = matchFingerprint(query, catalog);
    expect(result.matched).toBe(true);
    expect(result.songId).toBe('song-a');
  });

  it('returns an explicit no-match for a song not in the catalog', () => {
    const query = fingerprintAudio(synthesizeMelody(MELODY_UNKNOWN), FINGERPRINT_SAMPLE_RATE);
    const result = matchFingerprint(query, catalog);
    expect(result.matched).toBe(false);
    expect(result.reason).toBe('no-match');
    expect(result.songId).toBeUndefined();
  });

  it('reports too-short audio instead of guessing', () => {
    const tiny = fingerprintAudio(new Float32Array(200), FINGERPRINT_SAMPLE_RATE);
    expect(tiny.frameCount).toBe(0);
    expect(matchFingerprint(tiny, catalog)).toMatchObject({ matched: false, reason: 'too-short' });
    const shortClip = fingerprintAudio(new Float32Array(1024), FINGERPRINT_SAMPLE_RATE);
    expect(matchFingerprint(shortClip, catalog)).toMatchObject({ matched: false });
  });

  it('reports an empty catalog honestly', () => {
    const query = fingerprintAudio(synthesizeMelody(MELODY_A), FINGERPRINT_SAMPLE_RATE);
    const result = matchFingerprint(query, { catalogId: 'empty', songs: [] });
    expect(result).toMatchObject({ matched: false, reason: 'empty-catalog' });
  });

  it('produces the same fingerprint for the same audio twice', () => {
    const clip = synthesizeMelody(MELODY_A);
    const first = fingerprintAudio(clip, FINGERPRINT_SAMPLE_RATE);
    const second = fingerprintAudio(clip, FINGERPRINT_SAMPLE_RATE);
    expect(first.hashes).toEqual(second.hashes);
    expect(first.offsets).toEqual(second.offsets);
  });

  it('caps the frames and landmarks it keeps', () => {
    const long = repeatPcm(synthesizeMelody(MELODY_A), 8);
    const fingerprint = fingerprintAudio(long, FINGERPRINT_SAMPLE_RATE, { maxFrames: 40, maxLandmarks: 12 });
    expect(fingerprint.frameCount).toBe(40);
    expect(fingerprint.hashes.length).toBeLessThanOrEqual(12);
    expect(fingerprint.hashes.length).toBeGreaterThan(0);
    expect(fingerprint.hashes.length).toBe(fingerprint.offsets.length);
  });

  it('stops at the time budget and reports no match when nothing matched yet', () => {
    const long = repeatPcm(synthesizeMelody(MELODY_UNKNOWN), 3);
    const query = fingerprintAudio(long, FINGERPRINT_SAMPLE_RATE);
    let tick = 0;
    const now = () => { tick += 100; return tick; };
    const result = matchFingerprint(query, catalog, { timeBudgetMs: 150, now });
    expect(result.matched).toBe(false);
    expect(result.reason).toBe('time-limit');
  });
});
