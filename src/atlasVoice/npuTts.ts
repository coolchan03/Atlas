/**
 * Neural text-to-speech through llama.rn's TTS API, with the Hexagon NPU (HTP) as
 * the first backend on Android. llama.rn's README lists Qwen3-TTS 0.6B and
 * OuteTTS 0.3 as tested on Snapdragon 8 Elite HTP; a CPU attempt follows if the
 * NPU cannot load the model, and the result says which backend made the audio.
 *
 * This is an experimental companion to the sherpa-onnx voices in neural.ts. It
 * makes a WAV file for one phrase and plays it; it does not replace the main
 * reading voice yet.
 */
import { NativeModules, Platform } from 'react-native';
import RNFS from 'react-native-fs';
import { initLlama } from 'llama.rn';
import { create } from 'zustand';
import { formatBytes } from '../utils/formatBytes';
import * as nativeAudioPlayer from './nativeAudioPlayer';
import logger from '../utils/logger';

export interface NpuVoiceModel {
  id: string;
  name: string;
  desc: string;
  repo: string;
  backboneFile: string;
  codecFile: string;
  backboneBytes: number;
  codecBytes: number;
  /** Builtin codec voice name, when the family has one. */
  speaker?: string;
  /** Style instruction, for models whose capabilities allow it. */
  instruct?: string;
  /** Fixed sampling cutoff for OuteTTS (README recommends top_k 4). */
  topK?: number;
}

export const NPU_TTS_MODELS: NpuVoiceModel[] = [
  {
    id: 'outetts-03-1b',
    name: 'OuteTTS 0.3 1B (NPU)',
    desc: 'Small and quick. Its first word is sometimes unclear, which is a known trait of this model.',
    repo: 'BricksDisplay/OuteTTS-0.3-1B-GGUF',
    backboneFile: 'OuteTTS-0.3-1B-Q4_K_M.gguf',
    codecFile: 'codec-q4_k_m.gguf',
    backboneBytes: 745493280,
    codecBytes: 112003136,
    topK: 4,
  },
  {
    id: 'qwen3-tts-06b',
    name: 'Qwen3-TTS 0.6B (NPU)',
    desc: 'Natural built-in voice and style instructions. Larger download and more memory.',
    repo: 'BricksDisplay/Qwen3-TTS-12Hz-0.6B-CustomVoice-GGUF',
    backboneFile: 'qwen3-tts-0.6b-customvoice-q4_k_m.gguf',
    codecFile: 'codec-q4_k_m.gguf',
    backboneBytes: 396700384,
    codecBytes: 1286698464,
    speaker: 'ryan',
    instruct: 'Speak clearly and naturally.',
  },
];

export const NPU_VOICE_TEST_TEXT = 'Hello. This is how I sound on the NPU.';

export const totalModelBytes = (model: NpuVoiceModel): number =>
  model.backboneBytes + model.codecBytes;

export const findNpuVoiceModel = (id: string): NpuVoiceModel | undefined =>
  NPU_TTS_MODELS.find((model) => model.id === id);

export const modelDownloadUrl = (model: NpuVoiceModel, file: string): string =>
  `https://huggingface.co/${  model.repo  }/resolve/main/${  file}`;

export const npuVoiceDir = (id: string): string =>
  `${RNFS.DocumentDirectoryPath  }/npu-voices/${  id}`;

export const isNpuVoicePlatform = (): boolean =>
  Platform.OS === 'android' || Platform.OS === 'ios';

export interface InitCandidate {
  label: string;
  usedNpu: boolean;
  params: {
    model: string;
    n_ctx: number;
    n_gpu_layers: number;
    devices?: string[];
  };
}

/** HTP first on Android; a CPU attempt always follows so other phones can still speak. */
export function npuInitCandidates(backbonePath: string, htpAvailable: boolean): InitCandidate[] {
  const candidates: InitCandidate[] = [];
  if (htpAvailable) {
    candidates.push({
      label: 'NPU',
      usedNpu: true,
      params: { model: backbonePath, n_ctx: 2048, n_gpu_layers: 99, devices: ['HTP*'] },
    });
  }
  candidates.push({
    label: 'CPU',
    usedNpu: false,
    params: { model: backbonePath, n_ctx: 2048, n_gpu_layers: 0 },
  });
  return candidates;
}

