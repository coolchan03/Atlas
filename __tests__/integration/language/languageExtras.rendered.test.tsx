/**
 * The three small language activities as the learner uses them: type a situation and get the tiny lesson, listen to a casual chat and reveal
 * the English a line at a time, take a photo and save the words. Fakes: the llama.rn engine and files (device boundary), the camera picker, and the
 * picture reader (the harness has no vision engine).
 */
import { installNativeBoundary, GB, requireRTL } from '../../harness/nativeBoundary';
import { createDownloadedModel } from '../../utils/factories';

const mockNav = { navigate: jest.fn(), goBack: jest.fn() };
jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => mockNav, useRoute: () => ({ params: {} }) }));
const mockPick = jest.fn();
jest.mock('../../../src/services/pickPicture', () => ({ pickPicture: (...a: unknown[]) => mockPick(...a) }));
const mockRead = jest.fn();
jest.mock('../../../src/services/pictureAsk', () => ({ askAboutPicture: (...a: unknown[]) => mockRead(...a) }));

async function setup() {
  const boundary = installNativeBoundary({ llama: true, fs: true, ram: { platform: 'android', totalBytes: 12 * GB, availBytes: 8 * GB } });
  const { useAppStore } = require('../../../src/stores');
  const { hardwareService } = require('../../../src/services/hardware');
  useAppStore.getState().updateSettings({ inferenceBackend: 'cpu' });
  boundary.fs!.seedFile('/models/small.gguf', 500 * 1024 * 1024);
  await hardwareService.refreshMemoryInfo();
  useAppStore.setState({ downloadedModels: [createDownloadedModel({ id: 'llm', engine: 'llama', filePath: '/models/small.gguf', fileSize: 500 * 1024 * 1024 })], activeModelId: 'llm' });
  const { useLanguage } = require('../../../src/language/store');
  useLanguage.setState({ language: 'es-ES', level: 2, progress: {}, glossary: {}, memory: {}, myWords: {}, situations: {}, casuals: {} });
  return { boundary, rtl: requireRTL(), React: require('react'), useLanguage };
}
const P = (en: string, t: string) => ({ en, t });

it('makes a tiny lesson from a typed situation, shows the AI note, and saves the key words once', async () => {
  const { boundary, rtl, React, useLanguage } = await setup();
  const { SituationScreen } = require('../../../src/language/SituationScreen');
  boundary.llama!.scriptCompletion({ text: JSON.stringify({
    title: 'At the pharmacy', phrases: [P('I need medicine', 'Necesito medicina'), P('Do you have aspirin?', '¿Tiene aspirina?'), P('How much is it?', '¿Cuánto cuesta?'), P('Is it for adults?', '¿Es para adultos?')],
    words: [P('pharmacy', 'farmacia'), P('pain', 'dolor'), P('pill', 'pastilla')], exchange: [{ who: 'You', en: 'Hello', t: 'Hola' }, { who: 'Them', en: 'Help?', t: '¿En qué puedo ayudarle?' }], tips: ['Say usted.'],
  }) });
  const screen = rtl.render(React.createElement(SituationScreen));
  rtl.fireEvent.changeText(screen.getByTestId('situation-input'), 'at the pharmacy');
  rtl.fireEvent.press(screen.getByTestId('situation-go'));
  expect(await screen.findByTestId('situation-note', {}, { timeout: 8000 })).toBeTruthy();
  expect(screen.getAllByTestId('situation-phrase')).toHaveLength(4);
  expect(screen.getByText(/can be wrong/)).toBeTruthy();
  rtl.fireEvent.press(screen.getByTestId('situation-save'));
  expect(screen.getByText('Saved 3 new words')).toBeTruthy();
  expect(useLanguage.getState().myWords['es-ES']).toHaveLength(3);
  rtl.fireEvent.press(screen.getByTestId('situation-another'));
  expect(screen.getByText('Earlier lessons')).toBeTruthy(); // kept, so it can be opened again
}, 40000);

it('says what is wrong when the situation is empty or the model cannot help, and does not keep anything', async () => {
  const { boundary, rtl, React, useLanguage } = await setup();
  const { SituationScreen } = require('../../../src/language/SituationScreen');
  const screen = rtl.render(React.createElement(SituationScreen));
  rtl.fireEvent.press(screen.getByTestId('situation-go'));
  expect(await screen.findByText(/Describe the situation/)).toBeTruthy();
  boundary.llama!.scriptCompletion({ text: 'I am unable to do that.' });
  rtl.fireEvent.changeText(screen.getByTestId('situation-input'), 'a job interview');
  rtl.fireEvent.press(screen.getByTestId('situation-go'));
  expect(await screen.findByText(/did not write it in the expected format/, {}, { timeout: 8000 })).toBeTruthy();
  expect(useLanguage.getState().situations['es-ES'] ?? []).toHaveLength(0);
}, 40000);

