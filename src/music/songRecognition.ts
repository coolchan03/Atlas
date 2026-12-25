/**
 * Offline song recognition is not implemented. Do not add a placeholder recognizer: real recognition needs a
 * licensed local song catalog and fingerprints, plus device tests against real recordings. Until then the app
 * says so plainly and never opens the microphone for identification.
 */
export interface SongRecognitionStatus {
  state: 'not-implemented';
  implemented: false;
  available: false;
  label: string;
  explanation: string;
  blockers: readonly string[];
}

export const SONG_RECOGNITION_STATUS: SongRecognitionStatus = Object.freeze({
  state: 'not-implemented',
  implemented: false,
  available: false,
  label: 'Song recognition: not implemented',
  explanation: 'Recognizing a song playing nearby is not available. It needs a licensed offline song catalog, fingerprint matching on this device, and real device tests.',
  blockers: Object.freeze([
    'No licensed offline song catalog is bundled.',
    'No local fingerprint matcher has passed real device tests.',
  ]),
});

/** Returns the honest current status. It always reports unavailable until the missing pieces are built and tested. */
export function songRecognitionStatus(): SongRecognitionStatus {
  return SONG_RECOGNITION_STATUS;
}

/** True only when real offline matching is available. Keep false until catalog matching and device tests pass. */
export function isSongRecognitionAvailable(): boolean {
  return SONG_RECOGNITION_STATUS.available;
}
