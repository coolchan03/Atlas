import { logIgnored } from '../utils/logIgnored';
/**
 * Podcast and briefing playback from pre-rendered audio. Each line is saved as a small WAV
 * in its host's voice ahead of time (a whole briefing right after it is written, and always
 * a few lines ahead of what is playing), then played from the file. Speaking each line live
 * meant the voice engine generated it only when its turn came: a wait before the first line
 * and a gap between lines. Falls back to live speech for a line that cannot be rendered.
 */
import RNFS from 'react-native-fs';
import { sha256 } from 'js-sha256';
import { audioSessionManager } from '../services/audioSessionManager';
import { canPreRender, speakAndWait, synthesizeLineToFile } from './tts';
import { hostVoices, pickedHostVoice, restoreSavedVoice, withVoice } from './neural';
import { fromBase64, trimWavSilence } from './wavTrim';
import { useVoiceProfiles } from './profiles';
import { profileCacheKey, profileForKey } from './hostVoiceKeys';
import { makeJingle, wavBytes, toBase64, jingleSeconds, JINGLE_PEAK, type JingleKind, type JingleVolume } from './jingles';
import { useAtlasVoiceStore } from './store';
import logger from '../utils/logger';
import { noteBriefTrace } from './briefTrace';

/** A [POD] line for the Debug Logs and for the briefing's own "What just happened" trace. */
function podNote(level: 'log' | 'warn', message: string): void { logger[level](message); noteBriefTrace(message); }

export interface CastLine { text: string; pitch: number; voice?: string }

const AHEAD = 3;
/** Episodes whose audio is kept; older ones are deleted (they can be rendered again). */
const KEEP_EPISODES = 6;
const root = () => `${RNFS.CachesDirectoryPath}/podcast-audio`;
const dir = (key: string) => `${root()}/${key.replace(/[^\w-]/g, '_')}`;
const pathFor = (key: string, i: number, line: CastLine) => {
  const { neuralVoice, rate } = useAtlasVoiceStore.getState();
  const profile = profileForKey(line.voice, useVoiceProfiles.getState().profiles);
  // A different downloaded TTS model can use identical speaker names with different audio, and a changed or re-recorded profile must not reuse an old file.
  const voice = profile ? profileCacheKey(profile) : `${neuralVoice || 'system'}|${line.voice ?? ''}`;
  return `${dir(key)}/${i}-${sha256(String(voice).concat('|', String(line.voice ? 1 : line.pitch), '|', String(rate), '|', String(line.text))).slice(0, 12)}.wav`;
};

/** The voice and pitch for each host: chosen or automatic voices, or pitch alone with one voice. */
export function castLine(host: string, hosts: number, voices: { name: string }[]): { voice: string; pitch: number } {
  const i = host === 'A' ? 0 : host === 'B' ? 1 : 2;
  // A voice the person picked for this host (a saved or cloned voice too) is used whatever the loaded engine offers.
  const picked = pickedHostVoice(i, voices);
  if (picked) return { voice: picked, pitch: 1 };
  if (voices.length >= 2) { const names = hostVoices(voices); return { voice: names[i % names.length], pitch: 1 }; }
  return { voice: '', pitch: hosts === 1 ? 1 : [1.12, 0.86, 1.0][i] };
}

/** Every line is saved ahead (a cast told apart only by pitch is saved with each host's pitch), so nothing is spoken live and no line waits. */
const renderable = (_items: CastLine[]) => canPreRender();

/** A single voice engine is shared by all episodes. Playback takes priority over background rendering. */
type RenderJob = { path: string; run: () => Promise<string | null>; resolve: (path: string | null) => void };
const queued: RenderJob[] = [];
const pending = new Map<string, Promise<string | null>>();
let rendering = false;
let pumpScheduled = false;
/** A saved voice profile is loaded into the engine for its lines; the normal voice is put back when the queue runs dry. */
let borrowedVoice = false;
/** Starts the queue on the next tick, so lines asked for together are all queued, in order, before the first one starts. */
function schedulePump(): void {
  if (pumpScheduled) return;
  pumpScheduled = true;
  void Promise.resolve().then(() => { pumpScheduled = false; pump(); });
}

