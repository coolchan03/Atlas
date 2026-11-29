/**
 * Reading and writing 16-bit PCM WAV files as arrays of numbers between -1 and 1, so the editor works the same on Android, in the browser
 * and on Windows. Stereo is mixed to mono (a voice recording rarely needs more) and the editor says so. Pure.
 */
import { readPcm16 } from '../atlasVoice/wavTrim';

export interface Audio { rate: number; samples: Float32Array; /** The file had more than one channel and was mixed down. */ mixedDown: boolean }

export function decodeWav(bytes: Uint8Array): Audio | null {
  const pcm = readPcm16(bytes);
  if (!pcm) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const frames = pcm.dataLength / (2 * pcm.channels);
  const out = new Float32Array(frames);
  for (let i = 0; i < frames; i++) {
    let sum = 0;
    for (let c = 0; c < pcm.channels; c++) sum += view.getInt16(pcm.dataStart + (i * pcm.channels + c) * 2, true);
    out[i] = sum / pcm.channels / 32768;
  }
  return { rate: pcm.rate, samples: out, mixedDown: pcm.channels > 1 };
}

export function encodeWav(audio: { rate: number; samples: Float32Array }): Uint8Array {
  const { rate, samples } = audio;
  const bytes = new Uint8Array(44 + samples.length * 2);
  const view = new DataView(bytes.buffer);
  const text = (at: number, s: string): void => { for (let i = 0; i < s.length; i++) bytes[at + i] = s.charCodeAt(i); };
  text(0, 'RIFF'); view.setUint32(4, 36 + samples.length * 2, true); text(8, 'WAVE'); text(12, 'fmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true); view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true); text(36, 'data'); view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) view.setInt16(44 + i * 2, Math.max(-32768, Math.min(32767, Math.round(samples[i] * 32768))), true);
  return bytes;
}
