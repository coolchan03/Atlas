/**
 * The audio editor: pick a recording with a hum, hiss, long pauses and "um"s, say what it is for, see the AI describe a proper
 * recording, find the fillers word by word, make the edited copy, read the before and after, and save it as a new recording.
 * Fakes only the device boundary: files, the language model's answer, the speech model's timed words.
 */
import { installNativeBoundary, GB, MB, requireRTL } from '../harness/nativeBoundary';
import { createDownloadedModel } from '../utils/factories';

const mockNav = { navigate: jest.fn(), goBack: jest.fn() };
jest.mock('@react-navigation/native', () => ({ useNavigation: () => mockNav, useRoute: () => ({ params: { id: 'rec1' } }), useFocusEffect: () => {}, useIsFocused: () => true }));

const RATE = 8000;
/** 14 seconds: silence, "word one", a pause, "um", "word two", a long pause; with hiss and 50 Hz hum all through. */
function recordingBytes(): string {
  const { encodeWav } = require('../../src/audio/wav');
  const { toBase64 } = require('../../src/atlasVoice/jingles');
  let seed = 3;
  const noise = (): number => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2147483648 - 1; };
  const voiced = [[3, 4.5], [6, 6.5], [7, 8.5]]; // seconds: word one, "um", word two
  const s = new Float32Array(RATE * 14);
  for (let i = 0; i < s.length; i++) {
    const t = i / RATE;
    const hit = voiced.find(([a, b]) => t >= a && t < b);
    let v = 0;
    if (hit) { const env = Math.max(0, Math.sin((Math.PI * (t - hit[0])) / (hit[1] - hit[0]))) ** 0.5; for (let h = 1; h <= 8; h++) v += Math.sin(2 * Math.PI * 150 * h * t) / h; v *= 0.06 * env; }
    s[i] = v + 0.008 * noise() + 0.01 * Math.sin(2 * Math.PI * 50 * t);
  }
  return toBase64(encodeWav({ rate: RATE, samples: s }));
}

it('cleans a recording to what the AI says it should sound like, cuts the um, shows before and after, and saves a new copy', async () => {
  const boundary = installNativeBoundary({ llama: true, fs: true, whisper: true, ram: { platform: 'android', totalBytes: 12 * GB, availBytes: 8 * GB } });
  const React = require('react');
  const rtl = requireRTL();
  const { useAppStore } = require('../../src/stores');
  const { useRecordings } = require('../../src/atlasRecorder/store');
  const { useWhisperStore } = require('../../src/stores/whisperStore');
  const { whisperService } = require('../../src/services/whisperService');
  const { hardwareService } = require('../../src/services/hardware');
  const { AudioEditorScreen } = require('../../src/audio/AudioEditorScreen');
  useAppStore.getState().updateSettings({ inferenceBackend: 'cpu' });
  boundary.fs!.seedFile('/models/small.gguf', 500 * MB);
  await hardwareService.refreshMemoryInfo();
  useAppStore.setState({ downloadedModels: [createDownloadedModel({ id: 'llm', engine: 'llama', filePath: '/models/small.gguf', fileSize: 500 * MB })], activeModelId: 'llm' });
  boundary.fs!.seedFile(whisperService.getModelPath('base.en'), 140 * MB);
  useWhisperStore.setState({ downloadedModelId: 'base.en' });
  await (boundary.fs!.module as any).writeFile('/docs/atlas-recordings/rec1.wav', recordingBytes(), 'base64');
  await useRecordings.persist.rehydrate(); // the saved list is read back asynchronously; do it first so it cannot overwrite the seeded one
  useRecordings.setState({ recordings: [{ id: 'rec1', title: 'Team talk', createdAt: new Date().toISOString(), durationSec: 14, audioPath: '/docs/atlas-recordings/rec1.wav', status: 'done' }] });
  // whisper.cpp reports tokens: a word starts with a space, and " farmer" can arrive as " farm" + "er" (which must not be taken for the hesitation "er").
  boundary.whisper!.setSegments([{ text: ' Hello', t0: 300, t1: 450 }, { text: ' um', t0: 600, t1: 650 }, { text: ' farm', t0: 700, t1: 780 }, { text: 'er', t0: 780, t1: 850 }, { text: ' there', t0: 900, t1: 1000 }]);
  boundary.llama!.scriptCompletion({ text: 'DESCRIPTION: A podcast voice is close, even and quiet in the gaps.\nTARGET: {"loudnessLufs": -16, "noiseReduction": 0.7, "maxPauseSec": 1, "reasons": {"noiseReduction": "The hiss sits close to the voice."}}' });

  const view = rtl.render(React.createElement(AudioEditorScreen));
  await rtl.waitFor(() => expect(view.getByTestId('audio-findings')).toBeTruthy(), { timeout: 8000 });
  expect(view.getByText(/50 Hz hum/)).toBeTruthy();
  expect(view.getByTestId('audio-step-hum')).toBeTruthy();

  rtl.fireEvent.press(view.getByTestId('audio-ask'));
  await rtl.waitFor(() => expect(view.getByTestId('audio-description')).toBeTruthy(), { timeout: 8000 });
  expect(view.getByText(/close, even and quiet in the gaps/)).toBeTruthy();
  expect(view.getByText('The hiss sits close to the voice.')).toBeTruthy(); // the AI's own reason is shown on the step
  expect(view.getByText(/Target: -16 LUFS/)).toBeTruthy();

  rtl.fireEvent.press(view.getByTestId('audio-find-fillers'));
  await rtl.waitFor(() => expect(view.getByTestId('audio-filler-list')).toBeTruthy(), { timeout: 8000 });
  expect(view.getByText(/1 found. They will be cut./)).toBeTruthy();

  rtl.fireEvent.press(view.getByTestId('audio-run'));
  await rtl.waitFor(() => expect(view.getByTestId('audio-result')).toBeTruthy(), { timeout: 60000 });
  const before = view.getByTestId('audio-compare');
  expect(before).toBeTruthy();
  expect(view.getByText(/Filler words cut: 0\.[0-9] s\./)).toBeTruthy();

  rtl.fireEvent.press(view.getByTestId('audio-save'));
  await rtl.waitFor(() => expect(view.getByTestId('audio-open-saved')).toBeTruthy());
  const recs = useRecordings.getState().recordings;
  expect(recs).toHaveLength(2);
  expect(recs[0].title).toBe('Team talk (edited)');
  expect(recs[0].durationSec).toBeLessThan(14);
  expect(await (boundary.fs!.module as any).exists(recs[0].audioPath)).toBe(true);
  // The saved copy is a real recording: it is shorter than the original, has no hum, and the original is untouched.
  const { decodeWav } = require('../../src/audio/wav');
  const { fromBase64 } = require('../../src/atlasVoice/wavTrim');
  const { analyze } = require('../../src/audio/measure');
  const edited = decodeWav(fromBase64(await (boundary.fs!.module as any).readFile(recs[0].audioPath, 'base64')));
  const original = decodeWav(fromBase64(await (boundary.fs!.module as any).readFile('/docs/atlas-recordings/rec1.wav', 'base64')));
  expect(analyze(original.samples, original.rate).humHz).toBe(50);
  expect(analyze(edited.samples, edited.rate).humHz).toBeNull();
  expect(edited.samples.length).toBeLessThan(original.samples.length - RATE * 3);
  rtl.fireEvent.press(view.getByTestId('audio-open-saved'));
  expect(mockNav.navigate).toHaveBeenCalledWith('RecordingDetail', { id: recs[0].id });
}, 120000);

