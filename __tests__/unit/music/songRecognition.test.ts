import { SONG_RECOGNITION_STATUS, isSongRecognitionAvailable, songRecognitionStatus } from '../../../src/music/songRecognition';

describe('offline song recognition status', () => {
  it('stays flagged not implemented until a catalog, matcher and device tests exist', () => {
    const status = songRecognitionStatus();
    expect(status.state).toBe('not-implemented');
    expect(status.implemented).toBe(false);
    expect(status.available).toBe(false);
    expect(status.label).toBe('Song recognition: not implemented');
    expect(status.explanation).toMatch(/licensed offline song catalog/);
    expect(status.explanation).toMatch(/real device tests/);
    expect(status.blockers.length).toBeGreaterThan(0);
    expect(isSongRecognitionAvailable()).toBe(false);
    expect(SONG_RECOGNITION_STATUS).toBe(status);
  });
});
