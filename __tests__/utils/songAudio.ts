/** Synthetic melodies and fixture catalog for offline song recognition tests. No real recordings or licenses. */
import { buildCatalogManifest, createCatalogSong } from '../../src/music/songRecognition/catalog';
import type { CatalogManifest, CatalogSong } from '../../src/music/songRecognition/types';

export const MELODY_A = [523.25, 659.25, 783.99, 587.33, 698.46, 493.88, 783.99, 659.25];
export const MELODY_B = [392, 440, 493.88, 349.23, 440, 523.25, 392, 587.33];
export const MELODY_C = [659.25, 659.25, 587.33, 523.25, 440, 392, 440, 493.88];
export const MELODY_UNKNOWN = [300, 800, 350, 750, 420, 900, 310, 680];

/** Builds a melody from sine tones. The same input always produces the same PCM. */
export function synthesizeMelody(
  frequencies: number[],
  options: { noteMs?: number; sampleRate?: number; amplitude?: number } = {},
): Float32Array {
  const noteMs = options.noteMs ?? 220;
  const sampleRate = options.sampleRate ?? 16000;
  const amplitude = options.amplitude ?? 0.35;
  const noteSamples = Math.round((noteMs / 1000) * sampleRate);
  const out = new Float32Array(noteSamples * frequencies.length);
  const fade = Math.min(Math.round(0.005 * sampleRate), Math.floor(noteSamples / 4));
  let cursor = 0;
  for (const freq of frequencies) {
    for (let i = 0; i < noteSamples; i += 1) {
      const edge = Math.min(1, i / Math.max(1, fade), (noteSamples - 1 - i) / Math.max(1, fade));
      out[cursor] = Math.sin((2 * Math.PI * freq * i) / sampleRate) * amplitude * edge;
      cursor += 1;
    }
  }
  return out;
}

/** Adds deterministic low-level background noise, like a quiet room. */
export function addNoise(pcm: Float32Array, level = 0.01, seed = 7): Float32Array {
  let state = seed % 4294967296;
  const out = new Float32Array(pcm.length);
  for (let i = 0; i < pcm.length; i += 1) {
    state = (Math.imul(state, 1664525) + 1013904223) % 4294967296;
    const noise = (state / 4294967295 - 0.5) * 2 * level;
    out[i] = pcm[i] + noise;
  }
  return out;
}

/** Repeats a melody to make a longer clip for time-budget tests. */
export function repeatPcm(pcm: Float32Array, times: number): Float32Array {
  const out = new Float32Array(pcm.length * times);
  for (let i = 0; i < times; i += 1) out.set(pcm, i * pcm.length);
  return out;
}

export const FIXTURE_LICENSE = {
  name: 'Synthetic test catalog license',
  spdx: 'CC0-1.0',
  termsUrl: 'https://example.test/song-catalog-license',
  allowsOfflineRecognition: true,
  allowsLocalStorage: true,
};

export function buildFixtureSongs(): CatalogSong[] {
  return [
    createCatalogSong({ id: 'song-a', title: 'Song A', artist: 'Artist A', album: 'Album A', durationSeconds: 2, pcm: synthesizeMelody(MELODY_A), sampleRate: 16000 }),
    createCatalogSong({ id: 'song-b', title: 'Song B', artist: 'Artist B', durationSeconds: 2, pcm: synthesizeMelody(MELODY_B), sampleRate: 16000 }),
    createCatalogSong({ id: 'song-c', title: 'Song C', artist: 'Artist C', durationSeconds: 2, pcm: synthesizeMelody(MELODY_C), sampleRate: 16000 }),
  ];
}

export function buildTestCatalog(): CatalogManifest {
  return buildCatalogManifest({
    catalogId: 'test-offline-catalog',
    version: '1.0.0',
    generatedAt: '2026-12-25T00:00:00.000Z',
    license: FIXTURE_LICENSE,
    songs: buildFixtureSongs(),
  });
}
