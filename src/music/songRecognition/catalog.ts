/**
 * Licensed offline song catalogs. A catalog package is a JSON manifest of fingerprints only (no audio)
 * with a license that must explicitly allow offline recognition and local storage, plus a SHA-256
 * integrity digest over the whole manifest. Any missing, tampered or unlicensed package is rejected.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { sha256 } from 'js-sha256';
import {
  FINGERPRINT_FRAME_SIZE, FINGERPRINT_HOP_SIZE, FINGERPRINT_SAMPLE_RATE, FINGERPRINT_VERSION,
  MAX_SONG_FRAMES, MAX_SONG_LANDMARKS, TARGET_FRAMES, fingerprintAudio,
} from './fingerprint';
import type { AudioFingerprint, CatalogFingerprint, CatalogLicense, CatalogManifest, CatalogSong } from './types';

export const CATALOG_STORAGE_KEY = 'atlas-song-catalog-v1';
export const MAX_CATALOG_SONGS = 5000;
const SONG_HASH_PATTERN = new RegExp(`^\\d{1,4}:\\d{1,4}:[1-${TARGET_FRAMES}]$`);

export interface CatalogValidation {
  ok: boolean;
  manifest?: CatalogManifest;
  errors: string[];
}

type UnknownRecord = Record<string, unknown>;

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isText(value: unknown, min = 1, max = 200): value is string {
  return typeof value === 'string' && value.length >= min && value.length <= max;
}

/** Stable JSON with sorted object keys, so the same manifest always hashes the same. */
export function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map((item) => stableStringify(item)).join(',')}]`;
  if (isRecord(value)) {
    const keys = Object.keys(value).filter((key) => value[key] !== undefined).sort();
    const pairs = keys.map((key) => {
      const keyJson = JSON.stringify(key);
      const itemJson = stableStringify(value[key]);
      return `${keyJson}:${itemJson}`;
    });
    return `{${pairs.join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

function manifestPayloadDigest(manifest: UnknownRecord): string {
  const payload: UnknownRecord = { ...manifest };
  delete payload.integrity;
  return sha256(stableStringify(payload));
}

/** Builds a manifest and fills its integrity digest. Used for licensing tools and test fixtures. */
export function buildCatalogManifest(input: {
  catalogId: string;
  version: string;
  generatedAt: string;
  license: CatalogLicense;
  songs: CatalogSong[];
}): CatalogManifest {
  const payload = {
    schema: 1 as const,
    catalogId: input.catalogId,
    version: input.version,
    generatedAt: input.generatedAt,
    license: input.license,
    songs: input.songs,
  };
  return { ...payload, integrity: { sha256: manifestPayloadDigest(payload as unknown as UnknownRecord) } };
}

/** Fingerprints synthetic or recorded PCM into a catalog song entry. No audio is stored in the entry. */
export function createCatalogSong(input: {
  id: string;
  title: string;
  artist: string;
  album?: string;
  durationSeconds: number;
  pcm: Float32Array;
  sampleRate: number;
}): CatalogSong {
  const audio: AudioFingerprint = fingerprintAudio(input.pcm, input.sampleRate);
  const fingerprint: CatalogFingerprint = {
    version: FINGERPRINT_VERSION,
    sampleRate: audio.sampleRate,
    frameSize: audio.frameSize,
    hopSize: audio.hopSize,
    hashes: audio.hashes,
    offsets: audio.offsets,
  };
  return {
    id: input.id,
    title: input.title,
    artist: input.artist,
    ...(input.album ? { album: input.album } : {}),
    durationSeconds: input.durationSeconds,
    fingerprint,
  };
}

function validateLicense(value: unknown, errors: string[]): void {
  if (!isRecord(value)) {
    errors.push('Catalog license is missing.');
    return;
  }
  if (!isText(value.name)) errors.push('Catalog license needs a name.');
  if (value.allowsOfflineRecognition !== true) errors.push('Catalog license does not permit offline recognition.');
  if (value.allowsLocalStorage === false) errors.push('Catalog license does not permit local storage.');
  for (const field of ['spdx', 'termsUrl', 'attribution']) {
    if (value[field] !== undefined && !isText(value[field], 1, 500)) errors.push(`Catalog license ${field} is invalid.`);
  }
}

function validateFingerprint(value: unknown, songLabel: string, errors: string[]): void {
  if (!isRecord(value)) { errors.push(`${songLabel}: fingerprint is missing.`); return; }
  if (value.version !== FINGERPRINT_VERSION) errors.push(`${songLabel}: fingerprint version is not supported.`);
  if (value.sampleRate !== FINGERPRINT_SAMPLE_RATE) errors.push(`${songLabel}: fingerprint sample rate is not supported.`);
  if (value.frameSize !== FINGERPRINT_FRAME_SIZE || value.hopSize !== FINGERPRINT_HOP_SIZE) {
    errors.push(`${songLabel}: fingerprint window size is not supported.`);
  }
  const hashes = value.hashes;
  const offsets = value.offsets;
  if (!Array.isArray(hashes) || !Array.isArray(offsets)) { errors.push(`${songLabel}: fingerprint landmarks are missing.`); return; }
  if (hashes.length !== offsets.length) { errors.push(`${songLabel}: fingerprint landmark counts do not match.`); return; }
  if (!hashes.length) { errors.push(`${songLabel}: fingerprint has no landmarks.`); return; }
  if (hashes.length > MAX_SONG_LANDMARKS) { errors.push(`${songLabel}: fingerprint has too many landmarks.`); return; }
  for (let i = 0; i < hashes.length; i += 1) {
    const hash = hashes[i];
    const offset = offsets[i];
    if (typeof hash !== 'string' || hash.length > 32 || !SONG_HASH_PATTERN.test(hash)) {
      errors.push(`${songLabel}: fingerprint landmark ${i + 1} is invalid.`);
      return;
    }
    if (typeof offset !== 'number' || !Number.isInteger(offset) || offset < 0 || offset > MAX_SONG_FRAMES) {
      errors.push(`${songLabel}: fingerprint offset ${i + 1} is invalid.`);
      return;
    }
  }
}

function validateSong(value: unknown, index: number, context: { seenIds: Set<string>; errors: string[] }): void {
  const { seenIds, errors } = context;
  const label = `Song ${index + 1}`;
  if (!isRecord(value)) { errors.push(`${label} is not an object.`); return; }
  if (!isText(value.id, 1, 120) || !/^[a-zA-Z0-9_.-]+$/.test(String(value.id))) errors.push(`${label}: id is invalid.`);
  else if (seenIds.has(String(value.id))) errors.push(`${label}: id is duplicated.`);
  else seenIds.add(String(value.id));
  if (!isText(value.title)) errors.push(`${label}: title is missing.`);
  if (!isText(value.artist)) errors.push(`${label}: artist is missing.`);
  if (value.album !== undefined && !isText(value.album)) errors.push(`${label}: album is invalid.`);
  if (typeof value.durationSeconds !== 'number' || !Number.isFinite(value.durationSeconds) || value.durationSeconds <= 0 || value.durationSeconds > 86400) {
    errors.push(`${label}: duration is invalid.`);
  }
  validateFingerprint(value.fingerprint, label, errors);
}

function validateSongs(value: unknown, errors: string[]): void {
  if (!Array.isArray(value)) { errors.push('Catalog songs are missing.'); return; }
  if (value.length < 1) { errors.push('Catalog has no songs.'); return; }
  if (value.length > MAX_CATALOG_SONGS) { errors.push('Catalog has too many songs.'); return; }
  const seenIds = new Set<string>();
  for (let i = 0; i < value.length && errors.length < 12; i += 1) validateSong(value[i], i, { seenIds, errors });
}

function validateHeader(record: UnknownRecord, errors: string[]): void {
  if (record.schema !== 1) errors.push('Catalog schema version is not supported.');
  if (!isText(record.catalogId, 1, 100) || !/^[a-zA-Z0-9_.-]+$/.test(String(record.catalogId))) errors.push('Catalog id is invalid.');
  if (!isText(record.version, 1, 80)) errors.push('Catalog version is missing.');
  if (!isText(record.generatedAt, 1, 80) || !Number.isFinite(Date.parse(String(record.generatedAt)))) errors.push('Catalog date is invalid.');
  validateLicense(record.license, errors);
  validateSongs(record.songs, errors);
}

/** Strict validation of a catalog manifest, including license terms and the SHA-256 integrity digest. */
export function validateCatalogManifest(value: unknown): CatalogValidation {
  if (!isRecord(value)) return { ok: false, errors: ['Catalog manifest must be an object.'] };
  const integrity = value.integrity;
  if (!isRecord(integrity) || typeof integrity.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(integrity.sha256)) {
    return { ok: false, errors: ['Catalog integrity digest is missing or invalid.'] };
  }
  if (manifestPayloadDigest(value) !== integrity.sha256) {
    return { ok: false, errors: ['Catalog integrity check failed. The manifest may have been changed.'] };
  }
  const errors: string[] = [];
  validateHeader(value, errors);
  if (errors.length) return { ok: false, errors };
  return { ok: true, manifest: value as unknown as CatalogManifest, errors: [] };
}

/** Imports a verified catalog package and stores it locally. Rejects JSON that fails validation. */
export async function installCatalogPackage(jsonText: string, now: () => number = Date.now): Promise<CatalogValidation> {
  let parsed: unknown;
  try { parsed = JSON.parse(jsonText); } catch { return { ok: false, errors: ['Catalog package is not valid JSON.'] }; }
  const validation = validateCatalogManifest(parsed);
  if (!validation.ok || !validation.manifest) return validation;
  try {
    await AsyncStorage.setItem(CATALOG_STORAGE_KEY, JSON.stringify({ manifest: validation.manifest, installedAt: now() }));
  } catch {
    return { ok: false, errors: ['Could not save the catalog on this device.'] };
  }
  return validation;
}

/** Loads the installed catalog and validates it again. A missing, damaged or unlicensed copy fails closed as null. */
export async function loadInstalledCatalog(): Promise<CatalogManifest | null> {
  try {
    const raw = await AsyncStorage.getItem(CATALOG_STORAGE_KEY);
    if (!raw) return null;
    const stored = JSON.parse(raw) as unknown;
    if (!isRecord(stored)) return null;
    const validation = validateCatalogManifest(stored.manifest);
    return validation.ok && validation.manifest ? validation.manifest : null;
  } catch {
    return null;
  }
}

/** Removes the installed catalog from this device. */
export async function clearInstalledCatalog(): Promise<void> {
  try { await AsyncStorage.removeItem(CATALOG_STORAGE_KEY); } catch { /* nothing stored */ }
}
