import { NativeEventEmitter, NativeModules } from 'react-native';
import { create } from 'zustand';
import { useAtlasVoiceStore } from './store';
import { isPocketVoiceId, referenceCanSpeak, resolveReferenceId } from './cloneRouting';
import { useVoiceProfiles } from './profiles';
import { isProfileKey, profileForKey } from './hostVoiceKeys';

/**
 * Natural offline voices: neural text-to-speech models downloaded once (from this app's
 * "atlas-voices" release) and run on the phone. Much more human than the phone's built-in voice.
 */
const Native: any = NativeModules.AtlasTts;
const BASE = 'https://github.com/coolchan03/Atlas/releases/download/atlas-voices/';

interface NeuralSpeaker {
  sid: number; name: string; female: boolean; accent: string;
  /** A tuned variant of another speaker: the model's own speaker id and a depth (1 = as recorded). */
  base?: number; depth?: number;
}
export interface NeuralVoice {
  id: string; name: string; desc: string; size: string; speakers?: NeuralSpeaker[];
  /** Added by the user from a voice file (not from Atlas's own voice list). */
  imported?: boolean;
  /** The package has separate UK and US pronunciation dictionaries (Kokoro v1.0). */
  accents?: boolean;
}

const KOKORO_SPEAKERS = [
  { sid: 0, name: 'Default', female: true, accent: 'US' },
  { sid: 1, name: 'Bella', female: true, accent: 'US' },
  { sid: 2, name: 'Nicole', female: true, accent: 'US' },
  { sid: 3, name: 'Sarah', female: true, accent: 'US' },
  { sid: 4, name: 'Sky', female: true, accent: 'US' },
  { sid: 5, name: 'Adam', female: false, accent: 'US' },
  { sid: 6, name: 'Michael', female: false, accent: 'US' },
  { sid: 7, name: 'Emma', female: true, accent: 'UK' },
  { sid: 8, name: 'Isabella', female: true, accent: 'UK' },
  { sid: 9, name: 'George', female: false, accent: 'UK' },
  { sid: 10, name: 'Lewis', female: false, accent: 'UK' },
];

/** Variants are numbered from here so saved choices never clash with a model speaker id. */
const VARIANT = 1000;

/**
 * Kokoro v1.0 English speakers (ids in the multi-language package). The favourites come
 * first; "Lewis (deep)" is Lewis played 10% lower, which keeps his pace and deepens the voice.
 */
const KOKORO_V1_SPEAKERS: NeuralSpeaker[] = [
  { sid: 12, name: 'Echo', female: false, accent: 'US' },
  { sid: 18, name: 'Puck', female: false, accent: 'US' },
  { sid: 25, name: 'Fable', female: false, accent: 'UK' },
  { sid: VARIANT + 27, name: 'Lewis (deep)', female: false, accent: 'UK', base: 27, depth: 0.9 },
  ...([
    [11, 'Adam'], [13, 'Eric'], [14, 'Fenrir'], [15, 'Liam'], [16, 'Michael'], [17, 'Onyx'], [19, 'Santa'],
  ] as const).map(([sid, name]) => ({ sid, name, female: false, accent: 'US' })),
  ...([[24, 'Daniel'], [26, 'George'], [27, 'Lewis']] as const).map(([sid, name]) => ({ sid, name, female: false, accent: 'UK' })),
  ...([
    [0, 'Alloy'], [1, 'Aoede'], [2, 'Bella'], [3, 'Heart'], [4, 'Jessica'], [5, 'Kore'], [6, 'Nicole'], [7, 'Nova'],
    [8, 'River'], [9, 'Sarah'], [10, 'Sky'],
  ] as const).map(([sid, name]) => ({ sid, name, female: true, accent: 'US' })),
  ...([[20, 'Alice'], [21, 'Emma'], [22, 'Isabella'], [23, 'Lily']] as const).map(([sid, name]) => ({ sid, name, female: true, accent: 'UK' })),
];