function pump(): void {
  if (rendering) return;
  const next = queued.shift();
  if (!next) {
    if (borrowedVoice) { borrowedVoice = false; podNote('log', '[POD] render queue empty: putting your saved voice back'); restoreSavedVoice().catch(() => undefined); }
    return;
  }
  rendering = true;
  void next.run().then(next.resolve, () => next.resolve(null)).finally(() => {
    pending.delete(next.path);
    rendering = false;
    pump();
  });
}

function prioritize(path: string): void {
  const index = queued.findIndex((job) => job.path === path);
  if (index > 0) queued.unshift(...queued.splice(index, 1));
}

/** Render once per file, moving requested playback ahead of queued background work. */
function render(ref: { key: string; items: CastLine[]; i: number }, urgent = false): Promise<string | null> {
  const { key, items, i } = ref;
  const path = pathFor(key, i, items[i]);
  const known = pending.get(path);
  if (known) {
    if (urgent) prioritize(path);
    return known;
  }
  let finish!: (result: string | null) => void;
  const result = new Promise<string | null>((resolve) => { finish = resolve; });
  pending.set(path, result);
  const job: RenderJob = {
    path,
    resolve: finish,
    run: async () => {
      try {
        if (await RNFS.exists(path)) { podNote('log', `[POD] line ${i}: already rendered (no wait)`); return path; }
        await RNFS.mkdir(dir(key));
        const t0 = Date.now();
        const profile = profileForKey(items[i].voice, useVoiceProfiles.getState().profiles);
        if (profile) {
          borrowedVoice = true;
          podNote('log', `[POD] line ${i}: borrowing voice ${profile.voiceId}#${profile.sid} for a host`);
        } else if (borrowedVoice) {
          borrowedVoice = false;
          podNote('log', `[POD] line ${i}: ordinary voice after a borrowed one: the saved voice is loaded first`);
        }
        // Load the voice this line needs AND make the line as one step: another feature borrowing the engine in between (a chat reply in an
        // agent's voice, a reading) can no longer leave this line made by the wrong voice and saved under the right voice's file name.
        const out = await withVoice(
          profile ? { id: profile.voiceId, sid: profile.sid, referenceId: profile.referenceId } : null,
          () => synthesizeLineToFile(items[i].text, { voice: profile ? '' : items[i].voice ?? '', path, pitch: items[i].voice ? 1 : items[i].pitch }),
        );
        const saved = await trimRenderedLine(out);
        podNote('log', `[POD] line ${i}: rendered in ${((Date.now() - t0) / 1000).toFixed(1)}s (${items[i].text.length} chars, voice "${items[i].voice ?? ''}")${saved ? ', '.concat(String(saved.toFixed(2)), 's of silence trimmed') : ''}`);
        return out;
      } catch (e: any) {
        podNote('warn', `[POD] could not render line ${i}: ${e?.message ?? e}`);
        return null;
      }
    },
  };
  if (urgent) queued.unshift(job); else queued.push(job);
  schedulePump();
  return result;
}

/**
 * Cuts the silence a voice leaves at both ends of a rendered line, once, when it is made, so the background player (which plays whole files) does
 * not stack it on the designed pause between stories. Returns the seconds saved. Best effort: any problem leaves the line as the voice made it.
 */
async function trimRenderedLine(path: string): Promise<number> {
  try {
    const bytes = fromBase64(await RNFS.readFile(path, 'base64'));
    const trimmed = trimWavSilence(bytes);
    if (!trimmed) return 0;
    const tmp = `${path}.trim`;
    await RNFS.writeFile(tmp, toBase64(trimmed), 'base64');
    await RNFS.unlink(path);
    try { await RNFS.moveFile(tmp, path); } catch { await RNFS.copyFile(tmp, path); await RNFS.unlink(tmp).catch(() => undefined); }
    const rate = u32LE(bytes, 24) || 22050;
    return (bytes.length - trimmed.length) / (rate * 2);
  } catch { return 0; }
}
const u32LE = (b: Uint8Array, at: number): number => (b[at] | (b[at + 1] << 8) | (b[at + 2] << 16) | (b[at + 3] << 24)) >>> 0;

