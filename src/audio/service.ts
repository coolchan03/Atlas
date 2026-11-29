/**
 * The audio editor's one entry point for everything that touches the phone: read a recording, ask the AI what a proper recording sounds
 * like, find filler words with the speech model, run the edit, and save the result as a new recording (the original is never changed).
 * The screen only calls these and shows what they return.
 */
import RNFS from 'react-native-fs';
import { llmService } from '../services/llm';
import { runBackgroundJob } from '../services/llmJobQueue';
import { ensureTextModel } from '../atlasTools/models';
import { recorderService } from '../atlasRecorder/recorderService';
import { useRecordings } from '../atlasRecorder/store';
import { fromBase64 } from '../atlasVoice/wavTrim';
import { toBase64 } from '../atlasVoice/jingles';
import { cutRanges } from './dsp';
import { fillerRanges, findFillers, looksWordLevel, type Filler, type FillerOptions } from './fillers';
import { analyze, describeAnalysis, type Analysis } from './measure';
import { runSteps, type Report, type StepId } from './pipeline';
import { parseTarget, problemLines, targetMessages, type Purpose, type TargetSpec } from './spec';
import { decodeWav, encodeWav, type Audio } from './wav';

/** A file bigger than this would not fit in memory while it is being edited. */
const MAX_BYTES = 48 * 1024 * 1024;

export interface Loaded { id: string; title: string; audio: Audio; analysis: Analysis; findings: string[] }

export async function load(recordingId: string): Promise<Loaded> {
  const rec = useRecordings.getState().recordings.find((r) => r.id === recordingId);
  if (!rec || !(await RNFS.exists(rec.audioPath))) throw new Error('The audio for this recording is missing.');
  const size = Number((await RNFS.stat(rec.audioPath)).size);
  if (size > MAX_BYTES) throw new Error(`This recording is ${Math.round(size / 1048576)} MB. Editing is limited to ${MAX_BYTES / 1048576} MB (about 25 minutes of speech) so the phone does not run out of memory. Trim it first.`);
  const audio = decodeWav(fromBase64(await RNFS.readFile(rec.audioPath, 'base64')));
  if (!audio) throw new Error('This file is not a 16-bit WAV recording, which is what Atlas records. Import it again with the recorder.');
  const analysis = analyze(audio.samples, audio.rate);
  return { id: rec.id, title: rec.title, audio, analysis, findings: describeAnalysis(analysis) };
}

/** Asks the loaded AI what a proper recording for this purpose sounds like and for the numbers; a preset is used when it cannot answer. */
export async function askTarget(purpose: Purpose, loaded: Loaded): Promise<{ description: string; spec: TargetSpec; fromAi: boolean; error?: string }> {
  try {
    await ensureTextModel(null);
    const answer = await runBackgroundJob(() => llmService.generateResponse(targetMessages(purpose, problemLines(loaded.analysis, loaded.findings)) as never, { disableThinking: true }), { label: 'Planning the edit', maxWaitMs: 5 * 60_000 });
    return parseTarget(purpose, answer);
  } catch (e) {
    return { ...parseTarget(purpose, ''), error: (e as Error).message };
  }
}

export interface FillerSearch { fillers: Filler[]; words: Array<{ start: number; end: number; text: string }>; wordByWord: boolean }

/** Transcribes word by word and lists the fillers. `wordByWord` is false when the speech model gave whole sentences (then nothing can be cut safely). */
export async function searchFillers(id: string, o: FillerOptions, progress?: (f: number) => void): Promise<FillerSearch> {
  const words = await recorderService.wordTimes(id, progress);
  const wordByWord = looksWordLevel(words);
  return { words, wordByWord, fillers: wordByWord ? findFillers(words, o) : [] };
}

export interface Edit { steps: StepId[]; spec: TargetSpec; cut?: { words: FillerSearch['words']; fillers: Filler[] } }

/** Cuts the chosen fillers, then runs the steps. Returns the new audio, the before and after report, and how many seconds of filler went. */
export async function render(loaded: Loaded, edit: Edit, hooks: { progress?: (label: string, fraction: number) => void; cancelled?: () => boolean }): Promise<{ audio: Audio; report: Report; cutSec: number }> {
  let audio = loaded.audio;
  let cutSec = 0;
  if (edit.cut?.fillers.length) {
    hooks.progress?.('Cutting filler words', 0);
    const r = cutRanges(audio.samples, audio.rate, { ranges: fillerRanges(edit.cut.words, edit.cut.fillers) });
    audio = { ...audio, samples: r.samples };
    cutSec = r.removedSec;
  }
  const done = await runSteps(audio, { steps: edit.steps, spec: edit.spec, ...hooks });
  // The report compares with the original, not with the copy that already had its fillers cut.
  return { audio: done.audio, report: { ...done.report, before: loaded.analysis }, cutSec };
}

/** Saves the result as a new recording named "<title> (edited)". */
export async function saveCopy(loaded: Loaded, audio: Audio): Promise<string> {
  const bytes = toBase64(encodeWav({ rate: audio.rate, samples: audio.samples }));
  return recorderService.addAudio({ title: `${loaded.title} (edited)`, bytes, durationSec: audio.samples.length / audio.rate });
}

const previewFile = (): string => `${RNFS.CachesDirectoryPath}/atlas-audio-preview.wav`;

/** Plays a recording's audio (or an edited result) through the phone's player; says so when this device has none. */
export async function listen(source: { recordingId: string } | { audio: Audio }): Promise<void> {
  const player = await import('../atlasVoice/nativeAudioPlayer');
  if (!player.isAvailable()) throw new Error('This device cannot play audio from here. Save the copy and open it in your music or files app.');
  if ('audio' in source) {
    await RNFS.writeFile(previewFile(), toBase64(encodeWav({ rate: source.audio.rate, samples: source.audio.samples })), 'base64');
    player.play([previewFile()]);
    return;
  }
  const rec = useRecordings.getState().recordings.find((r) => r.id === source.recordingId);
  if (!rec) throw new Error('This recording is gone.');
  player.play([rec.audioPath]);
}

export const stopListening = (): void => { import('../atlasVoice/nativeAudioPlayer').then((p) => p.stop()).catch(() => undefined); };