/** Ready-made voice profiles for Kokoro v1.0 (added from Models -> Voice). */
export const KOKORO_V1_PRESETS = [
  { name: 'Echo', voiceId: 'kokoro-v1-en', sid: 12, rate: 1 },
  { name: 'Puck', voiceId: 'kokoro-v1-en', sid: 18, rate: 1 },
  { name: 'Fable', voiceId: 'kokoro-v1-en', sid: 25, rate: 1 },
  { name: 'Deep British', voiceId: 'kokoro-v1-en', sid: VARIANT + 27, rate: 1 },
];

/**
 * KittenTTS built-in styles. Upstream names alternate male/female, but Atlas does not claim
 * a gender it has not verified for each packaged model: users preview and pick by ear.
 */
export const KITTEN_SPEAKERS = Array.from({ length: 8 }, (_, sid) => ({
  sid, name: `Kitten ${sid + 1}`, female: sid % 2 === 1, accent: 'US',
}));

export const NEURAL_VOICES: NeuralVoice[] = [
  { id: 'kokoro-v1-en', name: 'Kokoro v1.0 (most natural)', desc: 'The newest Kokoro: 28 English voices, US and UK, including Echo, Puck, Fable and a deep British voice. Needs a fast phone.', size: '~132 MB', speakers: KOKORO_V1_SPEAKERS, accents: true },
  { id: 'kokoro-en', name: 'Kokoro (best)', desc: 'Very natural. 11 voices (US and UK, men and women) - podcasts can use several. Needs a fast phone.', size: '~140 MB', speakers: KOKORO_SPEAKERS },
  { id: 'kitten-nano-en', name: 'KittenTTS Nano', desc: 'Tiny and quick: 8 built-in voices in a ~29 MB download. Good on older phones.', size: '~29 MB', speakers: KITTEN_SPEAKERS },
  { id: 'kitten-mini-en', name: 'KittenTTS Mini', desc: 'Richer KittenTTS voice quality: same 8 voices, larger model (~163 MB). Slower than Nano.', size: '~163 MB', speakers: KITTEN_SPEAKERS },
  { id: 'piper-amy', name: 'Amy (Piper)', desc: 'Clear US woman. Fast on any phone.', size: '~65 MB' },
  { id: 'piper-ryan', name: 'Ryan (Piper)', desc: 'US man. Fast on any phone.', size: '~65 MB' },
  { id: 'piper-lessac', name: 'Lessac (Piper)', desc: 'Calm US woman, good for long reading.', size: '~65 MB' },
  { id: 'piper-joe', name: 'Joe (Piper)', desc: 'US man, relaxed.', size: '~65 MB' },
  { id: 'piper-hfc', name: 'HFC (Piper)', desc: 'Bright US woman.', size: '~65 MB' },
];

interface DlState {
  progress: Record<string, number>; installed: Record<string, number>;
  /** Speakers in each voice the engine has loaded (imported voices only show this after loading). */
  speakerCount: Record<string, number>;
  set: (p: Partial<DlState>) => void;
}
export const useNeuralVoices = create<DlState>((set) => ({ progress: {}, installed: {}, speakerCount: {}, set: (p) => set(p) }));

/** "vits-piper-en_GB-northern_english_male-medium" -> "Northern English Male (Piper, en GB)". @public */
export function importedVoiceName(id: string): string {
  const m = id.match(/^vits-piper-([a-z]{2})_([A-Z]{2})-(.+?)(-(x_low|low|medium|high))?$/);
  const words = (t: string) => t.replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()).trim();
  if (m) return `${words(m[3])} (Piper, ${m[1]} ${m[2]})`;
  if (isPocketVoiceId(id)) return 'Pocket TTS (voice cloning)';
  return words(id.replace(/^(vits-|sherpa-onnx-)/, ''));
}

