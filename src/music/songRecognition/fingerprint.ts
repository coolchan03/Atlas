/* eslint-disable no-bitwise -- the FFT and hash bit operations need bitwise operators */
/**
 * Local audio fingerprinting and matching for offline song recognition. Pure TypeScript, no native
 * modules: microphone PCM (16 kHz mono) is cut into short windows, each window is transformed with a
 * small FFT, and spectral peaks are paired into time-aware landmark hashes. Matching counts shared
 * landmarks per song with a consistent time offset. Work is bounded by a frame cap, a landmark cap
 * and a time budget so a long clip or a large catalog cannot block the UI thread.
 */
import type { AudioFingerprint, CatalogSong, MatchFailureReason, SongMatchResult } from './types';

export const FINGERPRINT_VERSION = 1 as const;
export const FINGERPRINT_SAMPLE_RATE = 16000;
export const FINGERPRINT_FRAME_SIZE = 512;
export const FINGERPRINT_HOP_SIZE = 256;
export const MAX_QUERY_FRAMES = 420;
export const MAX_QUERY_LANDMARKS = 2500;
export const MAX_SONG_FRAMES = 20000;
export const MAX_SONG_LANDMARKS = 20000;
export const MIN_MATCH_SCORE = 8;
export const MIN_MATCH_CONFIDENCE = 0.35;
const PEAKS_PER_FRAME = 2;
const PEAK_MIN_RATIO = 0.2;
const PEAK_MIN_MAGNITUDE = 1;
export const TARGET_FRAMES = 6;
const TARGET_PAIRS_PER_PEAK = 2;
const MAX_FREQ_BAND_DELTA = 64;
const FREQUENCY_QUANT = 2;
const MAX_QUERY_SECONDS = 10;

interface Peak {
  frame: number;
  bin: number;
  magnitude: number;
}

interface Landmark {
  hash: string;
  offset: number;
}

const BIT_REVERSE = buildBitReverse(FINGERPRINT_FRAME_SIZE);
const COS_TABLE = new Float64Array(FINGERPRINT_FRAME_SIZE / 2);
const SIN_TABLE = new Float64Array(FINGERPRINT_FRAME_SIZE / 2);
for (let i = 0; i < FINGERPRINT_FRAME_SIZE / 2; i += 1) {
  COS_TABLE[i] = Math.cos((-2 * Math.PI * i) / FINGERPRINT_FRAME_SIZE);
  SIN_TABLE[i] = Math.sin((-2 * Math.PI * i) / FINGERPRINT_FRAME_SIZE);
}

function buildBitReverse(size: number): Uint16Array {
  const bits = Math.log2(size);
  const out = new Uint16Array(size);
  for (let i = 0; i < size; i += 1) {
    let value = 0;
    for (let b = 0; b < bits; b += 1) value = (value << 1) | ((i >> b) & 1);
    out[i] = value;
  }
  return out;
}

/** Linear resample to the fixed fingerprint rate. Input is bounded by the caller's frame cap later. */
export function resampleTo16k(pcm: Float32Array, sampleRate: number): Float32Array {
  if (!Number.isFinite(sampleRate) || sampleRate <= 0) return new Float32Array(0);
  if (Math.round(sampleRate) === FINGERPRINT_SAMPLE_RATE) return pcm;
  const ratio = FINGERPRINT_SAMPLE_RATE / sampleRate;
  const length = Math.max(1, Math.floor(pcm.length * ratio));
  const out = new Float32Array(length);
  for (let i = 0; i < length; i += 1) {
    const pos = i / ratio;
    const low = Math.floor(pos);
    const high = Math.min(pcm.length - 1, low + 1);
    const frac = pos - low;
    out[i] = pcm[low] * (1 - frac) + pcm[high] * frac;
  }
  return out;
}

/** In-place radix-2 FFT with a Hann window, returning magnitude bins 0..size/2. */
function frameMagnitudes(pcm: Float32Array, start: number, size: number): Float64Array {
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  for (let i = 0; i < size; i += 1) {
    const window = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (size - 1));
    re[BIT_REVERSE[i]] = pcm[start + i] * window;
  }
  for (let len = 2; len <= size; len <<= 1) {
    const half = len >> 1;
    const step = size / len;
    for (let block = 0; block < size; block += len) {
      for (let j = 0; j < half; j += 1) {
        const wr = COS_TABLE[j * step];
        const wi = SIN_TABLE[j * step];
        const a = block + j;
        const b = a + half;
        const tr = re[b] * wr - im[b] * wi;
        const ti = re[b] * wi + im[b] * wr;
        re[b] = re[a] - tr;
        im[b] = im[a] - ti;
        re[a] += tr;
        im[a] += ti;
      }
    }
  }
  const half = size / 2;
  const mags = new Float64Array(half + 1);
  for (let k = 0; k <= half; k += 1) mags[k] = Math.sqrt(re[k] * re[k] + im[k] * im[k]);
  return mags;
}