it('says so, and cuts nothing, when the speech model returns whole sentences instead of words', async () => {
  jest.resetModules();
  const boundary = installNativeBoundary({ llama: true, fs: true, whisper: true, ram: { platform: 'android', totalBytes: 12 * GB, availBytes: 8 * GB } });
  const React = require('react');
  const rtl = requireRTL();
  const { useRecordings } = require('../../src/atlasRecorder/store');
  const { useWhisperStore } = require('../../src/stores/whisperStore');
  const { whisperService } = require('../../src/services/whisperService');
  const { AudioEditorScreen } = require('../../src/audio/AudioEditorScreen');
  boundary.fs!.seedFile(whisperService.getModelPath('base.en'), 140 * MB);
  useWhisperStore.setState({ downloadedModelId: 'base.en' });
  await (boundary.fs!.module as any).writeFile('/docs/atlas-recordings/rec1.wav', recordingBytes(), 'base64');
  await useRecordings.persist.rehydrate(); // the saved list is read back asynchronously; do it first so it cannot overwrite the seeded one
  useRecordings.setState({ recordings: [{ id: 'rec1', title: 'Team talk', createdAt: new Date().toISOString(), durationSec: 14, audioPath: '/docs/atlas-recordings/rec1.wav', status: 'done' }] });
  boundary.whisper!.setSegments([{ text: 'Hello there and welcome to the show today.', t0: 0, t1: 400 }, { text: 'Um, so this is the second sentence here.', t0: 400, t1: 900 }, { text: 'And a third one to finish.', t0: 900, t1: 1200 }]);
  const view = rtl.render(React.createElement(AudioEditorScreen));
  await rtl.waitFor(() => expect(view.getByTestId('audio-findings')).toBeTruthy(), { timeout: 8000 });
  rtl.fireEvent.press(view.getByTestId('audio-find-fillers'));
  expect(await view.findByTestId('audio-not-words', {}, { timeout: 8000 })).toBeTruthy();
  expect(view.queryByTestId('audio-filler-list')).toBeNull();
}, 60000);
