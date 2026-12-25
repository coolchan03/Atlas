/**
 * Song recognition status shown in Music Studio. With no verified catalog installed the default status
 * stays the honest "not implemented" message: no microphone opens and no song is claimed.
 */
import type { CatalogManifest, SongRecognitionStatus } from './types';

export const SONG_RECOGNITION_PRIVACY = Object.freeze({
  offlineOnly: true as const,
  uploadsAudio: false as const,
  cachesAudio: false as const,
});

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
  privacy: SONG_RECOGNITION_PRIVACY,
});

let currentStatus: SongRecognitionStatus = SONG_RECOGNITION_STATUS;

/** Builds the honest status for the installed catalog and the person's opt-in choice. */
export function buildSongRecognitionStatus(catalog: CatalogManifest | null, enabled: boolean): SongRecognitionStatus {
  if (!catalog) return SONG_RECOGNITION_STATUS;
  const details = {
    catalogId: catalog.catalogId,
    catalogVersion: catalog.version,
    licenseName: catalog.license.name,
    songs: catalog.songs.length,
  };
  if (!enabled) {
    return Object.freeze({
      state: 'disabled-by-user',
      implemented: true,
      available: true,
      label: 'Song recognition: off',
      explanation: 'A licensed offline catalog is installed. Turn it on to recognize songs on this device. Audio is matched locally and never uploaded.',
      blockers: Object.freeze([]),
      privacy: SONG_RECOGNITION_PRIVACY,
      ...details,
    });
  }
  return Object.freeze({
    state: 'available',
    implemented: true,
    available: true,
    label: 'Song recognition: ready',
    explanation: 'Song recognition runs on this device with the installed catalog. Audio is matched locally and is never saved or uploaded.',
    blockers: Object.freeze([]),
    privacy: SONG_RECOGNITION_PRIVACY,
    ...details,
  });
}

export function getSongRecognitionStatus(): SongRecognitionStatus {
  return currentStatus;
}

/** Used by the controller after it loads or clears the verified catalog. */
export function setSongRecognitionStatus(status: SongRecognitionStatus): void {
  currentStatus = status;
}