function pickPeaks(mags: Float64Array, frame: number): Peak[] {
  const maxBin = mags.length - 1;
  let maximum = 0;
  for (let k = 2; k < maxBin; k += 1) maximum = Math.max(maximum, mags[k]);
  const threshold = Math.max(maximum * PEAK_MIN_RATIO, PEAK_MIN_MAGNITUDE);
  if (maximum < PEAK_MIN_MAGNITUDE) return [];
  const candidates: Peak[] = [];
  for (let k = 2; k < maxBin; k += 1) {
    const value = mags[k];
    if (value < threshold || value <= mags[k - 1] || value < mags[k + 1]) continue;
    candidates.push({ frame, bin: k, magnitude: value });
  }
  candidates.sort((a, b) => b.magnitude - a.magnitude || a.bin - b.bin);
  return candidates.slice(0, PEAKS_PER_FRAME);
}

function collectPeaks(pcm: Float32Array, frameCount: number): Peak[][] {
  const peaks: Peak[][] = [];
  for (let frame = 0; frame < frameCount; frame += 1) {
    const mags = frameMagnitudes(pcm, frame * FINGERPRINT_HOP_SIZE, FINGERPRINT_FRAME_SIZE);
    peaks.push(pickPeaks(mags, frame));
  }
  return peaks;
}

function landmarkHash(anchor: Peak, target: Peak): string {
  const bandA = Math.round(anchor.bin / FREQUENCY_QUANT);
  const bandB = Math.round(target.bin / FREQUENCY_QUANT);
  return `${bandA}:${bandB}:${target.frame - anchor.frame}`;
}

function buildLandmarks(peaks: Peak[][], maxLandmarks: number): Landmark[] {
  const landmarks: Landmark[] = [];
  for (let frame = 0; frame < peaks.length && landmarks.length < maxLandmarks; frame += 1) {
    for (const anchor of peaks[frame]) {
      const anchorBand = Math.round(anchor.bin / FREQUENCY_QUANT);
      const targets: Peak[] = [];
      for (let next = frame + 1; next <= frame + TARGET_FRAMES && next < peaks.length; next += 1) {
        for (const target of peaks[next]) {
          if (Math.abs(target.bin - anchor.bin) > MAX_FREQ_BAND_DELTA) continue;
          // Same-note pairs repeat in every frame and match almost any song with that note. Only pairs that
          // cross to a different frequency band (a note change) carry distinctive timing information.
          if (Math.round(target.bin / FREQUENCY_QUANT) === anchorBand) continue;
          targets.push(target);
        }
      }
      targets.sort((a, b) => a.frame - b.frame || Math.abs(a.bin - anchor.bin) - Math.abs(b.bin - anchor.bin));
      for (const target of targets.slice(0, TARGET_PAIRS_PER_PEAK)) {
        if (landmarks.length >= maxLandmarks) break;
        landmarks.push({ hash: landmarkHash(anchor, target), offset: frame });
      }
    }
  }
  return landmarks;
}

/**
 * Turns PCM into a compact landmark fingerprint. Input longer than `maxFrames` is cut at the frame
 * limit, so a very long recording cannot use unbounded memory or CPU.
 */
export function fingerprintAudio(
  pcm: Float32Array,
  sampleRate: number,
  options: { maxFrames?: number; maxLandmarks?: number } = {},
): AudioFingerprint {
  const maxFrames = Math.max(0, Math.floor(options.maxFrames ?? MAX_SONG_FRAMES));
  const maxLandmarks = Math.max(0, Math.floor(options.maxLandmarks ?? MAX_SONG_LANDMARKS));
  const samples = resampleTo16k(pcm, sampleRate);
  const usable = samples.length < FINGERPRINT_FRAME_SIZE
    ? 0
    : 1 + Math.floor((samples.length - FINGERPRINT_FRAME_SIZE) / FINGERPRINT_HOP_SIZE);
  const frameCount = Math.min(usable, maxFrames);
  const landmarks = frameCount ? buildLandmarks(collectPeaks(samples, frameCount), maxLandmarks) : [];
  return {
    version: FINGERPRINT_VERSION,
    sampleRate: FINGERPRINT_SAMPLE_RATE,
    frameSize: FINGERPRINT_FRAME_SIZE,
    hopSize: FINGERPRINT_HOP_SIZE,
    hashes: landmarks.map((item) => item.hash),
    offsets: landmarks.map((item) => item.offset),
    frameCount,
  };
}