/** Atlas's own voices followed by voices the user imported from files. */
export function voiceCatalog(installed: Record<string, number>): NeuralVoice[] {
  const imported = Object.keys(installed)
    .filter((id) => !NEURAL_VOICES.some((v) => v.id === id))
    .sort()
    .map((id) => ({ id, name: importedVoiceName(id), desc: isPocketVoiceId(id) ? 'Clones your own/reference voice using an offline WAV sample (Pocket TTS).' : 'Imported from a voice file.', size: '', imported: true }));
  return [...NEURAL_VOICES, ...imported];
}

/** A voice from Atlas's list or one the user imported. */
export const findNeuralVoice = (id: string): NeuralVoice | undefined =>
  voiceCatalog(useNeuralVoices.getState().installed).find((v) => v.id === id);

let listening = false;
function listen() {
  if (listening || !Native) return;
  listening = true;
  new NativeEventEmitter(Native).addListener('AtlasVoiceDownload', (e: { id: string; progress: number }) => {
    const s = useNeuralVoices.getState();
    s.set({ progress: { ...s.progress, [e.id]: e.progress } });
  });
}

export const neuralAvailable = () => !!Native?.setNeuralVoice;

export async function refreshInstalled(): Promise<void> {
  if (!neuralAvailable()) return;
  const list: { id: string; bytes: number }[] = await Native.installedNeuralVoices();
  const installed: Record<string, number> = {};
  list.forEach((v) => { installed[v.id] = v.bytes; });
  useNeuralVoices.getState().set({ installed });
}

export async function downloadVoice(id: string): Promise<void> {
  listen();
  const s = useNeuralVoices.getState();
  s.set({ progress: { ...s.progress, [id]: 0 } });
  try {
    await Native.downloadNeuralVoice(id, `${BASE}${id}.zip`);
    await refreshInstalled();
  } finally {
    const p = { ...useNeuralVoices.getState().progress }; delete p[id];
    useNeuralVoices.getState().set({ progress: p });
  }
}

/**
 * Pick a voice file (a sherpa-onnx Piper, Kokoro or KittenTTS .tar.bz2 or .zip) and add it.
 * Resolves the new voice id, or null when nothing was picked.
 */
/** The id a downloaded or imported voice package gets: its file name without the archive ending. */
export const voiceIdForName = (name: string): string =>
  name.split('/').pop()!.replace(/\.(tar\.bz2|tar\.gz|tgz|tbz2?|tar|zip)$/i, '').replace(/[^A-Za-z0-9._-]/g, '_').replace(/^[._]+|[._]+$/g, '').slice(0, 80) || 'imported-voice';

/** Downloads a voice package from a web address and installs it. Progress shows in `useNeuralVoices` under the voice's id. */
export async function downloadVoicePackage(url: string, fileName: string): Promise<string> {
  listen();
  const id = voiceIdForName(fileName);
  const s = useNeuralVoices.getState();
  s.set({ progress: { ...s.progress, [id]: 0 } });
  try {
    const installedId: string = await Native.downloadAndImportNeuralVoice(url, fileName);
    await refreshInstalled();
    return installedId;
  } finally {
    const p = { ...useNeuralVoices.getState().progress }; delete p[id];
    useNeuralVoices.getState().set({ progress: p });
  }
}

/** True for a voice package: a tar archive, or a zip named like a sherpa-onnx voice (vits-piper..., kokoro..., pocket-tts...). */
export function isVoiceArchive(name: string): boolean {
  const n = name.toLowerCase();
  if (/\.(tar\.bz2|tar\.gz|tgz|tar)$/.test(n)) return true;
  return n.endsWith('.zip') && /(vits|piper|kokoro|kitten|pocket|sherpa|tts)/.test(n);
}

/** Installs a voice package that is already on the phone. Returns the new voice id. */
export async function importVoiceAt(uri: string, name: string): Promise<string> {
  const id: string = await Native.importNeuralVoice(uri, name || 'imported-voice');
  await refreshInstalled();
  return id;
}

