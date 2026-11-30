/** Tiny situation lessons, casual talk and Word Cam, through the real course service. Fakes: the llama.rn engine and files (the device boundary); the picture reader for Word Cam (the harness has no vision engine). */
import { installNativeBoundary, GB } from '../../harness/nativeBoundary';
import { createDownloadedModel } from '../../utils/factories';

async function setup() {
  jest.resetModules();
  const boundary = installNativeBoundary({ llama: true, fs: true, ram: { platform: 'android', totalBytes: 12 * GB, availBytes: 8 * GB } });
  const { useAppStore } = require('../../../src/stores');
  const { hardwareService } = require('../../../src/services/hardware');
  useAppStore.getState().updateSettings({ inferenceBackend: 'cpu' });
  boundary.fs!.seedFile('/models/small.gguf', 500 * 1024 * 1024);
  await hardwareService.refreshMemoryInfo();
  useAppStore.setState({ downloadedModels: [createDownloadedModel({ id: 'llm', engine: 'llama', filePath: '/models/small.gguf', fileSize: 500 * 1024 * 1024 })], activeModelId: 'llm' });
  const { useLanguage } = require('../../../src/language/store');
  useLanguage.setState({ language: 'es-ES', level: 2 });
  return { boundary, extras: require('../../../src/language/extras').languageExtras, useLanguage };
}
const P = (en: string, t: string) => ({ en, t });
const LESSON = JSON.stringify({
  title: 'At the pharmacy', phrases: [P('I need medicine', 'Necesito medicina'), P('Do you have aspirin?', '¿Tiene aspirina?'), P('How much is it?', '¿Cuánto cuesta?'), P('Is it for adults?', '¿Es para adultos?'), P('I have a headache', 'Me duele la cabeza')],
  words: [P('pharmacy', 'farmacia'), P('pain', 'dolor'), P('pill', 'pastilla'), P('cheap', 'barato')],
  exchange: [{ who: 'You', en: 'Hello', t: 'Hola' }, { who: 'Them', en: 'How can I help?', t: '¿En qué puedo ayudarle?' }], tips: ['Say usted to the pharmacist.'],
});

it('writes a tiny lesson, keeps it for later, and can remove it', async () => {
  const { boundary, extras, useLanguage } = await setup();
  boundary.llama!.scriptCompletion({ text: LESSON });
  const steps: string[] = [];
  const lesson = await extras.situation('  at the   pharmacy ', (m: string) => steps.push(m));
  expect(lesson).toMatchObject({ title: 'At the pharmacy', situation: 'at the pharmacy' });
  expect(lesson.phrases).toHaveLength(5);
  expect(steps[0]).toMatch(/Loading/);
  expect(useLanguage.getState().situations['es-ES']).toHaveLength(1);
  extras.remove('situations', lesson.createdAt);
  expect(useLanguage.getState().situations['es-ES']).toHaveLength(0);
}, 40000);

it('says what to fix for an empty situation, and gives up cleanly after two unusable answers', async () => {
  const { boundary, extras, useLanguage } = await setup();
  await expect(extras.situation('??')).rejects.toThrow(/Describe the situation/);
  boundary.llama!.scriptCompletion({ text: 'Sorry, I can only reply in prose.' });
  await expect(extras.situation('a job interview')).rejects.toThrow(/did not write it in the expected format/);
  expect(useLanguage.getState().situations['es-ES'] ?? []).toHaveLength(0);
}, 40000);

it('writes a casual talk whose slang is really in it', async () => {
  const { boundary, extras } = await setup();
  const line = (speaker: string, t: string, en: string) => ({ speaker, t, en });
  boundary.llama!.scriptCompletion({ text: JSON.stringify({
    title: 'Friday', setting: 'A cafe.',
    lines: [line('Sam', '¿Qué onda?', 'What\'s up?'), line('Alex', 'Nada, ¿y tú?', 'Nothing, you?'), line('Sam', 'Vamos al cine, ¿te apuntas?', 'Going to the movies, in?'), line('Alex', '¡Claro que sí!', 'Of course!'), line('Sam', 'Genial, quedamos a las ocho.', 'Great, at eight.'), line('Alex', 'Perfecto.', 'Perfect.')],
    slang: [{ t: '¿Qué onda?', meaning: 'What\'s up?', note: 'Mexican.' }, { t: 'te apuntas', meaning: 'are you in', note: 'Spain.' }, { t: 'no existe', meaning: 'invented', note: 'x' }],
  }) });
  const chat = await extras.casual('plans');
  expect(chat.slang.map((s: any) => s.t)).toEqual(['¿Qué onda?', 'te apuntas']);
}, 40000);

describe('Word Cam', () => {
  const found = JSON.stringify({ items: [{ en: 'cup', t: 'la taza', sentence: { t: 'La taza es blanca.', en: 'The cup is white.' } }, { en: 'book', t: 'el libro' }] });
  it('names the objects in a picture and saves them to My words once', async () => {
    const { extras, useLanguage } = await setup();
    jest.doMock('../../../src/services/pictureAsk', () => ({ askAboutPicture: jest.fn().mockResolvedValue(found) }));
    jest.resetModules();
    const { languageExtras } = require('../../../src/language/extras');
    const { useLanguage: store } = require('../../../src/language/store');
    store.setState({ language: 'es-ES', level: 1 });
    const result = await languageExtras.wordCam({ uri: 'file:///photo.jpg' });
    expect(result.map((r: any) => r.t)).toEqual(['la taza', 'el libro']);
    expect(languageExtras.saveFound(result)).toBe(2);
    expect(languageExtras.saveFound(result)).toBe(0); // already in My words
    expect(store.getState().myWords['es-ES'].map((w: any) => w.t)).toEqual(['la taza', 'el libro']);
    void extras; void useLanguage;
  }, 40000);
  it('passes on the picture reader\'s reason when no model can see, and fails clearly when nothing can be named', async () => {
    await setup();
    jest.doMock('../../../src/services/pictureAsk', () => ({ askAboutPicture: jest.fn().mockRejectedValueOnce(new Error('This model cannot see pictures.')).mockResolvedValue('I see a nice room') }));
    jest.resetModules();
    const { languageExtras } = require('../../../src/language/extras');
    await expect(languageExtras.wordCam({ uri: 'x' })).rejects.toThrow(/cannot see pictures/);
    await expect(languageExtras.wordCam({ uri: 'x' })).rejects.toThrow(/No objects could be named/);
  }, 40000);
});