/** Split text into speakable pieces. Each piece ends with punctuation so the voice stops. */
export function splitForTts(raw: string, maxChars = 160): string[] {
  const clean = raw.replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const sentences = clean.match(/[^.!?]+[.!?]+|[^.!?]+$/g) ?? [clean];
  const out: string[] = [];
  let current = '';
  const pushCurrent = () => {
    if (current.trim()) out.push(current.trim());
    current = '';
  };
  for (const sentence of sentences) {
    let piece = sentence.trim();
    if (!piece) continue;
    if (piece.length > maxChars) {
      pushCurrent();
      const words = piece.split(' ');
      let line = '';
      for (const word of words) {
        if (line && (line.length + word.length + 1) > maxChars) {
          out.push(line);
          line = word;
        } else {
          line = line ? `${line  } ${  word}` : word;
        }
      }
      current = line;
      continue;
    }
    if (current && (current.length + piece.length + 1) > maxChars) pushCurrent();
    current = current ? `${current  } ${  piece}` : piece;
  }
  pushCurrent();
  return out.map((part) => (/[.!?]$/.test(part) ? part : `${part  }.`));
}

/** 16-bit mono PCM WAV bytes from float samples in the range -1..1. */
export function encodeWav(sampleRate: number, samples: ArrayLike<number>): Uint8Array {
  const dataBytes = samples.length * 2;
  const out = new Uint8Array(44 + dataBytes);
  const view = new DataView(out.buffer);
  const ascii = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) out[offset + i] = text.charCodeAt(i);
  };
  ascii(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  ascii(8, 'WAVE');
  ascii(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  ascii(36, 'data');
  view.setUint32(40, dataBytes, true);
  for (let i = 0; i < samples.length; i++) {
    const value = Math.max(-1, Math.min(1, Number(samples[i]) || 0));
    view.setInt16(44 + i * 2, value < 0 ? value * 0x8000 : value * 0x7fff, true);
  }
  return out;
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** Base64 of bytes, without a dependency on Buffer or btoa. */
export function bytesToBase64(bytes: Uint8Array): string {
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const b = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const c = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const triple = a * 65536 + b * 256 + c;
    parts.push(B64[Math.floor(triple / 262144)]);
    parts.push(B64[Math.floor(triple / 4096) % 64]);
    parts.push(i + 1 < bytes.length ? B64[Math.floor(triple / 64) % 64] : '=');
    parts.push(i + 2 < bytes.length ? B64[triple % 64] : '=');
  }
  return parts.join('');
}

interface NpuVoiceState {
  installed: Record<string, boolean>;
  progress: Record<string, number>;
  synthesizing: boolean;
  status: string | null;
  error: string | null;
  set: (patch: Partial<Omit<NpuVoiceState, 'set'>>) => void;
}

export const useNpuVoiceState = create<NpuVoiceState>((set) => ({
  installed: {},
  progress: {},
  synthesizing: false,
  status: null,
  error: null,
  set: (patch) => set(patch),
}));

export async function isNpuVoiceInstalled(id: string): Promise<boolean> {
  const model = findNpuVoiceModel(id);
  if (!model) return false;
  const dir = npuVoiceDir(id);
  const files = [model.backboneFile, model.codecFile];
  const checks = await Promise.all(files.map(async (file) => {
    const stat = await RNFS.stat(`${dir  }/${  file}`).catch(() => null);
    return !!stat && Number(stat.size) > 0;
  }));
  return checks.every(Boolean);
}

export async function refreshInstalledNpuVoices(): Promise<void> {
  const installed: Record<string, boolean> = {};
  for (const model of NPU_TTS_MODELS) {
    installed[model.id] = await isNpuVoiceInstalled(model.id);
  }
  useNpuVoiceState.getState().set({ installed });
}

function setFractionProgress(id: string, done: number, total: number): void {
  const fraction = total > 0 ? Math.max(0, Math.min(1, done / total)) : 0;
  const progress = { ...useNpuVoiceState.getState().progress, [id]: fraction };
  useNpuVoiceState.getState().set({ progress });
}

async function downloadOne(opts: { model: NpuVoiceModel; file: string; bytesBefore: number; total: number }): Promise<void> {
  const { model, file, bytesBefore, total } = opts;
  const dir = npuVoiceDir(model.id);
  const dest = `${dir}/${file}`;
  const part = `${dest}.part`;
  if (await RNFS.exists(part)) await RNFS.unlink(part);
  const { promise } = RNFS.downloadFile({
    fromUrl: modelDownloadUrl(model, file),
    toFile: part,
    begin: () => {
      setFractionProgress(model.id, bytesBefore, total);
    },
    progress: (res: any) => {
      setFractionProgress(model.id, bytesBefore + (Number(res?.bytesWritten) || 0), total);
    },
  });
  const result: any = await promise;
  if (result?.statusCode && (result.statusCode < 200 || result.statusCode >= 300)) {
    throw new Error(`Download failed with HTTP ${  result.statusCode}`);
  }
  if (await RNFS.exists(dest)) await RNFS.unlink(dest);
  await RNFS.moveFile(part, dest);
}

export async function downloadNpuVoice(id: string): Promise<void> {
  const model = findNpuVoiceModel(id);
  if (!model) throw new Error('Unknown NPU voice model.');
  const dir = npuVoiceDir(id);
  const total = totalModelBytes(model);
  useNpuVoiceState.getState().set({ error: null });
  setFractionProgress(id, 0, total);
  try {
    if (!(await RNFS.exists(dir))) await RNFS.mkdir(dir);
    await downloadOne({ model, file: model.backboneFile, bytesBefore: 0, total });
    await downloadOne({ model, file: model.codecFile, bytesBefore: model.backboneBytes, total });
    await refreshInstalledNpuVoices();
  } catch (error: any) {
    logger.warn('[NpuTts] Download failed:', error);
    throw new Error(error?.message || 'The voice model could not be downloaded.');
  } finally {
    const progress = { ...useNpuVoiceState.getState().progress };
    delete progress[id];
    useNpuVoiceState.getState().set({ progress });
  }
}

export async function deleteNpuVoice(id: string): Promise<void> {
  const dir = npuVoiceDir(id);
  if (await RNFS.exists(dir)) await RNFS.unlink(dir);
  await refreshInstalledNpuVoices();
}

interface LoadedVoice {
  ctx: any;
  caps: any;
  usedNpu: boolean;
}

async function openVoiceContext(model: NpuVoiceModel): Promise<LoadedVoice> {
  const dir = npuVoiceDir(model.id);
  const errors: string[] = [];
  const candidates = npuInitCandidates(`${dir  }/${  model.backboneFile}`, Platform.OS === 'android');
  for (const candidate of candidates) {
    let ctx: any = null;
    try {
      useNpuVoiceState.getState().set({ status: `Loading ${  model.name  } on the ${  candidate.label  }…` });
      ctx = await initLlama(candidate.params as any);
      const vocoder = await ctx.initVocoder({ path: `${dir  }/${  model.codecFile}`, use_gpu: false });
      if (!vocoder) throw new Error('the codec did not load');
      const caps = await ctx.getTTSCapabilities();
      return { ctx, caps, usedNpu: candidate.usedNpu };
    } catch (error: any) {
      errors.push(`${candidate.label  }: ${  error?.message || String(error)}`);
      if (ctx?.release) await ctx.release().catch(() => undefined);
    }
  }
  throw new Error(`The neural voice could not start. ${  errors.join('; ')}`);
}

async function synthesizeChunk(loaded: LoadedVoice, model: NpuVoiceModel, text: string): Promise<number[]> {
  const { ctx, caps } = loaded;
  const builtin = Array.isArray(caps?.builtinVoices) ? caps.builtinVoices : [];
  const hasSpeaker = !!model.speaker && builtin.some((voice: any) => voice.name === model.speaker);
  const formatted = await ctx.getFormattedAudioCompletion({
    prompt: text,
    ...(hasSpeaker ? { speaker: model.speaker } : {}),
    ...(caps?.canTakeInstruct && model.instruct ? { instruct: model.instruct } : {}),
  });
  const params: Record<string, unknown> = {
    ...formatted.completionParams,
    seed: 42,
    n_predict: 2048,
  };
  if (hasSpeaker) params.speaker = model.speaker;
  if (model.topK) params.top_k = model.topK;
  const result: any = await ctx.completion(params);
  const raw = result?.audio_latents?.length
    ? await ctx.decodeAudioLatents(result.audio_latents)
    : await ctx.decodeAudioTokens(result?.audio_tokens ?? []);
  return Array.from(raw as ArrayLike<number>);
}

export interface NpuSynthesizeResult {
  path: string;
  usedNpu: boolean;
  sampleRate: number;
  seconds: number;
}

export async function synthesizeNpuVoice(id: string, text: string): Promise<NpuSynthesizeResult> {
  const model = findNpuVoiceModel(id);
  if (!model) throw new Error('Unknown NPU voice model.');
  const chunks = splitForTts(text);
  if (!chunks.length) throw new Error('Enter some text to speak.');
  if (!(await isNpuVoiceInstalled(id))) throw new Error('Download the voice model first.');
  useNpuVoiceState.getState().set({ synthesizing: true, error: null, status: 'Loading voice model…' });
  let loaded: LoadedVoice | null = null;
  try {
    loaded = await openVoiceContext(model);
    useNpuVoiceState.getState().set({ status: `Making speech on the ${  loaded.usedNpu ? 'NPU' : 'CPU'  }…` });
    const sampleRate = (await loaded.ctx.getAudioSampleRate()) || 24000;
    const samples: number[] = [];
    for (const chunk of chunks) {
      const pcm = await synthesizeChunk(loaded, model, chunk);
      for (const sample of pcm) samples.push(sample);
    }
    if (!samples.length) throw new Error('The voice model returned no audio.');
    const outDir = `${RNFS.CachesDirectoryPath  }/npu-voice`;
    if (!(await RNFS.exists(outDir))) await RNFS.mkdir(outDir);
    const path = `${outDir  }/${  id  }-${  Date.now()  }.wav`;
    await RNFS.writeFile(path, bytesToBase64(encodeWav(sampleRate, samples)), 'base64');
    return { path, usedNpu: loaded.usedNpu, sampleRate, seconds: samples.length / sampleRate };
  } catch (error: any) {
    const message = error?.message || 'The neural voice failed.';
    useNpuVoiceState.getState().set({ error: message });
    throw new Error(message);
  } finally {
    if (loaded) {
      await loaded.ctx.releaseVocoder?.().catch(() => undefined);
      await loaded.ctx.release?.().catch(() => undefined);
    }
    useNpuVoiceState.getState().set({ synthesizing: false, status: null });
  }
}

export async function playNpuAudio(path: string): Promise<void> {
  const native: any = NativeModules.AtlasTts;
  if (Platform.OS === 'android' && native?.labPlayWithAndroid) {
    await native.labPlayWithAndroid(path);
    return;
  }
  if (nativeAudioPlayer.isAvailable()) {
    nativeAudioPlayer.play([path]);
    return;
  }
  throw new Error('Audio playback is not available on this device.');
}

export function stopNpuAudio(): void {
  const native: any = NativeModules.AtlasTts;
  if (native?.labStop) native.labStop().catch(() => undefined);
  if (nativeAudioPlayer.isAvailable()) nativeAudioPlayer.stop();
}

export function npuVoiceSizeLabel(model: NpuVoiceModel): string {
  return formatBytes(totalModelBytes(model));
}
