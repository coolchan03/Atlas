/**
 * Shared types for offline song recognition. Song recognition matches microphone audio against a licensed
 * catalog of fingerprints stored on this device. It never uploads or saves audio, and it stays unavailable
 * until a verified catalog that allows offline recognition is installed.
 */
export type SongRecognitionState = 'not-implemented' | 'needs-catalog' | 'available' | 'disabled-by-user';

export interface SongRecognitionPrivacy {
  /** Matching runs on this device against the local catalog only. */
  offlineOnly: true;
  /** Audio is never uploaded for matching or later cloud lookup. */
  uploadsAudio: false;
  /** Audio is never saved to disk or cached for a later lookup. */
  cachesAudio: false;
}

export interface SongRecognitionStatus {
  state: SongRecognitionState;
  /** True only when a verified catalog is loaded and the matcher can run on this device. */
  implemented: boolean;
  /** True when a verified catalog is loaded. The person still has to opt in before the microphone opens. */
  available: boolean;
  label: string;
  explanation: string;
  blockers: readonly string[];
  privacy: SongRecognitionPrivacy;
  catalogId?: string;
  catalogVersion?: string;
  licenseName?: string;
  songs?: number;
  /** 'bundled-sample' for the five-track CC0 sample shipped with the app; 'installed' for an imported catalog. */
  catalogSource?: 'bundled-sample' | 'installed';
  /** Plain scope label, for example "Sample local catalog: five tracks". Never claims arbitrary music. */
  sampleLabel?: string;
  /** Plain status of the local catalog (bundled sample or installed catalog, verified offline). */
  catalogStatus?: string;
  /** ISO date the catalog was generated or installed, shown as its update date. */
  catalogUpdatedAt?: string;
  /** SPDX id when the catalog license declares one. */
  licenseSpdx?: string;
  /** Short credit or public-domain note from the catalog license. */
  attributionNote?: string;
  licenseTermsUrl?: string;
}

export interface CatalogLicense {
  name: string;
  spdx?: string;
  termsUrl?: string;
  attribution?: string;
  /** Must be true. A catalog that does not permit offline recognition is rejected. */
  allowsOfflineRecognition: boolean;
  /** Defaults to true. A catalog that forbids local storage is rejected. */
  allowsLocalStorage?: boolean;
}

export interface CatalogFingerprint {
  version: 1;
  sampleRate: number;
  frameSize: number;
  hopSize: number;
  hashes: string[];
  offsets: number[];
}

export interface CatalogSong {
  id: string;
  title: string;
  artist: string;
  album?: string;
  durationSeconds: number;
  fingerprint: CatalogFingerprint;
}

export interface CatalogIntegrity {
  sha256: string;
}

export interface CatalogManifest {
  schema: 1;
  catalogId: string;
  version: string;
  generatedAt: string;
  license: CatalogLicense;
  songs: CatalogSong[];
  integrity: CatalogIntegrity;
}

export interface AudioFingerprint {
  version: 1;
  sampleRate: number;
  frameSize: number;
  hopSize: number;
  hashes: string[];
  offsets: number[];
  frameCount: number;
}

export type MatchFailureReason = 'no-match' | 'too-short' | 'time-limit' | 'empty-catalog';

export interface SongMatchResult {
  matched: boolean;
  catalogId: string;
  reason?: MatchFailureReason;
  score: number;
  confidence: number;
  songId?: string;
  title?: string;
  artist?: string;
  album?: string;
}

export interface RecognitionHistoryEntry {
  id: string;
  songId: string;
  title: string;
  artist: string;
  album?: string;
  catalogId: string;
  catalogVersion: string;
  confidence: number;
  matchedAt: number;
}

export type MicPermission = 'granted' | 'denied' | 'unavailable';

/** The microphone boundary. Tests inject a fake; the app uses the device microphone adapter. */
export interface MicCapture {
  requestPermission(): Promise<MicPermission>;
  start(onSamples: (pcm: Float32Array, sampleRate: number) => void): Promise<void>;
  stop(): Promise<void>;
  readonly active: boolean;
}

export type ListenPhase = 'idle' | 'listening' | 'no-match' | 'matched' | 'permission-denied' | 'error' | 'disabled';

export interface SongRecognitionSnapshot {
  status: SongRecognitionStatus;
  enabled: boolean;
  ambient: boolean;
  phase: ListenPhase;
  message: string;
  lastResult: SongMatchResult | null;
  history: readonly RecognitionHistoryEntry[];
  listening: boolean;
}

export interface RecognitionLimits {
  maxListenMs: number;
  minSamples: number;
  maxBufferSamples: number;
  ambientIntervalMs: number;
  ambientListenMs: number;
  ambientMaxWindowsPerHour: number;
  matchTimeBudgetMs: number;
  matchMaxFrames: number;
}

export type RecognitionTimerHandle = ReturnType<typeof setTimeout>;

export interface SongRecognitionDeps {
  mic?: MicCapture;
  now?: () => number;
  setTimer?: (fn: () => void, ms: number) => RecognitionTimerHandle;
  clearTimer?: (handle: RecognitionTimerHandle) => void;
  limits?: Partial<RecognitionLimits>;
  loadCatalog?: () => Promise<CatalogManifest | null>;
  loadHistory?: () => Promise<RecognitionHistoryEntry[]>;
  saveHistory?: (entries: RecognitionHistoryEntry[]) => Promise<void>;
  clearHistory?: () => Promise<void>;
  loadPreference?: () => Promise<boolean>;
  savePreference?: (enabled: boolean) => Promise<void>;
}