it('plays a casual chat with the English hidden until asked for, and lists the informal expressions', async () => {
  const { boundary, rtl, React } = await setup();
  const { CasualScreen } = require('../../../src/language/CasualScreen');
  const line = (speaker: string, t: string, en: string) => ({ speaker, t, en });
  boundary.llama!.scriptCompletion({ text: JSON.stringify({
    title: 'Friday', setting: 'A cafe.',
    lines: [line('Sam', '¿Qué onda?', 'What is up?'), line('Alex', 'Nada, ¿y tú?', 'Nothing, you?'), line('Sam', 'Vamos al cine, ¿te apuntas?', 'Movies, are you in?'), line('Alex', '¡Claro que sí!', 'Of course!'), line('Sam', 'Genial, quedamos a las ocho.', 'Great, at eight.'), line('Alex', 'Perfecto.', 'Perfect.')],
    slang: [{ t: '¿Qué onda?', meaning: 'What is up?', note: 'Mexican.' }, { t: 'te apuntas', meaning: 'are you in', note: 'Spain.' }],
  }) });
  const screen = rtl.render(React.createElement(CasualScreen));
  rtl.fireEvent.press(screen.getByTestId('casual-go'));
  expect(await screen.findByTestId('casual-note', {}, { timeout: 8000 })).toBeTruthy();
  expect(screen.getAllByTestId('casual-line')).toHaveLength(6);
  expect(screen.queryByText('Nothing, you?')).toBeNull();
  rtl.fireEvent.press(screen.getByTestId('casual-reveal-1'));
  expect(screen.getByText('Nothing, you?')).toBeTruthy();
  expect(screen.getAllByTestId('casual-slang')).toHaveLength(2);
}, 40000);

describe('Word Cam', () => {
  it('shows the words for a photo, the AI note, and saves them once', async () => {
    const { rtl, React, useLanguage } = await setup();
    const { WordCamScreen } = require('../../../src/language/WordCamScreen');
    mockPick.mockResolvedValue({ asset: { uri: 'file:///cup.jpg', type: 'image/jpeg' } });
    mockRead.mockResolvedValue(JSON.stringify({ items: [{ en: 'cup', t: 'la taza', sentence: { t: 'La taza es blanca.', en: 'The cup is white.' } }, { en: 'book', t: 'el libro' }] }));
    const screen = rtl.render(React.createElement(WordCamScreen));
    rtl.fireEvent.press(screen.getByTestId('wordcam-camera'));
    expect(await screen.findByTestId('wordcam-result', {}, { timeout: 8000 })).toBeTruthy();
    expect(screen.getAllByTestId('wordcam-word')).toHaveLength(2);
    expect(screen.getByText(/A picture can be misread/)).toBeTruthy();
    rtl.fireEvent.press(screen.getByTestId('wordcam-save'));
    expect(screen.getByText('Saved 2 new words')).toBeTruthy();
    expect(useLanguage.getState().myWords['es-ES'].map((w: any) => w.t)).toEqual(['la taza', 'el libro']);
  }, 40000);
  it('tells the learner when no model can see, or nothing could be named, and when the picker has a problem', async () => {
    const { rtl, React } = await setup();
    const { WordCamScreen } = require('../../../src/language/WordCamScreen');
    const screen = rtl.render(React.createElement(WordCamScreen));
    expect(screen.getByTestId('wordcam-vision-hint')).toBeTruthy(); // the test model has no vision file
    mockPick.mockResolvedValueOnce({ error: 'Camera permission was refused.' });
    rtl.fireEvent.press(screen.getByTestId('wordcam-camera'));
    expect(await screen.findByText('Camera permission was refused.')).toBeTruthy();
    mockPick.mockResolvedValue({ asset: { uri: 'file:///x.jpg' } });
    mockRead.mockRejectedValue(new Error('This model cannot see pictures.'));
    rtl.fireEvent.press(screen.getByTestId('wordcam-library'));
    expect(await screen.findByText('This model cannot see pictures.')).toBeTruthy();
  }, 40000);
});