/** Deletes the audio of all but the newest episodes, so the cache does not grow forever. */
export async function pruneEpisodes(keepKey: string): Promise<void> {
  try {
    const dirs = (await RNFS.readDir(root())).filter((d) =>
      d.isDirectory() && d.path !== dir(keepKey) && !d.path.endsWith('/_jingles') &&
      ![...pending.keys()].some((path) => path.startsWith(`${d.path}/`)));
    const newest = dirs.sort((a, b) => (b.mtime?.getTime() ?? 0) - (a.mtime?.getTime() ?? 0));
    for (const d of newest.slice(KEEP_EPISODES - 1)) {
      for (const p of [...pending.keys()]) if (p.startsWith(`${d.path}/`)) pending.delete(p);
      await RNFS.unlink(d.path);
    }
  } catch (skippedError) { /* nothing cached yet */ logIgnored('podcastAudio.ts line 165')(skippedError); }
}

/** Renders a whole episode in the background (right after a briefing is written). */
export function preRenderEpisode(key: string, items: CastLine[]): void {
  if (!renderable(items)) return;
  pruneEpisodes(key).catch(() => undefined);
  items.forEach((_, i) => { render({ key, items, i }).catch(() => undefined); });
}

/**
 * Renders every line of an episode now (the ones already saved cost nothing) and says when all are ready, for saving the whole show as
 * one audio file. `onProgress` is told how many lines are done. False when a line could not be made or this phone cannot save speech.
 */
export async function renderEpisode(key: string, items: CastLine[], onProgress?: (done: number, total: number) => void): Promise<boolean> {
  if (!renderable(items)) return false;
  let done = 0;
  const made = await Promise.all(items.map((_, i) => render({ key, items, i }).then((path) => { onProgress?.(++done, items.length); return path; })));
  return made.every(Boolean);
}

let sessionReady = false;
let ctx: any = null;
let source: any = null;
let stopToken = 0;
let settleCurrent: ((result: PlayResult) => void) | null = null;
/** Decoded audio by file, so the next line is ready to start the moment the current one ends. */
const decoded = new Map<string, Promise<any>>();

function audioContext(): any {
  if (!ctx) { const { AudioContext } = require('react-native-audio-api'); ctx = new AudioContext(); }
  return ctx;
}

function decode(path: string): Promise<any> {
  let d = decoded.get(path);
  if (!d) {
    // A release build on Android reads any path without "file://" as a bundled asset and fails ("Failed to resolve asset").
    d = Promise.resolve(audioContext().decodeAudioData(path.startsWith('file://') ? path : `file://${path}`));
    decoded.set(path, d);
    d.catch(() => decoded.delete(path)); // a file that cannot be decoded is tried again, and fails for real, when played
    if (decoded.size > 6) decoded.delete(decoded.keys().next().value as string);
  }
  return d;
}

/**
 * Where the speech starts and ends in a rendered line: voices leave a quarter second or more of silence at the start and
 * end of every file, which made a gap between each line. Returns seconds (offset, and how long to play).
 */
export function speechSpan(samples: ArrayLike<number>, sampleRate: number): { offset: number; duration: number } {
  const total = samples.length / sampleRate;
  // Low and a generous lead: a soft opening vowel ("I", "I'm") fades in below a loud threshold, and cutting into that fade is heard as a glitch on the first sound.
  const quiet = 0.004;
  let first = 0;
  while (first < samples.length && Math.abs(samples[first]) < quiet) first++;
  let last = samples.length - 1;
  while (last > first && Math.abs(samples[last]) < quiet) last--;
  if (first >= last) return { offset: 0, duration: total };
  const offset = Math.max(0, first / sampleRate - 0.12);
  const end = Math.min(total, last / sampleRate + 0.08);
  return { offset, duration: Math.max(0.05, end - offset) };
}

/** 'ended' (played through), 'stopped' (the listener stopped it) or 'failed' (the file could not be played). */
type PlayResult = 'ended' | 'stopped' | 'failed';

