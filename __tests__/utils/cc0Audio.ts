/** Reads the checked-in CC0 16-bit mono 16 kHz WAV clips used by real-audio matcher tests. */
import fs from 'node:fs';
import path from 'node:path';

const FIXTURE_DIR = path.join(__dirname, '../fixtures/cc0');

export const CC0_CLIPS = {
  musicBox6: 'music-box-6-18s-4s.wav',
  badGuysHq: 'bad-guys-hq-25s-4s.wav',
  unknownRiverSpirit: 'unknown-river-spirit-2s-4s.wav',
} as const;

export function readCc0Clip(name: string): Float32Array {
  const buf = fs.readFileSync(path.join(FIXTURE_DIR, name));
  if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') {
    throw new Error(`CC0 fixture is not a WAV file: ${name}`);
  }
  let offset = 12;
  while (offset + 8 <= buf.length) {
    const id = buf.toString('ascii', offset, offset + 4);
    const size = buf.readUInt32LE(offset + 4);
    if (id === 'data') {
      const samples = new Float32Array(Math.floor(size / 2));
      for (let i = 0; i < samples.length; i += 1) samples[i] = buf.readInt16LE(offset + 8 + i * 2) / 32768;
      return samples;
    }
    offset += 8 + size + (size % 2);
  }
  throw new Error(`CC0 WAV fixture has no data chunk: ${name}`);
}
