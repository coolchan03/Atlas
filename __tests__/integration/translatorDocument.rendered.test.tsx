/** Translator, Document tab: a document in My items is translated a piece at a time by the loaded model (headings and list markers kept by code), saved as a new document, and offered as Word. A stopped job says what is left. */
import { installNativeBoundary, GB, MB, requireRTL } from '../harness/nativeBoundary';
import { createDownloadedModel } from '../utils/factories';

jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }), NavigationRouteContext: require('react').createContext(undefined) }));

it('translates a document with its structure kept, saves it in My items, and offers Word and HTML', async () => {
  const boundary = installNativeBoundary({ llama: true, fs: true, ram: { platform: 'android', totalBytes: 12 * GB, availBytes: 8 * GB } });
  const React = require('react');
  const rtl = requireRTL();
  const { useAppStore } = require('../../src/stores');
  const { hardwareService } = require('../../src/services/hardware');
  const { useArtifacts } = require('../../src/artifacts/store');
  const { useTranslator } = require('../../src/translator/store');
  const { TranslatorScreen } = require('../../src/translator/TranslatorScreen');
  useAppStore.getState().updateSettings({ inferenceBackend: 'cpu' });
  boundary.fs!.seedFile('/models/small.gguf', 500 * MB);
  await hardwareService.refreshMemoryInfo();
  useAppStore.setState({ downloadedModels: [createDownloadedModel({ id: 'llm', engine: 'llama', filePath: '/models/small.gguf', fileSize: 500 * MB })], activeModelId: 'llm' });
  const doc = useArtifacts.getState().create({ kind: 'document', title: 'Trip plan', data: JSON.stringify({ text: '# Trip plan\n\nWe leave on Friday.\n\n- Pack the bags\n- Book the hotel\n' }) });
  useTranslator.setState({ mode: 'document', from: 'en-US', to: 'es-ES' });
  boundary.llama!.scriptCompletion({ text: 'Traducido' });

  const view = rtl.render(React.createElement(TranslatorScreen));
  await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId(`doc-pick-${doc.id}`)); });
  await rtl.waitFor(() => expect(view.getByTestId('doc-result')).toBeTruthy(), { timeout: 20000 });
  const saved = useArtifacts.getState().artifacts.find((a: { title: string }) => a.title === 'Trip plan (Spanish)');
  const text = JSON.parse(saved.data).text as string;
  expect(text).toMatch(/^# Traducido\n\nTraducido\n\n- Traducido\n- Traducido\n$/); // markers and blank lines are the original's; only the words were translated
  expect(view.getByText(/Saved in My items as "Trip plan \(Spanish\)"/)).toBeTruthy();
  expect(view.getByTestId('doc-word')).toBeTruthy();
  expect(view.getByTestId('doc-html')).toBeTruthy();
}, 60000);