export async function importVoiceFile(): Promise<string | null> {
  const { pick } = require('@react-native-documents/picker');
  const files = await pick({ mode: 'open', allowMultiSelection: false });
  const f = files?.[0];
  if (!f?.uri) return null;
  return importVoiceAt(f.uri, f.name || 'imported-voice');
}

export const cancelVoiceDownload = (id: string) => Native?.cancelNeuralDownload?.(id);

export async function deleteVoice(id: string): Promise<void> {
  if (useAtlasVoiceStore.getState().neuralVoice === id) await selectVoice('');
  await Native.deleteNeuralVoice(id);
  await refreshInstalled();
}

/**
 * What the native engine needs for a catalogue choice: the model's own speaker id, the
 * pronunciation dictionary for multi-accent packages and the voice depth.
 * @public Reached by name through require() (tests, other modules): the export is used.
 */
export function nativeVoice(id: string, sid: number): { sid: number; style: { accent: string; depth: number } } {
  const voice = findNeuralVoice(id);
  const speaker = voice?.speakers?.find((k) => k.sid === sid);
  const accent = voice?.accents ? (speaker?.accent === 'UK' ? 'gb' : 'us') : '';
  return { sid: speaker?.base ?? sid, style: { accent, depth: speaker?.depth ?? 1 } };
}

/** Load engine then set the private reference WAV (never expose reference data to JavaScript). */
/** The quality steps in force: a voice's own, or the app-wide setting (0 is automatic). */
const effectiveSteps = (own?: number): number => own ?? useAtlasVoiceStore.getState().cloneSteps;

/** Which voice is wanted: the model, its speaker, the recording a clone speaks from, and optionally its own quality steps. */
interface VoiceChoice { id: string; sid: number; referenceId?: string; steps?: number }

const setNative = async (choice: VoiceChoice): Promise<number> => {
  const { id, sid, steps } = choice;
  const referenceId = choice.referenceId ?? '';
  if (!referenceCanSpeak(id, referenceId)) throw new Error('Pocket TTS needs a recorded voice sample of about 5 to 12 seconds.');
  const n = nativeVoice(id, sid);
  if (isPocketVoiceId(id)) {
    if (!Native.activateClonedVoice) throw new Error('Cloning requires an updated Android version of Atlantis.');
    const count: number = await Native.activateClonedVoice(id, n.sid, n.style, referenceId, effectiveSteps(steps));
    if (count === 0) throw new Error('Voice selection was superseded by another choice.');
    return count;
  }
  return Native.setNeuralVoice(id, n.sid, n.style);
};

/** The native voice selection includes the reference id; an agent can have its own clone. */
let loadedKey = '';
const keyOf = (v: VoiceChoice) => (v.id ? `${v.id}#${v.sid}#${v.referenceId ?? ''}#${effectiveSteps(v.steps)}` : '');

/**
 * Every change of the active voice (the saved voice, an agent's clone, a restore after speech) runs here, one at a time and in the
 * order asked. Two choices overlapping used to leave the engine holding a mix of them: a restore landing in the middle of a new
 * voice loading, or the key saying one voice while the engine had loaded another.
 */
let voiceQueue: Promise<unknown> = Promise.resolve();
const serialVoice = <T>(job: () => Promise<T>): Promise<T> => {
  const run = voiceQueue.then(job, job);
  voiceQueue = run.catch(() => undefined);
  return run;
};
/** Counts requests for a particular voice for speech. A restore asked for before a newer request is dropped, so a stop never undoes the voice a new reading just asked for. */
let voiceEpoch = 0;

/** Switch the saved reading voice, without silently reverting to another voice. */
export function selectVoice(id: string, sid?: number, requestedReferenceId?: string): Promise<number> {
  voiceEpoch += 1;
  return serialVoice(async () => {
    const st = useAtlasVoiceStore.getState();
    const s = sid ?? (id === st.neuralVoice ? st.neuralSid : 0);
    const ref = resolveReferenceId(id, requestedReferenceId, id === st.neuralVoice ? st.neuralReferenceId : '');
    const n: number = neuralAvailable() ? await setNative({ id, sid: s, referenceId: ref }) : 0;
    loadedKey = keyOf({ id, sid: s, referenceId: ref });
    if (id) useNeuralVoices.getState().set({ speakerCount: { ...useNeuralVoices.getState().speakerCount, [id]: n } });
    st.setNeural(id, s, ref);
    return n;
  });
}

