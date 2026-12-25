// The Windows app's cloning voice: a client for the voicebox server that the desktop shell runs (desktop/lib/voicebox.cjs),
// reached only through `atlasHost.voice`. Pure apart from that bridge, so it is tested with a fake host. Nothing here runs on
// Android (it keeps sherpa-onnx) or the browser (no host).
import { clearestPart, decodeWav, encodeWav } from './voiceReference';
import type { Chunk } from './pcmPlayer';

type Reply = { status?: number; json?: unknown; base64?: string; type?: string; __err?: { message: string } };
type VoiceHost = {
  start: (r: Record<string, unknown>) => Promise<{ port?: number; __err?: { message: string } }>;
  request: (r: Record<string, unknown>) => Promise<Reply>;
  stop: () => Promise<boolean>;
  install?: () => Promise<VoiceboxStatus | { __err?: { message: string } }>;
  status?: () => Promise<VoiceboxStatus>;
};

export type VoiceboxStatus = { installed: boolean; running: boolean; installing: boolean; log: string[] };

const host = (): VoiceHost | undefined => (globalThis as { atlasHost?: { voice?: VoiceHost } }).atlasHost?.voice;

/** True when this build has the desktop voice bridge (the Windows app). */
export const voiceboxSupported = (): boolean => !!host();

function must(reply: Reply, what: string): Reply {
  if (reply.__err) throw new Error(reply.__err.message);
  if (reply.status !== undefined && (reply.status < 200 || reply.status >= 300)) {
    const detail = (reply.json as { detail?: unknown } | null)?.detail;
    throw new Error(`${what} failed (${reply.status})${typeof detail === 'string' ? `: ${detail}` : ''}`);
  }
  return reply;
}

/** Where the voice server is: set up, running, or still being downloaded. */
export async function voiceboxStatus(): Promise<VoiceboxStatus> {
  const h = host();
  if (!h) return { installed: false, running: false, installing: false, log: [] };
  if (!h.status) return { installed: true, running: false, installing: false, log: [] };
  return h.status();
}

/** Downloads and prepares the voice server once into the Atlas data folder. */
export async function installVoicebox(): Promise<VoiceboxStatus> {
  const h = host();
  if (!h) throw new Error('The voice lab needs the Windows app.');
  if (!h.install) throw new Error('This build cannot set up the voice server. Update Atlantis first.');
  const r = await h.install();
  if (r && (r as { __err?: { message: string } }).__err) throw new Error((r as { __err: { message: string } }).__err.message);
  return voiceboxStatus();
}

/** Starts the voice server: the one set up in the data folder, or a program the person chose in Settings. */
export async function startVoicebox(opts: { command?: string; args?: string[]; dataDir?: string } = {}): Promise<void> {
  const h = host();
  if (!h) throw new Error('The voice lab needs the Windows app.');
  const r = await h.start({ ...opts, enabled: true });
  if (r.__err) throw new Error(r.__err.message);
}

/**
 * Makes a cloned voice from a recording: checks the sample and keeps its clearest 12 seconds, the same rule as the Android app, makes a profile, then
 * uploads the sample with what was said in it. Returns the profile id.
 */
export async function createClonedVoice(name: string, wav: Uint8Array, referenceText: string, language = 'en'): Promise<string> {
  const h = host();
  if (!h) throw new Error('The voice lab needs the Windows app.');
  if (!name.trim()) throw new Error('Give the voice a name.');
  if (!referenceText.trim()) throw new Error('Type what is said in the recording.');
  const sample = encodeWav(clearestPart(decodeWav(wav))); // the clearest 12 seconds, as a checked mono 16-bit WAV
  const made = must(await h.request({ method: 'POST', path: '/profiles', body: { name: name.trim(), language, voice_type: 'cloned' } }), 'Making the voice');
  const id = (made.json as { id?: string } | null)?.id;
  if (!id) throw new Error('The voice server did not return a voice id.');
  must(await h.request({ method: 'POST', path: `/profiles/${id}/samples`, upload: { filename: 'sample.wav', type: 'audio/wav', base64: toBase64(sample), fields: { reference_text: referenceText.trim() } } }), 'Uploading the recording');
  return id;
}