/** `whole` plays the file as it is: a tune has no silence to trim, and trimming could cut its quiet tail. */
function playFile(path: string, whole = false): Promise<PlayResult> {
  const token = stopToken;
  return new Promise((resolve) => {
    let finished = false;
    const finish = (result: PlayResult) => {
      if (finished) return;
      finished = true;
      if (settleCurrent === finish) settleCurrent = null;
      resolve(result);
    };
    (async () => {
      // Playback-session setup happens once per listening session, not every 20 seconds.
      if (!sessionReady) { await audioSessionManager.ensurePlayback(); sessionReady = true; }
      // On Android the AudioContext can be suspended (e.g. after a stop or background). Resume it.
      const actx = audioContext();
      if (actx.state === 'suspended') { try { await actx.resume(); } catch (skippedError) { /* carry on */ logIgnored('podcastAudio.ts line 248')(skippedError); } }
      const buffer = await decode(path);
      decoded.delete(path);
      if (token !== stopToken) { finish('stopped'); return; }
      const node = actx.createBufferSource();
      node.buffer = buffer;
      node.connect(actx.destination);
      if (speed !== 1 && node.playbackRate) node.playbackRate.value = speed;
      node.onEnded = () => { if (source === node) source = null; finish(token === stopToken ? 'ended' : 'stopped'); };
      source = node;
      settleCurrent = finish;
      let span = { offset: 0, duration: buffer.duration as number };
      if (!whole) { try { span = speechSpan(buffer.getChannelData(0), buffer.sampleRate); } catch (skippedError) { /* play the whole file */ logIgnored('podcastAudio.ts line 260')(skippedError); } }
      node.start(0, span.offset, span.duration);
    })().catch((e) => { podNote('warn', `[POD] playback failed: ${e?.message ?? e}`); finish(token === stopToken ? 'failed' : 'stopped'); });
  });
}

/**
 * Plays line i of an episode: from its saved file when possible (rendering the next lines
 * meanwhile), otherwise spoken live. Resolves false when stopped.
 */
export async function playLine(key: string, items: CastLine[], i: number): Promise<boolean> {
  const line = items[i];
  if (!renderable(items)) {
    podNote('warn', '[POD] this phone cannot save speech to a file, so every line is spoken live (expect a long silence before each)');
    return speakAndWait(line.text, { pitch: line.pitch, voice: line.voice || '' });
  }
  const token = stopToken;
  // This line first, then the next few behind it, so it never waits for the others.
  // Queue the next lines in reverse priority order, then put this line first.
  for (let k = Math.min(items.length - 1, i + AHEAD); k > i; k--) render({ key, items, i: k }, true).catch(() => undefined);
  const current = render({ key, items, i }, true);
  // And the next line is decoded now, while this one plays, so the gap between lines is not a decode.
  if (i + 1 < items.length) render({ key, items, i: i + 1 }).then((next) => { if (next) decode(next).catch(() => undefined); }).catch(() => undefined);
  const path = await current;
  if (token !== stopToken) return false;
  if (!path) {
    podNote('warn', `[POD] line ${i}: no rendered file, speaking it live (expect a long silence first)`);
    return speakAndWait(line.text, { pitch: line.pitch, voice: line.voice || '' });
  }
  // A saved file the system could not play (cleared from the cache, cut short): forget it and say the
  // line live instead of ending the whole podcast.
  const result = await playFile(path);
  if (result === 'failed' && token === stopToken) {
    pending.delete(path);
    await RNFS.unlink(path).catch(() => undefined);
    return speakAndWait(line.text, { pitch: line.pitch, voice: line.voice || '' });
  }
  return result === 'ended' && token === stopToken;
}

let speed = 1;
/** How fast saved lines play from now on (1 is as recorded). Spoken-live lines are not affected. */
export function setPodcastSpeed(x: number): void { speed = x > 0 ? x : 1; }

export interface NativeEpisodeQueueOpts {
  from: number;
  tunes?: { storyStarts: number[]; /** play the opening tune even when starting part-way (resuming) */ intro?: boolean; /** quiet gap after the chime before each story, in seconds */ pauseSeconds?: number };
  jingleVolume?: JingleVolume;
  /** playback speed: a gap is made longer by this much so it still lasts the same time once played faster */
  speed?: number;
}

/** One file in the native queue: a tune, a quiet gap, or a line of speech (which has its line number and can be made on demand). */
interface QueueUnit { line?: number; path: () => Promise<string>; ready: () => Promise<boolean>; make?: () => Promise<unknown> }

/** A quiet file the length of the gap between stories, made once and kept. */
async function ensurePauseFile(seconds: number, playSpeed: number): Promise<string> {
  const secs = Math.max(1, Math.round(seconds * Math.max(0.5, playSpeed)));
  const p = `${root()}/_jingles/pause-${secs}s-v1.wav`;
  if (!(await RNFS.exists(p))) {
    await RNFS.mkdir(`${root()}/_jingles`);
    await RNFS.writeFile(p, toBase64(wavBytes(new Int16Array(secs * 8000), 8000)), 'base64');
  }
  return p;
}

