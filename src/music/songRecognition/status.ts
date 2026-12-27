/**
 * Song recognition status shown in Music Studio. The bundled CC0 catalog starts off until the person
 * opts in. If no verified catalog can be loaded (installed or bundled), the status says a verified
 * catalog is needed: no microphone opens and no song is claimed.
 */
import type { CatalogManifest, SongRecognitionStatus } from './types';
import { isBundledSampleCatalog, loadBundledCatalog } from './bundledCatalog';

/** Honest scope and provenance of a loaded local catalog. Never claims recognition of arbitrary music. */
export interface CatalogDescription {
  catalogSource: 'bundled-sample' | 'installed';
  sampleLabel: string;
  catalogStatus: string;
  catalogUpdatedAt?: string;
  licenseSpdx?: string;
  attributionNote: string;
  licenseTermsUrl?: string;
}

/** Pure description of a verified catalog: size, source, license and update date. */
export function describeCatalog(catalog: CatalogManifest): CatalogDescription {
  const bundled = isBundledSampleCatalog(catalog);
  const count = catalog.songs.length;
  const sampleLabel = bundled
    ? 'Sample local catalog: five tracks'
    : `Local catalog: ${count} ${count === 1 ? 'track' : 'tracks'}`;
  const artists = [...new Set(catalog.songs.map((song) => song.artist).filter(Boolean))];
  const attributionNote = bundled
    ? `CC0 1.0 public domain. Credit is not required. Tracks by ${artists.join(', ')}.`
    : (catalog.license.attribution ?? `License: ${catalog.license.name}.`);
  const updatedAt = String(catalog.generatedAt ?? '').slice(0, 10);
  return {
    catalogSource: bundled ? 'bundled-sample' : 'installed',
    sampleLabel,
    catalogStatus: bundled
      ? 'Bundled sample catalog (verified offline; matches only the sample songs)'
      : 'Installed catalog (verified offline)',
    ...(updatedAt ? { catalogUpdatedAt: updatedAt } : {}),
    ...(catalog.license.spdx ? { licenseSpdx: catalog.license.spdx } : {}),
    attributionNote,
    ...(catalog.license.termsUrl ? { licenseTermsUrl: catalog.license.termsUrl } : {}),
  };
}

export const SONG_RECOGNITION_PRIVACY = Object.freeze({
  offlineOnly: true as const,
  uploadsAudio: false as const,
  cachesAudio: false as const,
});

const NEEDS_CATALOG_STATUS: SongRecognitionStatus = Object.freeze({
  state: 'needs-catalog',
  implemented: false,
  available: false,
  label: 'Song recognition: catalog needed',
  explanation: 'Recognizing a song playing nearby needs a verified offline song catalog. No verified catalog is loaded on this device.',
  blockers: Object.freeze([
    'No verified offline song catalog is loaded.',
  ]),
  privacy: SONG_RECOGNITION_PRIVACY,
});

/** Builds the honest status for the installed catalog and the person's opt-in choice. */
export function buildSongRecognitionStatus(catalog: CatalogManifest | null, enabled: boolean): SongRecognitionStatus {
  if (!catalog) return NEEDS_CATALOG_STATUS;
  const details = {
    catalogId: catalog.catalogId,
    catalogVersion: catalog.version,
    licenseName: catalog.license.name,
    songs: catalog.songs.length,
    ...describeCatalog(catalog),
  };
  if (!enabled) {
    return Object.freeze({
      state: 'disabled-by-user',
      implemented: true,
      available: true,
      label: 'Song recognition: off',
      explanation: 'A licensed offline catalog is ready. Turn it on to recognize songs on this device. Audio is matched locally and never uploaded.',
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
    explanation: 'Song recognition runs on this device with the verified catalog. Audio is matched locally and is never saved or uploaded.',
    blockers: Object.freeze([]),
    privacy: SONG_RECOGNITION_PRIVACY,
    ...details,
  });
}

/** Default app status: the verified bundled CC0 catalog, off until the person opts in. */
export const SONG_RECOGNITION_STATUS: SongRecognitionStatus = buildSongRecognitionStatus(loadBundledCatalog(), false);

let currentStatus: SongRecognitionStatus = SONG_RECOGNITION_STATUS;

export function getSongRecognitionStatus(): SongRecognitionStatus {
  return currentStatus;
}

/** Used by the controller after it loads or clears the verified catalog. */
export function setSongRecognitionStatus(status: SongRecognitionStatus): void {
  currentStatus = status;
}