/** Speaks the text in a cloned voice and returns the WAV bytes. */
export async function speakAs(profileId: string, text: string, language = 'en'): Promise<Uint8Array> {
  const h = host();
  if (!h) throw new Error('The voice lab needs the Windows app.');
  if (!text.trim()) throw new Error('There is nothing to say.');
  const r = must(await h.request({ method: 'POST', path: '/generate/stream', body: { profile_id: profileId, text, language } }), 'Speaking');
  if (!r.base64) throw new Error('The voice server returned no audio.');
  return fromBase64(r.base64);
}

function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
function fromBase64(b64: string): Uint8Array {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

// ---- as a natural voice (the same facade Kokoro and Piper use: engines/tts/neural.ts) -------------------------

const PREFIX = 'voicebox:';
/** A cloned voice's id in the voice list. */
export const voiceboxVoiceId = (profileId: string): string => `${PREFIX}${profileId}`;
export const isVoicebox = (id: string): boolean => id.startsWith(PREFIX);
const profileOf = (id: string): string => id.slice(PREFIX.length);

/** Reads a WAV the voice server returned (16-bit or 32-bit float PCM, any channel count) into mono samples. */
export function wavToChunk(bytes: Uint8Array): Chunk {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (at: number) => String.fromCharCode(bytes[at], bytes[at + 1], bytes[at + 2], bytes[at + 3]);
  if (bytes.length < 44 || tag(0) !== 'RIFF' || tag(8) !== 'WAVE') throw new Error('The voice server did not return a WAV file.');
  let pos = 12, format = 0, channels = 1, rate = 24000, bits = 16;
  while (pos + 8 <= bytes.length) {
    const size = v.getUint32(pos + 4, true);
    if (tag(pos) === 'fmt ') { format = v.getUint16(pos + 8, true); channels = v.getUint16(pos + 10, true) || 1; rate = v.getUint32(pos + 12, true); bits = v.getUint16(pos + 22, true); }
    if (tag(pos) === 'data') {
      const start = pos + 8;
      const end = Math.min(bytes.length, start + (size === 0xffffffff || size === 0 ? bytes.length : size)); // a streamed WAV may not know its length
      const step = bits / 8;
      if (!((format === 1 && bits === 16) || (format === 3 && bits === 32))) throw new Error('The voice server returned audio in a format Atlantis cannot play.');
      const frames = Math.floor((end - start) / (step * channels));
      const samples = new Float32Array(frames);
      for (let i = 0; i < frames; i++) {
        let sum = 0;
        for (let c = 0; c < channels; c++) { const at = start + (i * channels + c) * step; sum += format === 1 ? v.getInt16(at, true) / 32768 : v.getFloat32(at, true); }
        samples[i] = sum / channels;
      }
      return { samples, rate };
    }
    pos += 8 + size + (size % 2);
  }
  throw new Error('The voice server returned a WAV file with no audio.');
}

/** Checks the voice server is running and the voice exists. */
export async function loadVoicebox(id: string): Promise<void> {
  const h = host();
  if (!h) throw new Error('Cloned voices need the Windows app.');
  must(await h.request({ method: 'GET', path: '/health' }), 'The voice server');
  must(await h.request({ method: 'GET', path: `/profiles/${profileOf(id)}` }), 'Finding the voice');
}

export async function synthVoicebox(text: string, id: string): Promise<Chunk> {
  return wavToChunk(await speakAs(profileOf(id), text));
}

/** The cloned voices on the server, as voice list entries. Empty when the server is not running or this is not Windows. */
export async function installedVoicebox(): Promise<{ id: string; bytes: number; name: string }[]> {
  const h = host();
  if (!h) return [];
  try {
    const r = await h.request({ method: 'GET', path: '/profiles' });
    const list = Array.isArray(r.json) ? (r.json as { id?: unknown; name?: unknown; voice_type?: unknown }[]) : [];
    return list.filter((p) => typeof p.id === 'string' && (p.voice_type === undefined || p.voice_type === 'cloned')).map((p) => ({ id: voiceboxVoiceId(String(p.id)), bytes: 0, name: typeof p.name === 'string' && p.name ? p.name : String(p.id) }));
  } catch { return []; }
}

export async function removeVoicebox(id: string): Promise<void> {
  const h = host();
  if (h) must(await h.request({ method: 'DELETE', path: `/profiles/${profileOf(id)}` }), 'Deleting the voice');
}