/** The files of an episode in playing order, without making any that are missing. */
function planNativeEpisode(key: string, items: CastLine[], opts: NativeEpisodeQueueOpts): QueueUnit[] {
  const { from, tunes, jingleVolume = 'normal', speed: playSpeed = 1 } = opts;
  const first = Math.max(0, from);
  const units: QueueUnit[] = [];
  const tune = (kind: JingleKind): QueueUnit => ({ path: () => ensureJingleFile(kind, jingleVolume), ready: async () => true });
  if (tunes && (tunes.intro ?? first === 0)) units.push(tune('intro'));
  for (let i = first; i < items.length; i++) {
    if (tunes && i > first && tunes.storyStarts.includes(i)) {
      units.push(tune('chime'));
      if (tunes.pauseSeconds) units.push({ path: () => ensurePauseFile(tunes.pauseSeconds!, playSpeed), ready: async () => true });
    }
    const p = pathFor(key, i, items[i]);
    units.push({ line: i, path: async () => p, ready: () => isSpeechFile(p), make: () => render({ key, items, i }, true) });
  }
  if (tunes) units.push(tune('outro'));
  return units;
}

/** The files from unit `at` on that are ready now, stopping at the first line that has not been made yet. */
async function takeReady(units: QueueUnit[], at: number): Promise<{ paths: string[]; lines: (number | undefined)[]; next: number }> {
  const paths: string[] = [];
  const lines: (number | undefined)[] = [];
  let next = at;
  while (next < units.length && (await units[next].ready())) { paths.push(await units[next].path()); lines.push(units[next].line); next++; }
  return { paths, lines, next };
}

function noteQueue(paths: string[], lineAtIndex: Map<number, number>, opts: NativeEpisodeQueueOpts): void {
  const { from, tunes } = opts;
  podNote('log', `[POD] queue of ${paths.length} files from line ${Math.max(0, from)}: intro ${!!tunes && (tunes.intro ?? from <= 0)}, outro ${!!tunes}, story pause ${tunes?.pauseSeconds ?? 0}s`);
  noteBriefTrace(`[POD] queue: ${paths.map((x, i) => (lineAtIndex.has(i) ? 'line '.concat(String(lineAtIndex.get(i))) : /_jingles\/(\w+)/.exec(x)?.[1] ?? 'file')).join(', ')}`);
}

const lineIndexOf = (lines: (number | undefined)[], offset = 0): Map<number, number> => {
  const map = new Map<number, number>();
  lines.forEach((line, k) => { if (line !== undefined) map.set(offset + k, line); });
  return map;
};

/**
 * Builds an ordered list of WAV file paths for playing an episode with the
 * native background player (Android only). Jingle files are created on demand.
 * Returns null when any episode line has not been pre-rendered yet — caller
 * should fall back to the JS AudioContext player in that case.
 */
export async function nativeEpisodeQueue(
  key: string,
  items: CastLine[],
  opts: NativeEpisodeQueueOpts,
): Promise<{ paths: string[]; lineAtIndex: Map<number, number> } | null> {
  if (!renderable(items)) return null;
  const units = planNativeEpisode(key, items, opts);
  const got = await takeReady(units, 0);
  if (got.next < units.length) return null;
  const lineAtIndex = lineIndexOf(got.lines);
  noteQueue(got.paths, lineAtIndex, opts);
  return { paths: got.paths, lineAtIndex };
}

/** A queue that can start before every line is made: `grow` adds the rest as each is rendered (isGrowing: lines are still to come). */
export interface GrowingQueue {
  paths: string[];
  lineAtIndex: Map<number, number>;
  /** True when lines are still missing and `grow` has to be run. */
  growing: boolean;
  /** Makes the missing lines in order and hands each batch of ready files to `append(paths, moreComing)`. Ends when all are added or `stopped()`. */
  grow: (append: (paths: string[], moreComing: boolean) => void, stopped: () => boolean) => Promise<void>;
}

export const isGrowing = (q: { paths: string[] } | GrowingQueue): q is GrowingQueue => 'grow' in q && q.growing;

/**
 * Like nativeEpisodeQueue, but it waits only for the first line (making it first if need be) and plays what is ready; the rest is added
 * while it plays, so a briefing starts after one line instead of after all of them. Null when this phone cannot save speech.
 */
