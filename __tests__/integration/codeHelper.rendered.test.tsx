/** Code helper: the model writes code, the sandbox runs it on the sample data and the real result is shown; a failing answer is retried (three tries at most) and the error is shown, never hidden; edited code can be re-run. */
import { installNativeBoundary, GB, MB, requireRTL } from '../harness/nativeBoundary';
import { createDownloadedModel } from '../utils/factories';

jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }) }));

it('writes and runs code on the sample data, retries a failure, and shows the real error', async () => {
  const boundary = installNativeBoundary({ llama: true, fs: true, ram: { platform: 'android', totalBytes: 12 * GB, availBytes: 8 * GB } });
  const React = require('react');
  const rtl = requireRTL();
  const { useAppStore } = require('../../src/stores');
  const { hardwareService } = require('../../src/services/hardware');
  const { CodeHelperScreen } = require('../../src/codehelper/CodeHelperScreen');
  useAppStore.getState().updateSettings({ inferenceBackend: 'cpu' });
  boundary.fs!.seedFile('/models/small.gguf', 500 * MB);
  await hardwareService.refreshMemoryInfo();
  useAppStore.setState({ downloadedModels: [createDownloadedModel({ id: 'llm', engine: 'llama', filePath: '/models/small.gguf', fileSize: 500 * MB })], activeModelId: 'llm' });
  const view = rtl.render(React.createElement(CodeHelperScreen));

  boundary.llama!.scriptCompletion({ text: 'Here you go:\n```js\nreturn input.filter((n) => n % 2 === 0).map((n) => n * 10);\n```\nKeeps the even numbers and multiplies them by ten.' });
  rtl.fireEvent.changeText(view.getByTestId('code-task'), 'keep the even numbers and multiply them by ten');
  rtl.fireEvent.changeText(view.getByTestId('code-input'), '[1, 2, 3, 4]');
  await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId('code-write')); });
  expect((await view.findByTestId('code-output')).props.children).toBe('[\n  20,\n  40\n]');
  expect(view.getByText('Keeps the even numbers and multiplies them by ten.')).toBeTruthy();
  expect(view.getByTestId('code-text').props.value).toMatch(/^return input\.filter/);

  // Editing the code and running again uses the same data; a mistake shows the sandbox's error.
  rtl.fireEvent.changeText(view.getByTestId('code-text'), 'return input.nothing.here;');
  rtl.fireEvent.press(view.getByTestId('code-rerun'));
  expect(view.getByText('It did not run')).toBeTruthy();
  expect(view.getByTestId('code-output').props.children).toMatch(/^runtime:/);

  // A model that keeps writing broken code gets three tries, then the last error is shown with how many tries it took.
  const before = boundary.llama!.calls.completion.length;
  boundary.llama!.scriptCompletion({ text: '```js\nreturn undefinedThing.x;\n```\nThis should work.' });
  await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId('code-write')); });
  await rtl.waitFor(() => expect(view.getByText(/It took 3 tries/)).toBeTruthy());
  expect(boundary.llama!.calls.completion.length - before).toBe(3);
  expect(view.getByText('It did not run')).toBeTruthy();
}, 60000);