async function restoreNow(): Promise<void> {
  const st = useAtlasVoiceStore.getState();
  if (!st.neuralVoice || !neuralAvailable()) return;
  const ref = resolveReferenceId(st.neuralVoice, undefined, st.neuralReferenceId);
  try { await setNative({ id: st.neuralVoice, sid: st.neuralSid, referenceId: ref }); loadedKey = keyOf({ id: st.neuralVoice, sid: st.neuralSid, referenceId: ref }); }
  catch { st.setNeural(''); loadedKey = ''; }
}

/** Restore the selected model and private clone after restart. */
export const restoreVoice = (): Promise<void> => serialVoice(restoreNow);

async function loadNow(choice: VoiceChoice): Promise<void> {
  const { id, sid, steps } = choice;
  const requestedReferenceId = choice.referenceId;
  const st = useAtlasVoiceStore.getState();
  const ref = resolveReferenceId(id, requestedReferenceId, id === st.neuralVoice ? st.neuralReferenceId : '');
  if (!referenceCanSpeak(id, ref)) throw new Error('That cloned voice has no reference WAV.');
  const wanted = { id, sid, referenceId: ref, steps };
  if (!neuralAvailable() || keyOf(wanted) === loadedKey) return;
  try {
    await setNative(wanted);
    loadedKey = keyOf(wanted);
  } catch (e) {
    if (keyOf({ id: st.neuralVoice, sid: st.neuralSid, referenceId: st.neuralReferenceId }) !== loadedKey) await restoreNow();
    throw e;
  }
}

/** Switch to an agent's own cloned voice without changing the app's saved voice. Resolves once that voice and its recording are active. */
export function loadVoiceForSpeech(id: string, sid: number, recording?: string | { referenceId?: string; steps?: number }): Promise<void> {
  voiceEpoch += 1;
  const extra = typeof recording === 'string' ? { referenceId: recording } : recording ?? {};
  return serialVoice(() => loadNow({ id, sid, referenceId: extra.referenceId, steps: extra.steps }));
}

/**
 * Runs `job` (making a line of speech) with exactly the right voice loaded, and keeps every other voice change waiting until it ends.
 * `choice` is a borrowed voice (a profile or a clone); null means the person's saved voice. Loading and making the line are ONE step in the
 * voice queue, so nothing else (a chat reply in an agent's voice, a reading, a preview) can swap the voice between them. The check is against
 * what the engine really has loaded, not against a note this caller kept about what it asked for. `job` must not itself use the voice queue.
 */
export function withVoice<T>(choice: { id: string; sid: number; referenceId?: string; steps?: number } | null, job: () => Promise<T>): Promise<T> {
  if (choice) voiceEpoch += 1; // a newer request for a voice: a pending "put the saved voice back" must not undo it
  return serialVoice(async () => {
    const st = useAtlasVoiceStore.getState();
    if (choice) await loadNow(choice);
    else if (st.neuralVoice) await loadNow({ id: st.neuralVoice, sid: st.neuralSid, referenceId: st.neuralReferenceId });
    return job();
  });
}

/**
 * Put the saved voice back after an agent has spoken. If a voice for speech was asked for after this was, that newer request wins
 * and nothing is restored, so stopping one reading never reloads the saved voice underneath the next one.
 */
export function restoreSavedVoice(): Promise<void> {
  const asked = voiceEpoch;
  return serialVoice(async () => {
    if (voiceEpoch !== asked) return;
    const st = useAtlasVoiceStore.getState();
    await loadNow({ id: st.neuralVoice, sid: st.neuralSid, referenceId: st.neuralReferenceId });
  });
}

