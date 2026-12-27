/**
 * Offline song recognition public API. The app bundles a verified CC0 1.0 fingerprint catalog (no audio);
 * an installed verified catalog takes priority. The person must opt in before the microphone opens.
 * Matching is local only: audio is never saved or uploaded. With no verified catalog the honest
 * "catalog needed" status is returned.
 */
import { getSongRecognitionStatus } from './songRecognition/status';
import type { SongRecognitionStatus } from './songRecognition/types';

export type {
  AudioFingerprint, CatalogFingerprint, CatalogIntegrity, CatalogLicense, CatalogManifest, CatalogSong,
  ListenPhase, MatchFailureReason, MicCapture, MicPermission, RecognitionHistoryEntry, RecognitionLimits,
  RecognitionTimerHandle, SongMatchResult, SongRecognitionDeps, SongRecognitionPrivacy, SongRecognitionSnapshot,
  SongRecognitionState, SongRecognitionStatus,
} from './songRecognition/types';
export {
  SONG_RECOGNITION_PRIVACY, SONG_RECOGNITION_STATUS, buildSongRecognitionStatus, getSongRecognitionStatus,
  setSongRecognitionStatus,
} from './songRecognition/status';
export { SongRecognitionController, songRecognitionController, DEFAULT_RECOGNITION_LIMITS } from './songRecognition/session';
export {
  CATALOG_STORAGE_KEY, MAX_CATALOG_SONGS, buildCatalogManifest, createCatalogSong, installCatalogPackage,
  loadInstalledCatalog, clearInstalledCatalog, validateCatalogManifest, stableStringify,
} from './songRecognition/catalog';
export { loadBundledCatalog, loadDefaultCatalog } from './songRecognition/bundledCatalog';
export {
  FINGERPRINT_HOP_SIZE, FINGERPRINT_FRAME_SIZE, FINGERPRINT_SAMPLE_RATE, FINGERPRINT_VERSION, MAX_QUERY_FRAMES,
  MAX_QUERY_LANDMARKS, MIN_MATCH_CONFIDENCE, MIN_MATCH_SCORE, fingerprintAudio, matchFingerprint, resampleTo16k,
} from './songRecognition/fingerprint';
export {
  MAX_HISTORY_ENTRIES, SONG_HISTORY_KEY, addSongHistoryEntry, clearSongHistory, isValidHistoryEntry,
  loadSongHistory, saveSongHistory,
} from './songRecognition/history';
export { SONG_RECOGNITION_PREF_KEY, loadRecognitionPreference, saveRecognitionPreference } from './songRecognition/preference';
export { SongRecognitionCard, SongRecognitionCardView } from './songRecognition/SongRecognitionCard';

/** Returns the honest current status. It reports needs-catalog when no verified catalog is loaded. */
export function songRecognitionStatus(): SongRecognitionStatus {
  return getSongRecognitionStatus();
}

/** True only when a verified licensed catalog is loaded. The person still opts in before the microphone opens. */
export function isSongRecognitionAvailable(): boolean {
  return getSongRecognitionStatus().available;
}
