/** S2-06 Travel Phrases rendered flow: categories, language switch, phrase of the day and opt-in AI generation. */
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { PhrasesScreen } from '../../../src/screens/PhrasesScreen';
import { translatePhrase, listCachedPhrases, clearCachedPhrases } from '../../../src/phrases/aiPhrases';
import { speakIn } from '../../../src/atlasVoice/tts';

const mockGoBack = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ goBack: mockGoBack }),
}));
jest.mock('../../../src/atlasVoice/tts', () => ({
  speakIn: jest.fn(),
  stop: jest.fn(),
  onMissingLanguage: jest.fn(),
}));
jest.mock('../../../src/phrases/aiPhrases', () => {
  const actual = jest.requireActual('../../../src/phrases/aiPhrases');
  return {
    ...actual,
    translatePhrase: jest.fn(),
    listCachedPhrases: jest.fn(async () => []),
    clearCachedPhrases: jest.fn(async () => undefined),
  };
});

const mockedTranslate = translatePhrase as jest.Mock;
const mockedList = listCachedPhrases as jest.Mock;
const mockedClear = clearCachedPhrases as jest.Mock;

beforeEach(async () => {
  jest.clearAllMocks();
  mockedList.mockResolvedValue([]);
  await AsyncStorage.clear();
});

it('shows the phrase of the day, filters by situation and switches language offline', async () => {
  const screen = render(<PhrasesScreen />);
  await waitFor(() => expect(screen.getByTestId('phrase-of-day')).toBeTruthy());
  expect(screen.getByTestId('phrase-cat-emergency')).toBeTruthy();
  expect(screen.getAllByText(/Phrase of the day/i).length).toBeGreaterThan(0);
  expect(screen.getByTestId('phrase-row-0')).toBeTruthy();
  fireEvent.press(screen.getByTestId('phrase-cat-health'));
  await waitFor(() => expect(screen.queryByTestId('phrase-row-0')).toBeNull());
  expect(screen.getByTestId('phrase-row-1')).toBeTruthy();
  expect(screen.getByTestId('phrase-category-note').props.children).toContain('Doctor');
  fireEvent.press(screen.getByTestId('phrase-cat-all'));
  await waitFor(() => expect(screen.getByTestId('phrase-row-0')).toBeTruthy());
  fireEvent.press(screen.getByTestId('phrase-cat-stay'));
  expect(screen.getByTestId('phrase-row-18')).toBeTruthy();
  expect(screen.queryByTestId('phrase-row-1')).toBeNull();

  fireEvent.press(screen.getByTestId('phrase-lang-ja-JP'));
  await waitFor(() => expect(screen.getByTestId('phrase-row-18').props).toBeTruthy());
  expect(screen.getAllByText('寝る場所が必要です。').length).toBeGreaterThan(0);
  await waitFor(async () => expect(await AsyncStorage.getItem('atlas-phrases-lang')).toBe('ja-JP'));

  fireEvent.press(screen.getByTestId('phrase-show-18'));
  expect(screen.getByTestId('phrase-big')).toBeTruthy();
  expect(screen.getByTestId('phrase-big-text').props.children).toBe('寝る場所が必要です。');
  fireEvent.press(screen.getByTestId('phrase-big-play'));
  expect(speakIn).toHaveBeenCalledWith('寝る場所が必要です。', 'ja-JP');
  fireEvent.press(screen.getByTestId('phrase-big-back'));
  expect(screen.queryByTestId('phrase-big')).toBeNull();
});

it('keeps AI translation off until the person opens it and taps Generate, then shows an honest error or result', async () => {
  mockedTranslate.mockResolvedValueOnce({ ok: false, message: 'The AI answer was not usable. The model returned an empty answer. Try again.' });
  const screen = render(<PhrasesScreen />);
  await waitFor(() => expect(screen.getByTestId('phrase-ai-open')).toBeTruthy());
  expect(mockedTranslate).not.toHaveBeenCalled();
  expect(screen.queryByTestId('phrase-ai-input')).toBeNull();

  fireEvent.press(screen.getByTestId('phrase-ai-open'));
  fireEvent.changeText(screen.getByTestId('phrase-ai-input'), 'Where is the station?');
  expect(mockedTranslate).not.toHaveBeenCalled();
  fireEvent.press(screen.getByTestId('phrase-ai-go'));
  await waitFor(() => expect(mockedTranslate).toHaveBeenCalledWith('Where is the station?', expect.objectContaining({ code: 'es-ES' })));
  expect(await screen.findByTestId('phrase-ai-error')).toBeTruthy();
  expect(screen.queryByTestId('phrase-big')).toBeNull();

  mockedTranslate.mockResolvedValueOnce({ ok: true, cached: false, phrase: { en: 'Where is the station?', text: '¿Dónde está la estación?' } });
  fireEvent.changeText(screen.getByTestId('phrase-ai-input'), 'Where is the station?');
  fireEvent.press(screen.getByTestId('phrase-ai-go'));
  await waitFor(() => expect(screen.getByTestId('phrase-big')).toBeTruthy());
  expect(screen.getByTestId('phrase-big-text').props.children).toBe('¿Dónde está la estación?');
  expect(screen.getByText(/May contain mistakes/)).toBeTruthy();
});

it('lists saved AI translations for the current language, shows one big and clears only that language', async () => {
  mockedList.mockImplementation(async (code: string) => (code === 'es-ES'
    ? [{ english: 'Thank you', text: 'Gracias', at: 1000 }]
    : []));
  mockedClear.mockImplementation(async () => { mockedList.mockResolvedValue([]); });
  const screen = render(<PhrasesScreen />);
  await waitFor(() => expect(screen.getByTestId('phrase-ai-saved')).toBeTruthy());
  expect(screen.getByText('Gracias')).toBeTruthy();
  fireEvent.press(screen.getByTestId('phrase-ai-saved-show-0'));
  expect(screen.getByTestId('phrase-big-text').props.children).toBe('Gracias');
  expect(screen.getByText(/Saved on this device/)).toBeTruthy();
  fireEvent.press(screen.getByTestId('phrase-big-back'));
  fireEvent.press(screen.getByTestId('phrase-ai-clear'));
  await waitFor(() => expect(mockedClear).toHaveBeenCalledWith('es-ES'));
  await waitFor(() => expect(screen.queryByTestId('phrase-ai-saved')).toBeNull());
});

it('hides its own back arrow when embedded in the Learn hub and keeps it on the standalone screen', () => {
  const embedded = render(<PhrasesScreen embedded />);
  expect(embedded.queryByTestId('phrases-back')).toBeNull();
  expect(embedded.getByText('Travel phrases')).toBeTruthy();
  embedded.unmount();
  const standalone = render(<PhrasesScreen />);
  fireEvent.press(standalone.getByTestId('phrases-back'));
  expect(mockGoBack).toHaveBeenCalled();
});