/**
 * Put the saved voice back after a short quiet time instead of at once. Pressing play again soon (the usual way a reading is used)
 * then finds the borrowed voice still loaded, instead of waiting for the saved voice to load and the borrowed one to load again.
 */
export function restoreSavedVoiceSoon(delayMs = 15000): void {
  const asked = voiceEpoch;
  const timer = setTimeout(() => {
    if (voiceEpoch !== asked) return;
    restoreSavedVoice().catch(() => undefined);
  }, delayMs);
  (timer as { unref?: () => void }).unref?.(); // a pending restore never keeps a process alive
}

/** Voices for podcast hosts: distinct-sounding speakers when the model has many. */
export function hostVoices(available: { name: string }[]): string[] {
  const st = useAtlasVoiceStore.getState();
  const auto = automaticHostVoices(available);
  // The person's own choice per host, where that voice is still there: on the phone, or a saved voice profile that still exists.
  const names = new Set(available.map((v) => v.name));
  const profiles = useVoiceProfiles.getState().profiles;
  const usable = (v: string | undefined): v is string => !!v && (isProfileKey(v) ? !!profileForKey(v, profiles) : names.has(v));
  return auto.map((v, i) => (usable(st.podcastVoices?.[i]) ? st.podcastVoices[i] : v));
}

/**
 * The voice the person picked for host number `index` (0 = A), when it is still there: a voice on the phone or a saved voice profile
 * (including a cloned one). Unlike hostVoices this does not need the phone's own engine to offer several voices, so a pick made in the
 * host picker is used even when the loaded voice model has only one speaker. Undefined when nothing was picked or the pick is gone.
 */
export function pickedHostVoice(index: number, available: { name: string }[]): string | undefined {
  const pick = useAtlasVoiceStore.getState().podcastVoices?.[index];
  if (!pick) return undefined;
  if (isProfileKey(pick)) return profileForKey(pick, useVoiceProfiles.getState().profiles) ? pick : undefined;
  return available.some((v) => v.name === pick) ? pick : undefined;
}

/** The three voices the hosts start with, before the person picks or adds any. */
export const defaultHostVoices = (available: { name: string }[]): string[] => automaticHostVoices(available);

function automaticHostVoices(available: { name: string }[]): string[] {
  const st = useAtlasVoiceStore.getState();
  if (st.neuralVoice === 'kokoro-en' && available.length >= 11) {
    const main = KOKORO_SPEAKERS[st.neuralSid] || KOKORO_SPEAKERS[0];
    const other = KOKORO_SPEAKERS.find((k) => k.female !== main.female && k.accent === main.accent) || KOKORO_SPEAKERS[6];
    const third = KOKORO_SPEAKERS.find((k) => k.accent !== main.accent && k.sid !== main.sid) || KOKORO_SPEAKERS[7];
    return [`sid:${main.sid}`, `sid:${other.sid}`, `sid:${third.sid}`];
  }
  return available.slice(0, 3).map((v) => v.name);
}

/** A readable name for a voice: a Kokoro speaker's name, or the phone voice's language and letter code. */
export function voiceLabel(name: string, index: number): string {
  const sid = name.startsWith('sid:') ? Number(name.slice(4)) : NaN;
  if (Number.isInteger(sid)) {
    const st = useAtlasVoiceStore.getState();
    const k = st.neuralVoice === 'kokoro-en' ? KOKORO_SPEAKERS.find((x) => x.sid === sid) : undefined;
    return k ? `${k.name} (${k.accent})` : `Voice ${sid + 1}`;
  }
  const m = name.match(/^([a-z]{2})[-_]([a-z]{2})[-_]x[-_]([a-z]{3})/i);
  return m ? `${m[2].toUpperCase()} ${m[3].toUpperCase()}` : name.length > 18 ? `Voice ${index + 1}` : name;
}