type IndexMap = Map<string, number[]>;
const indexCache = new WeakMap<object, IndexMap>();

function indexFor(song: CatalogSong): IndexMap {
  const cached = indexCache.get(song.fingerprint);
  if (cached) return cached;
  const index: IndexMap = new Map();
  const { hashes, offsets } = song.fingerprint;
  for (let i = 0; i < hashes.length && i < offsets.length; i += 1) {
    const list = index.get(hashes[i]);
    if (list) list.push(offsets[i]);
    else index.set(hashes[i], [offsets[i]]);
  }
  indexCache.set(song.fingerprint, index);
  return index;
}

interface ScoreClock {
  now: () => number;
  startedAt: number;
  budgetMs: number;
}

function scoreSong(song: CatalogSong, query: AudioFingerprint, clock: ScoreClock): { score: number; timedOut: boolean } {
  const index = indexFor(song);
  const buckets = new Map<number, number>();
  let best = 0;
  for (let i = 0; i < query.hashes.length; i += 1) {
    const offsets = index.get(query.hashes[i]);
    if (offsets) {
      // A landmark can appear more than once in a song; each matching time offset votes for a cluster.
      for (const songOffset of offsets) {
        const bucket = Math.round((query.offsets[i] - songOffset) / 2);
        const next = (buckets.get(bucket) ?? 0) + 1;
        buckets.set(bucket, next);
        if (next > best) best = next;
      }
    }
    if (i % 250 === 249 && clock.now() - clock.startedAt > clock.budgetMs) return { score: best, timedOut: true };
  }
  return { score: best, timedOut: false };
}

function failedResult(catalogId: string, reason: MatchFailureReason): SongMatchResult {
  return { matched: false, catalogId, reason, score: 0, confidence: 0 };
}

/**
 * Matches a query fingerprint against the catalog. A match needs both a minimum number of shared
 * landmarks and a minimum share of the query landmarks. Everything is deterministic and bounded.
 */
export function matchFingerprint(
  query: AudioFingerprint,
  catalog: { catalogId: string; songs: CatalogSong[] },
  options: { timeBudgetMs?: number; now?: () => number } = {},
): SongMatchResult {
  if (!catalog.songs.length) return failedResult(catalog.catalogId, 'empty-catalog');
  if (query.frameCount < 2) return failedResult(catalog.catalogId, 'too-short');
  if (!query.hashes.length) return failedResult(catalog.catalogId, 'no-match');
  const now = options.now ?? Date.now;
  const startedAt = now();
  const clock: ScoreClock = { now, startedAt, budgetMs: options.timeBudgetMs ?? 300 };
  let bestScore = 0;
  let bestSong: CatalogSong | null = null;
  const maxSongs = Math.min(catalog.songs.length, 5000);
  let timedOut = false;
  for (let s = 0; s < maxSongs; s += 1) {
    const song = catalog.songs[s];
    const scored = scoreSong(song, query, clock);
    if (scored.score > bestScore) {
      bestScore = scored.score;
      bestSong = song;
    }
    if (scored.timedOut || (s % 10 === 9 && now() - startedAt > clock.budgetMs)) { timedOut = true; break; }
    if (bestScore >= 400) break;
  }
  if (timedOut && bestScore < MIN_MATCH_SCORE) return failedResult(catalog.catalogId, 'time-limit');
  const confidence = Math.min(1, bestScore / Math.max(1, query.hashes.length));
  if (!bestSong || bestScore < MIN_MATCH_SCORE || confidence < MIN_MATCH_CONFIDENCE) {
    return failedResult(catalog.catalogId, 'no-match');
  }
  return {
    matched: true,
    catalogId: catalog.catalogId,
    score: bestScore,
    confidence: Math.round(confidence * 1000) / 1000,
    songId: bestSong.id,
    title: bestSong.title,
    artist: bestSong.artist,
    ...(bestSong.album ? { album: bestSong.album } : {}),
  };
}

/** Upper bound for the PCM kept from one listening window. */
export const maxQuerySamples = Math.ceil(MAX_QUERY_SECONDS * FINGERPRINT_SAMPLE_RATE);