export async function growingEpisodeQueue(key: string, items: CastLine[], opts: NativeEpisodeQueueOpts): Promise<GrowingQueue | null> {
  if (!renderable(items)) return null;
  const units = planNativeEpisode(key, items, opts);
  let got = await takeReady(units, 0);
  if (got.next < units.length && got.paths.length === 0) { await units[got.next].make?.(); got = await takeReady(units, 0); }
  if (got.paths.length === 0) return null;
  const paths = [...got.paths];
  const lineAtIndex = lineIndexOf(got.lines);
  let cursor = got.next;
  noteQueue(paths, lineAtIndex, opts);
  const grow: GrowingQueue['grow'] = async (append, stopped) => {
    while (cursor < units.length && !stopped()) {
      const unit = units[cursor];
      if (!(await unit.ready())) {
        await unit.make?.();
        if (stopped()) return;
        if (!(await unit.ready())) { podNote('warn', `[POD] line ${unit.line} could not be made, skipping it`); cursor++; if (cursor >= units.length) append([], false); continue; }
      }
      const batch = await takeReady(units, cursor);
      cursor = batch.next;
      lineIndexOf(batch.lines, paths.length).forEach((line, at) => lineAtIndex.set(at, line));
      paths.push(...batch.paths);
      append(batch.paths, cursor < units.length);
    }
  };
  return { paths, lineAtIndex, growing: cursor < units.length, grow };
}

/**
 * A saved line counts only when it holds real audio. A file that exists but is empty or cut short (an interrupted write) would
 * otherwise play as silence while the queue carried on to the end of the briefing.
 */
const MIN_SPEECH_BYTES = 1024;
async function isSpeechFile(path: string): Promise<boolean> {
  try {
    return (await RNFS.exists(path)) && Number((await RNFS.stat(path)).size) >= MIN_SPEECH_BYTES;
  } catch {
    return false;
  }
}

/**
 * The saved WAV of a tune, made again when it is missing or damaged (an empty or cut-short file from an interrupted write
 * would otherwise be 'there' forever and the tune would never be heard).
 */
async function ensureJingleFile(kind: JingleKind, volume: JingleVolume): Promise<string> {
  const path = `${root()}/_jingles/${kind}-${volume}-v2.wav`;
  const bytes = wavBytes(makeJingle(kind, undefined, JINGLE_PEAK[volume]));
  let ok = false;
  try { ok = (await RNFS.exists(path)) && Number((await RNFS.stat(path)).size) >= bytes.length; } catch { ok = false; }
  if (!ok) {
    await RNFS.mkdir(`${root()}/_jingles`);
    await RNFS.writeFile(path, toBase64(bytes), 'base64');
  }
  return path;
}

/** Stops whatever podcast line is playing from a file. */
export function stopPodcastAudio(): void {
  stopToken++;
  sessionReady = false; // restore the session on the next play after an interruption
  const settle = settleCurrent;
  settleCurrent = null;
  try { source?.stop(); } catch (skippedError) { /* already stopped */ logIgnored('podcastAudio.ts line 382')(skippedError); }
  source = null;
  settle?.('stopped'); // some audio backends never fire onEnded after stop
}

/**
 * Plays one of the briefing's short tunes. Made once and kept as a small file. A tune is decoration: if it cannot be made,
 * cannot be decoded or never reports that it ended, it is skipped and the show goes on. Returns false only when the listener
 * stopped playback.
 */
export async function playJingle(kind: JingleKind, volume: JingleVolume = 'normal'): Promise<boolean> {
  const token = stopToken;
  try {
    const path = await ensureJingleFile(kind, volume);
    if (token !== stopToken) return false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const limit = new Promise<'timeout'>((resolve) => { timer = setTimeout(() => resolve('timeout'), jingleSeconds(kind) * 1000 + 4000); });
    const result = await Promise.race([playFile(path, true), limit]);
    if (timer) clearTimeout(timer);
    if (result === 'timeout') {
      podNote('warn', `[POD] jingle ${kind} did not finish in time: skipped`);
      const settle = settleCurrent; // end it without counting as a stop by the listener
      settleCurrent = null;
      try { source?.stop(); } catch (skippedError) { /* already stopped */ logIgnored('podcastAudio.ts line 405')(skippedError); }
      source = null;
      settle?.('stopped');
    } else if (result === 'failed') {
      podNote('warn', `[POD] jingle ${kind} could not be played: skipped`);
    }
    return token === stopToken;
  } catch (e: any) {
    podNote('warn', `[POD] jingle ${kind} skipped: ${e?.message ?? e}`);
    return token === stopToken;
  }
}
